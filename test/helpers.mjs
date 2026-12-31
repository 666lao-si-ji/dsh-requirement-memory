import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { delimiter, join, resolve } from 'node:path';
import { apply } from '../index.js';

export const pluginRoot = resolve(import.meta.dirname, '..');
export const workspaceRoot = resolve(pluginRoot, '..', '..', '..');
export const enginePath = join(pluginRoot, 'engine', 'context_vault.py');
export const depsDir = process.env.WB_TEST_DEPS || join(workspaceRoot, '.tools', 'vault-deps');
export const modelsDir = process.env.WB_TEST_MODELS || join(workspaceRoot, '.tools', 'vault-models');
export const MODEL_NAME = 'BAAI/bge-small-zh-v1.5';
export const MODEL_DIM = 512;

export function findPython() {
  const candidates = [];
  if (process.env.WB_TEST_PYTHON) candidates.push(process.env.WB_TEST_PYTHON);
  if (process.env.WB_VAULT_PYTHON) candidates.push(process.env.WB_VAULT_PYTHON);
  const rel = process.platform === 'win32'
    ? ['dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe']
    : ['dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'bin', 'python3'];
  if (process.env.DSH_HOME) candidates.push(join(process.env.DSH_HOME, ...rel));
  candidates.push(resolve(workspaceRoot, '..', 'DSH', 'data', ...rel));
  for (const candidate of candidates) if (existsSync(candidate)) return candidate;
  for (const command of process.platform === 'win32' ? ['python', 'py'] : ['python3', 'python']) {
    const probe = spawnSync(command, ['--version'], { encoding: 'utf8', windowsHide: true });
    if (probe.status === 0) return command;
  }
  return null;
}

export function pythonEnv(extra = {}) {
  const env = {
    ...process.env,
    PYTHONDONTWRITEBYTECODE: '1',
    PYTHONIOENCODING: 'utf-8',
    HF_HUB_OFFLINE: '1',
    TOKENIZERS_PARALLELISM: 'false',
  };
  const parts = [];
  if (existsSync(depsDir)) {
    parts.push(depsDir);
    env.WB_VAULT_DEPS = depsDir;
  }
  if (process.env.PYTHONPATH) parts.push(process.env.PYTHONPATH);
  if (parts.length > 0) env.PYTHONPATH = parts.join(delimiter);
  return { ...env, ...extra };
}

let engineProbe;
export function probeEngine() {
  if (engineProbe !== undefined) return engineProbe;
  const python = findPython();
  if (!python) return (engineProbe = { ok: false, python: null, reason: 'no Python interpreter' });
  if (!existsSync(enginePath)) return (engineProbe = { ok: false, python, reason: 'engine script missing' });
  const probe = spawnSync(python, ['-c', 'import zstandard, numpy'], { env: pythonEnv(), encoding: 'utf8', windowsHide: true });
  if (probe.status !== 0) {
    return (engineProbe = { ok: false, python, reason: (probe.stderr || probe.stdout || 'zstandard/numpy unavailable').trim().split(/\r?\n/).pop() });
  }
  return (engineProbe = { ok: true, python });
}

/** Real apply() over a temp workspace; engine/binary paths default to missing so unit tests never touch real data. */
export function createHost(root, overrides = {}) {
  const handlers = new Map();
  const tools = new Map();
  const routes = new Map();
  const disposers = [];
  const ctx = {
    logger: { info() {}, warn() {} },
    tools: { register(def) { tools.set(def.name, def); return () => tools.delete(def.name); } },
    effect(fn) { const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose); return dispose; },
    on(type, fn) { if (!handlers.has(type)) handlers.set(type, []); handlers.get(type).push(fn); return () => {}; },
    inject(names, callback) { callback(ctx); },
    webServer: {
      getOrigin: () => 'http://127.0.0.1:1570',
      register(route) { routes.set(route.path, route); return () => routes.delete(route.path); },
    },
  };
  const config = {
    workspaceRoot: root,
    ledgerDir: join(root, 'ledger'),
    dbPath: join(root, 'missing.sqlite3'),
    enginePath: join(root, 'missing.py'),
    depsDir: join(root, 'deps'),
    modelsDir: join(root, 'models'),
    pythonPath: join(root, 'missing.exe'),
    ...overrides,
  };
  apply(ctx, config);
  return { ctx, handlers, tools, routes, config, dispose() { for (const dispose of [...disposers].reverse()) { try { dispose(); } catch {} } } };
}

export const VAULT_SCHEMA = `
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, native_file TEXT NOT NULL, cwd TEXT, title TEXT,
  created_at INTEGER, file_size INTEGER NOT NULL DEFAULT 0, mtime_ns INTEGER NOT NULL DEFAULT 0,
  raw_records INTEGER NOT NULL DEFAULT 0, processed_at TEXT, warnings TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS docs (
  id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL, seq INTEGER NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('user','assistant')), time INTEGER,
  text TEXT NOT NULL, text_sha256 TEXT NOT NULL,
  UNIQUE(session_id, seq, role)
);
CREATE TABLE IF NOT EXISTS chunks (
  id INTEGER PRIMARY KEY AUTOINCREMENT, doc_id INTEGER NOT NULL REFERENCES docs(id) ON DELETE CASCADE,
  ordinal INTEGER NOT NULL, text TEXT NOT NULL, embedding BLOB NOT NULL,
  model TEXT NOT NULL, dim INTEGER NOT NULL, UNIQUE(doc_id, ordinal)
);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE INDEX IF NOT EXISTS idx_docs_role ON docs(role);
CREATE INDEX IF NOT EXISTS idx_chunks_doc ON chunks(doc_id);
`;

export function addDoc(db, { sessionId, seq, role = 'user', time = 0, text, model = MODEL_NAME, dim = MODEL_DIM }) {
  db.prepare('INSERT INTO docs(session_id,seq,role,time,text,text_sha256) VALUES (?,?,?,?,?,?)').run(sessionId, seq, role, time, text, 'x');
  const id = db.prepare('SELECT last_insert_rowid() AS id').get().id;
  db.prepare('INSERT INTO chunks(doc_id,ordinal,text,embedding,model,dim) VALUES (?,?,?,?,?,?)').run(id, 0, text, Buffer.alloc(dim * 4), model, dim);
  return id;
}

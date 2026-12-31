import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { addDoc, createHost, depsDir, enginePath, modelsDir, probeEngine, pythonEnv, VAULT_SCHEMA } from './helpers.mjs';

function tempRoot(t, prefix) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function runCli(python, args, env) {
  const result = spawnSync(python, [enginePath, ...args], { env, encoding: 'utf8', windowsHide: true, timeout: 90000 });
  let json = null;
  try {
    const lines = String(result.stdout || '').trim().split(/\r?\n/);
    json = JSON.parse(lines[lines.length - 1] || 'null');
  } catch {}
  return { status: result.status, stdout: result.stdout, stderr: result.stderr, json };
}

function modelCacheAvailable() {
  try {
    return readdirSync(modelsDir, { recursive: true }).some((name) => String(name).endsWith('.onnx'));
  } catch {
    return false;
  }
}

test('engine keyword search excludes the current session before ranking/limit (multiple current + other sessions)', (t) => {
  const engine = probeEngine();
  if (!engine.ok) return t.skip('bundled Python engine dependencies unavailable: ' + engine.reason);
  const root = tempRoot(t, 'reqmem-engine-exclude-');
  const dbPath = join(root, 'vault.sqlite3');
  const db = new DatabaseSync(dbPath);
  db.exec(VAULT_SCHEMA);
  for (const sid of ['current-session', 'other-a', 'other-b']) {
    db.prepare('INSERT INTO sessions(id,native_file,title,file_size) VALUES (?,?,?,?)').run(sid, 'f', sid, 0);
  }
  for (let i = 0; i < 15; i += 1) addDoc(db, { sessionId: 'current-session', seq: i + 1, time: 2000 + i, text: 'deploy checklist' });
  const filler = Array.from({ length: 160 }, (_, j) => 'filler' + j).join(' ');
  for (let i = 0; i < 3; i += 1) addDoc(db, { sessionId: 'other-a', seq: 101 + i, time: 1000 + i, text: 'deploy checklist ' + filler });
  for (let i = 0; i < 2; i += 1) addDoc(db, { sessionId: 'other-b', seq: 201 + i, time: 900 + i, text: 'deploy checklist ' + filler });
  db.close();
  const env = pythonEnv({ WB_VAULT_DB: dbPath, WB_VAULT_DATA_DIR: root, WB_VAULT_SESSIONS_DIR: join(root, 'no-sessions'), WB_VAULT_MODELS: join(root, 'no-models') });

  const baseline = runCli(engine.python, ['search', 'deploy', 'checklist', '--mode', 'keyword', '--role', 'user', '--limit', '3', '--json'], env);
  assert.equal(baseline.status, 0, baseline.stderr + baseline.stdout);
  assert.equal(baseline.json.count, 3);
  assert.deepEqual([...new Set(baseline.json.results.map((r) => r.session_id))], ['current-session'], 'current session dominates the global top-3');

  const excluded = runCli(engine.python, ['search', 'deploy', 'checklist', '--mode', 'keyword', '--role', 'user', '--limit', '3', '--json', '--exclude-session', 'current-session'], env);
  assert.equal(excluded.status, 0, excluded.stderr + excluded.stdout);
  assert.equal(excluded.json.count, 3, JSON.stringify(excluded.json));
  assert.equal(excluded.json.exclude_session_id, 'current-session');
  assert.ok(excluded.json.results.every((r) => r.session_id !== 'current-session'));
  assert.deepEqual([...new Set(excluded.json.results.map((r) => r.session_id))].sort(), ['other-a', 'other-b']);
});

test('engine readonly URI quotes #/?/% and status never reports stale chunks ready without a usable model', (t) => {
  const engine = probeEngine();
  if (!engine.ok) return t.skip('bundled Python engine dependencies unavailable: ' + engine.reason);
  const root = tempRoot(t, 'reqmem-engine-status-');

  const sample = process.platform === 'win32' ? 'C:/tmp/a?b#c%d space.sqlite3' : '/tmp/a?b#c%d space.sqlite3';
  const code = "import importlib.util, sys; from pathlib import Path; spec=importlib.util.spec_from_file_location('vault_audit', sys.argv[1]); mod=importlib.util.module_from_spec(spec); spec.loader.exec_module(mod); print(mod.readonly_uri(Path(sys.argv[2])))";
  const uriRun = spawnSync(engine.python, ['-c', code, enginePath, sample], { env: pythonEnv(), encoding: 'utf8', windowsHide: true });
  assert.equal(uriRun.status, 0, uriRun.stderr);
  const uri = uriRun.stdout.trim();
  for (const encoded of ['%3F', '%23', '%25', '%20']) assert.ok(uri.includes(encoded), uri);
  assert.ok(uri.endsWith('?mode=ro'), uri);

  const dbPath = join(root, 'vault#hash%25 space.sqlite3');
  const db = new DatabaseSync(dbPath);
  db.exec(VAULT_SCHEMA);
  db.prepare('INSERT INTO sessions(id,native_file,title,file_size) VALUES (?,?,?,?)').run('s-uri', 'f', 's-uri', 0);
  addDoc(db, { sessionId: 's-uri', seq: 1, time: 1000, text: 'alpha uri target' });
  db.close();

  const base = { WB_VAULT_DB: dbPath, WB_VAULT_DATA_DIR: root, WB_VAULT_SESSIONS_DIR: join(root, 'no-sessions') };
  const envNoModel = pythonEnv({ ...base, WB_VAULT_MODELS: join(root, 'no-models') });
  const status = runCli(engine.python, ['status', '--json'], envNoModel);
  assert.ok(status.json, status.stderr + status.stdout);
  assert.equal(status.json.error, undefined, JSON.stringify(status.json));
  assert.equal(status.json.sessions, 1);
  assert.equal(status.json.docs, 1);
  assert.equal(status.json.chunks, 1);
  assert.equal(status.json.deps_ready, true);
  assert.equal(status.json.model_cached, false);
  assert.equal(status.json.semantic_ready, false);
  assert.equal(status.json.keyword_ready, true);
  assert.equal(status.json.ready, false, 'old chunks alone must not be reported ready');
  assert.equal(status.status, 1);

  const search = runCli(engine.python, ['search', 'alpha', 'uri', '--mode', 'keyword', '--limit', '5', '--json'], envNoModel);
  assert.equal(search.status, 0, search.stderr + search.stdout);
  assert.equal(search.json.count, 1);
  assert.ok(search.json.results[0].full_text.includes('alpha uri target'));

  if (modelCacheAvailable()) {
    const envModel = pythonEnv({ ...base, WB_VAULT_MODELS: modelsDir });
    const ready = runCli(engine.python, ['status', '--json'], envModel);
    assert.equal(ready.status, 0, ready.stdout + ready.stderr);
    assert.equal(ready.json.semantic_ready, true);
    assert.equal(ready.json.model_cached, true);
    assert.equal(ready.json.index_compatible, true);
    assert.equal(ready.json.ready, true, JSON.stringify(ready.json));
  }

  const oldDb = new DatabaseSync(dbPath);
  oldDb.prepare("UPDATE chunks SET model='old-model'").run();
  oldDb.close();
  const oldStatus = runCli(engine.python, ['status', '--json'], envNoModel);
  assert.equal(oldStatus.json.index_compatible, false);
  assert.equal(oldStatus.json.ready, false);
  const envForHybrid = pythonEnv({ ...base, WB_VAULT_MODELS: modelCacheAvailable() ? modelsDir : join(root, 'no-models') });
  const hybrid = runCli(engine.python, ['search', 'alpha', '--mode', 'semantic', '--limit', '5', '--json'], envForHybrid);
  assert.equal(hybrid.status, 2, hybrid.stdout + hybrid.stderr);
  assert.equal(hybrid.json.ok, false);
  assert.match(hybrid.json.error, /索引向量与当前模型不一致/);
  const keyword = runCli(engine.python, ['search', 'alpha', '--mode', 'keyword', '--limit', '5', '--json'], envNoModel);
  assert.equal(keyword.status, 0, keyword.stdout + keyword.stderr);
  assert.equal(keyword.json.count, 1, 'keyword search remains compatible with old-model chunks');
});

test('engine forget CLI deletes only target session rows, vacuums the vault, and later search returns nothing for it', (t) => {
  const engine = probeEngine();
  if (!engine.ok) return t.skip('bundled Python engine dependencies unavailable: ' + engine.reason);
  const root = tempRoot(t, 'reqmem-engine-forget-');
  const dbPath = join(root, 'vault.sqlite3');
  const db = new DatabaseSync(dbPath);
  db.exec(VAULT_SCHEMA);
  db.exec('PRAGMA journal_mode=WAL');
  for (const sid of ['target-session', 'other-session']) {
    db.prepare('INSERT INTO sessions(id,native_file,title,file_size) VALUES (?,?,?,?)').run(sid, 'f', sid, 0);
  }
  addDoc(db, { sessionId: 'target-session', seq: 1, time: 1000, text: 'target secret first' });
  addDoc(db, { sessionId: 'target-session', seq: 2, time: 1001, text: 'target secret second' });
  addDoc(db, { sessionId: 'other-session', seq: 1, time: 1002, text: 'other keep text' });
  db.close();
  const env = pythonEnv({ WB_VAULT_DB: dbPath, WB_VAULT_DATA_DIR: root, WB_VAULT_SESSIONS_DIR: join(root, 'no-sessions'), WB_VAULT_MODELS: join(root, 'no-models') });

  const out = runCli(engine.python, ['forget', '--session', 'target-session', '--session', 'missing-session', '--json'], env);
  assert.equal(out.status, 0, out.stderr + out.stdout);
  assert.equal(out.json.ok, true);
  assert.equal(out.json.database_exists, true);
  assert.equal(out.json.sessions_removed, 1);
  assert.equal(out.json.docs_removed, 2);
  assert.equal(out.json.chunks_removed, 2);
  assert.equal(out.json.vacuumed, true);
  assert.equal(out.json.integrity, 'ok');
  assert.equal(out.json.checkpoint_busy, 0);

  const check = new DatabaseSync(dbPath, { readOnly: true });
  const counts = check.prepare(
    'SELECT (SELECT COUNT(*) FROM sessions WHERE id=?) AS ts, (SELECT COUNT(*) FROM docs WHERE session_id=?) AS td, '
    + '(SELECT COUNT(*) FROM chunks WHERE doc_id IN (SELECT id FROM docs WHERE session_id=?)) AS tc, '
    + '(SELECT COUNT(*) FROM sessions WHERE id=?) AS os, (SELECT COUNT(*) FROM docs WHERE session_id=?) AS od, '
    + '(SELECT COUNT(*) FROM chunks c JOIN docs d ON d.id=c.doc_id WHERE d.session_id=?) AS oc'
  ).get('target-session', 'target-session', 'target-session', 'other-session', 'other-session', 'other-session');
  assert.deepEqual([counts.ts, counts.td, counts.tc, counts.os, counts.od, counts.oc].map(Number), [0, 0, 0, 1, 1, 1]);
  assert.equal(check.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
  check.close();

  const searchTarget = runCli(engine.python, ['search', 'target', '--mode', 'keyword', '--limit', '5', '--json'], env);
  assert.equal(searchTarget.status, 0, searchTarget.stderr + searchTarget.stdout);
  assert.equal(searchTarget.json.count, 0);
  const searchOther = runCli(engine.python, ['search', 'other', '--mode', 'keyword', '--limit', '5', '--json'], env);
  assert.equal(searchOther.status, 0, searchOther.stderr + searchOther.stdout);
  assert.equal(searchOther.json.count, 1);
  assert.ok(searchOther.json.results[0].full_text.includes('other keep text'));

  const missingEnv = pythonEnv({ WB_VAULT_DB: join(root, 'absent.sqlite3'), WB_VAULT_DATA_DIR: root, WB_VAULT_SESSIONS_DIR: join(root, 'no-sessions'), WB_VAULT_MODELS: join(root, 'no-models') });
  const missing = runCli(engine.python, ['forget-sessions', '--session', 'target-session', '--json'], missingEnv);
  assert.equal(missing.status, 0, missing.stderr + missing.stdout);
  assert.equal(missing.json.ok, true);
  assert.equal(missing.json.database_exists, false);
  assert.equal(missing.json.vacuumed, false);
});

test('requirement_search history uses the actual engine pre-filter despite a dominant current session', async (t) => {
  const engine = probeEngine();
  if (!engine.ok) return t.skip('bundled Python engine dependencies unavailable: ' + engine.reason);
  const root = tempRoot(t, 'reqmem-tool-history-');
  const sessionsDir = join(root, 'sessions');
  const project = 'audit';
  const dbPath = join(root, 'vault.sqlite3');
  const db = new DatabaseSync(dbPath);
  db.exec(VAULT_SCHEMA);
  for (const sid of ['current-session', 'other-a', 'other-b']) {
    const dir = join(sessionsDir, project, sid);
    mkdirSync(dir, { recursive: true });
    const log = join(dir, 'session.v4.jsonl.zstd');
    writeFileSync(log, 'x');
    const st = statSync(log, { bigint: true });
    db.prepare('INSERT INTO sessions(id,native_file,cwd,title,created_at,file_size,mtime_ns) VALUES (?,?,?,?,?,?,?)')
      .run(sid, log, root, sid, 0, Number(st.size), st.mtimeNs);
  }
  for (let i = 0; i < 15; i += 1) addDoc(db, { sessionId: 'current-session', seq: i + 1, time: 3000 + i, text: 'deploy checklist currenthistorymarker' });
  const filler = Array.from({ length: 160 }, (_, j) => 'filler' + j).join(' ');
  for (let i = 0; i < 3; i += 1) addDoc(db, { sessionId: 'other-a', seq: 101 + i, time: 2000 + i, text: 'deploy checklist otherhistorymarker ' + filler });
  for (let i = 0; i < 2; i += 1) addDoc(db, { sessionId: 'other-b', seq: 201 + i, time: 1900 + i, text: 'deploy checklist otherhistorymarker ' + filler });
  db.close();

  const cfg = { workspaceRoot: root, ledgerDir: join(root, 'ledger'), dbPath, enginePath, depsDir, modelsDir: join(root, 'no-models'), pythonPath: engine.python };
  const previousSessionsDir = process.env.WB_VAULT_SESSIONS_DIR;
  process.env.WB_VAULT_SESSIONS_DIR = sessionsDir;
  const host = createHost(root, cfg);
  try {
    const search = host.tools.get('requirement_search');
    const history = await search.execute({ query: 'deploy checklist', mode: 'keyword', scope: 'history', limit: 3, kind: 'requirements' }, { agent: { id: 'current-session', session: { id: 'current-session' } } });
    assert.ok(history.includes('其他已保存会话历史原文 3 条'), history);
    assert.ok(history.includes('otherhistorymarker'), history);
    assert.ok(!history.includes('currenthistorymarker'), history);

    const own = await search.execute({ query: 'deploy checklist', mode: 'keyword', scope: 'session', limit: 2, kind: 'requirements' }, { agent: { id: 'current-session', session: { id: 'current-session' } } });
    assert.ok(own.includes('本会话历史原文 2 条'), own);
    assert.ok(own.includes('currenthistorymarker'), own);
    assert.ok(!own.includes('otherhistorymarker'), own);
  } finally {
    host.dispose();
    if (previousSessionsDir === undefined) delete process.env.WB_VAULT_SESSIONS_DIR;
    else process.env.WB_VAULT_SESSIONS_DIR = previousSessionsDir;
  }
});

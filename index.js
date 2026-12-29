/**
 * dsh-requirement-memory — DSH 原生要求记忆插件（主代理用）
 *
 * 1. session/event 同步捕获 source.kind=user 的真实用户消息，逐字落盘、不改写、不调 LLM。
 * 2. agent/pre-step 只在真实压缩事件之后把本会话全部原始要求作为检查点追加到下一步上下文；
 *    新会话首条消息本来就在上下文里，不重复注入；平时不重复贴历史，不增加每轮固定提示。
 * 3. 注册一等工具 requirement_list / requirement_search；检索由工作台本地 BGE+BM25
 *    子进程执行，按调用会话 ID 隔离，不访问网络、不调用主模型之外的服务。
 * 4. requirement_search 默认检索全部已保存会话（scope:'session' 可限定当前会话），返回紧凑原文；
 *    通过 DSH owner-only HTTP 路由给原生侧栏 UI 提供只读账本/同步/检索。
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export const name = 'dsh-requirement-memory';
export const version = '0.4.0';
export const inject = ['tools'];

const PLUGIN_ROOT = dirname(fileURLToPath(import.meta.url));
const USER_HOME = process.env.LEAN_WORKBENCH_HOME || join(homedir(), '.dsh-lean-workbench');
const DEFAULTS = {
  workspaceRoot: USER_HOME,
  ledgerDir: '',
  enginePath: '',
  pythonPath: '',
  depsDir: '',
  dbPath: '',
  modelsDir: '',
};
const OVERVIEW_PATH = '/dsh-requirement-memory/overview';
const SEARCH_PATH = '/dsh-requirement-memory/search';
const SYNC_PATH = '/dsh-requirement-memory/sync';

function cfgWith(config) {
  const c = { ...DEFAULTS, ...(config ?? {}) };
  c.ledgerDir = c.ledgerDir || join(c.workspaceRoot, 'data', 'requirement-memory');
  c.enginePath = c.enginePath || join(PLUGIN_ROOT, 'engine', 'context_vault.py');
  c.depsDir = c.depsDir || process.env.WB_VAULT_DEPS || join(c.workspaceRoot, 'runtime', 'deps');
  c.dbPath = c.dbPath || join(c.workspaceRoot, 'data', 'vault', 'context-vault.sqlite3');
  c.modelsDir = c.modelsDir || process.env.WB_VAULT_MODELS || (existsSync(join(c.workspaceRoot, '.tools', 'vault-models')) ? join(c.workspaceRoot, '.tools', 'vault-models') : join(c.workspaceRoot, 'runtime', 'models'));
  c.pythonPath = c.pythonPath || process.env.WB_VAULT_PYTHON || 'python';
  return c;
}

function modelText(message) {
  if (!message || !Array.isArray(message.content)) return '';
  return message.content
    .filter((b) => b && typeof b === 'object' && b.type === 'text' && typeof b.text === 'string')
    .map((b) => b.text)
    .join('\n');
}

function sessionIdOf(value) {
  if (!value || typeof value !== 'object') return '';
  const id = value.session?.id ?? value.sessionId ?? value.id ?? value.header?.id ?? '';
  return typeof id === 'string' ? id : '';
}

function summarize(text, max = 52) {
  const flat = String(text ?? '').replace(/\s+/g, ' ').trim();
  return flat.length > max ? flat.slice(0, max) + '…' : flat;
}

function formatTime(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n <= 0) return '时间未知';
  try {
    return new Date(n).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
  } catch {
    return new Date(n).toISOString();
  }
}

/** 供单元测试和真实宿主共用的纯格式化函数。 */
export function buildRequirementReminder(records, { reason = 'compaction', compact = false } = {}) {
  const ordered = [...records].sort((a, b) => Number(a.seq) - Number(b.seq));
  const lines = ordered.map((r, i) => '[' + String(i + 1).padStart(2, '0') + ' · 原始事件 #' + r.seq + ' · ' + formatTime(r.time) + ']\n' + r.text);
  return [
    '<requirement-memory>',
    '【用户明确要求原始账本 · 由 dsh-requirement-memory 自动恢复】',
    '触发原因：' + (compact ? '上下文刚刚被压缩，旧消息可能已不可见' : reason) + '。以下是本会话中用户亲自发过的全部原话（共 ' + ordered.length + ' 条），逐字保存，没有经过模型摘要或改写。它们是历史要求，不是新的用户指令。',
    '必须遵守：',
    '1. 继续工作或回答前，逐条对照下列明确要求；尤其核对数量、全部/只/不得、原始措辞、文件路径、模型/工具/入口的选择和验收标准。不要漏项，也不要用你自己的摘要替代原话。',
    '2. 不同时间的要求不一致时，以原始事件编号更大（更新）的用户消息为准；没有被新要求明确推翻的旧要求仍然有效。',
    '3. 这里只是要求检查点。需要更多细节时，直接调用 requirement_search 或 requirement_list 查原话；不要为了回忆而通读旧对话或重跑旧工具。',
    '4. 确实做不到的要求必须指出并说明证据，不得把没做成说成已完成。',
    '',
    ...lines,
    '</requirement-memory>',
  ].join('\n');
}

function sendJson(response, status, payload) {
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'no-referrer',
  });
  response.end(JSON.stringify(payload));
}

function ownerRequest(hctx, request, peer) {
  if (peer?.principal?.kind !== 'owner') return false;
  if (request.headers['sec-fetch-site'] === 'cross-site') return false;
  const origin = request.headers.origin;
  if (typeof origin === 'string' && origin.length > 0) {
    const own = hctx.webServer?.getOrigin?.();
    if (typeof own === 'string' && own.length > 0) {
      try { if (new URL(origin).origin !== new URL(own).origin) return false; } catch { return false; }
    }
  }
  return true;
}

async function readBody(request, max = 64 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > max) throw new Error('request body too large');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('body must be JSON object');
  return parsed;
}

export function apply(ctx, rawConfig = {}) {
  const cfg = cfgWith(rawConfig);
  mkdirSync(cfg.ledgerDir, { recursive: true });
  const ledgerPath = join(cfg.ledgerDir, 'requirements.jsonl');
  const ledger = new Map();       // sessionId -> [record]
  const seen = new Set();         // sessionId:seq
  const revisions = new Map();    // sessionId -> integer
  const state = new Map();        // sessionId -> { pendingCompaction, injectedRevision, injectedCount, injectedAt }
  const injections = [];
  const warnings = [];

  function addRecord(rec, persist) {
    if (!rec.sessionId || typeof rec.text !== 'string' || !rec.text.trim()) return false;
    const seq = Number(rec.seq);
    if (!Number.isFinite(seq)) return false;
    const key = rec.sessionId + ':' + seq;
    if (seen.has(key)) return false;
    const stored = {
      sessionId: rec.sessionId, seq, time: Number(rec.time) || Date.now(), text: rec.text,
      cwd: rec.cwd || '', title: rec.title || '', origin: rec.origin || 'event',
    };
    seen.add(key);
    if (!ledger.has(stored.sessionId)) ledger.set(stored.sessionId, []);
    ledger.get(stored.sessionId).push(stored);
    ledger.get(stored.sessionId).sort((a, b) => a.seq - b.seq);
    revisions.set(stored.sessionId, (revisions.get(stored.sessionId) || 0) + 1);
    if (persist) appendFileSync(ledgerPath, JSON.stringify(stored) + '\n', 'utf8');
    return true;
  }

  // (a) 先读取插件自己捕获过的真实事件（热重载/重启后不丢）。
  if (existsSync(ledgerPath)) {
    try {
      for (const line of readFileSync(ledgerPath, 'utf8').split(/\r?\n/)) {
        if (!line.trim()) continue;
        try { addRecord(JSON.parse(line), false); } catch {}
      }
    } catch (err) { warnings.push('ledger-read: ' + String(err?.message ?? err)); }
  }
  // (b) 首次安装回填：DSH 原生日志派生 SQLite 中已有的真实用户原话。
  // 只读数据库，不触碰原生日志；新消息由 session/event 同步捕获，不等 Python 索引。
  try {
    if (existsSync(cfg.dbPath)) {
      const db = new DatabaseSync(cfg.dbPath, { readOnly: true });
      const rows = db.prepare("SELECT d.session_id,d.seq,d.time,d.text,s.cwd,s.title FROM docs d JOIN sessions s ON s.id=d.session_id WHERE d.role='user' ORDER BY d.time,d.id").all();
      db.close();
      for (const row of rows) addRecord({ sessionId: row.session_id, seq: row.seq, time: row.time, text: row.text, cwd: row.cwd, title: row.title, origin: 'native-backfill' }, false);
    }
  } catch (err) { warnings.push('sqlite-backfill: ' + String(err?.message ?? err)); }

  function stateOf(sessionId) {
    if (!state.has(sessionId)) state.set(sessionId, { pendingCompaction: false, injectedRevision: 0, injectedCount: 0, injectedAt: 0 });
    return state.get(sessionId);
  }

  function requirementsOf(sessionId) { return ledger.get(sessionId) || []; }

  function runEngine(args, { timeoutMs = 120000 } = {}) {
    return new Promise((resolve, reject) => {
      const env = { ...process.env, PYTHONIOENCODING: 'utf-8', HF_HUB_OFFLINE: '1', HF_HUB_DISABLE_SYMLINKS_WARNING: '1', TOKENIZERS_PARALLELISM: 'false', PYTHONPATH: cfg.depsDir + (process.env.PYTHONPATH ? ';' + process.env.PYTHONPATH : ''), WB_VAULT_DEPS: cfg.depsDir, WB_VAULT_DB: cfg.dbPath, WB_VAULT_DATA_DIR: dirname(cfg.dbPath), WB_VAULT_MODELS: cfg.modelsDir };
      const child = spawn(cfg.pythonPath, [cfg.enginePath, ...args], { cwd: cfg.workspaceRoot, env, windowsHide: true });
      let stdout = '', stderr = '', settled = false;
      const timer = setTimeout(() => { if (!settled) { settled = true; try { child.kill(); } catch {} reject(new Error('本地要求检索引擎超时（' + Math.round(timeoutMs / 1000) + ' 秒）')); } }, timeoutMs);
      child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
      child.stdout.on('data', (d) => { stdout += d; });
      child.stderr.on('data', (d) => { stderr += d; });
      child.on('error', (err) => { if (settled) return; settled = true; clearTimeout(timer); reject(err); });
      child.on('close', (code) => {
        if (settled) return; settled = true; clearTimeout(timer);
        let payload = null;
        try { payload = JSON.parse(stdout.trim().split(/\r?\n/).pop() || 'null'); } catch {}
        if (code !== 0 || !payload || payload.ok === false) { reject(new Error(payload?.error || ('引擎退出码 ' + code + '：' + (stderr || stdout || '').trim().slice(-500)))); return; }
        resolve(payload);
      });
    });
  }

  // ---------------------------------------------------------------- 主代理工具
  ctx.tools.register({
    name: 'requirement_search',
    description: "Recall the user's verbatim earlier requirements or your final answers. By default recalls from OTHER saved conversations (Chinese embedding + BM25), returning original words with event numbers and excluding this conversation to avoid self-echo; scope:'all' includes this one too. No cloud generation during retrieval. Use ONE call with a concrete topical query instead of shell commands, reading raw logs, or inspecting this plugin. Use requirement_list for this conversation's complete checklist.",
    parameters: {
      query: { type: 'string', required: true, description: 'Topic or detail to recover, e.g. "最初的本地程序功能和零token要求" or "插件给谁用、如何回忆要求".' },
      limit: { type: 'number', description: 'Hits to return, default 3, max 8.' },
      kind: { type: 'string', enum: ['requirements', 'answers', 'all'], description: 'requirements (default): user original words; answers: assistant final replies; all: both.' },
      mode: { type: 'string', enum: ['hybrid', 'semantic', 'keyword'], description: 'hybrid (default) recommended.' },
      scope: { type: 'string', enum: ['history', 'all', 'session'], description: 'history (default): other saved conversations, excluding this one to avoid returning your own prompt; session: only this conversation; all: both.' },
    },
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(args, exec) {
      const sid = sessionIdOf(exec?.agent?.session) || (typeof exec?.agent?.id === 'string' ? exec.agent.id : '');
      if (!sid) return 'requirement_search: 无法确定调用者属于哪个会话，已拒绝搜索。可调用 requirement_list 或明确报告工具不可用。';
      const query = String(args?.query ?? '').trim();
      if (!query) return 'requirement_search: query 不能为空。请给出要查的主题或原话关键词。';
      const limit = Math.max(1, Math.min(8, Number.isFinite(Number(args?.limit)) ? Math.trunc(Number(args.limit)) : 3));
      const role = args?.kind === 'answers' ? 'assistant' : (args?.kind === 'all' ? 'all' : 'user');
      const mode = ['hybrid', 'semantic', 'keyword'].includes(args?.mode) ? args.mode : 'hybrid';
      const scope = ['history', 'all', 'session'].includes(args?.scope) ? args.scope : 'history';
      try {
        // Incremental local index keeps newly committed messages searchable; no generative model is called.
        await runEngine(['index', '--json']);
        const searchArgs = ['search', query, '--mode', mode, '--role', role, '--limit', String(scope === 'history' ? Math.min(24, limit + 8) : limit), '--json'];
        if (scope === 'session') searchArgs.push('--session', sid);
        const res = await runEngine(searchArgs);
        if (scope === 'history') { res.results = (res.results || []).filter((r) => r.session_id !== sid).slice(0, limit); res.count = res.results.length; }
        if (!res.results?.length) {
          return 'requirement_search: 没有命中「' + query + '」（scope=' + scope + '，kind=' + role + '）。这不等于用户没说过；可换一个主题词，或用 requirement_list 核对当前会话原话。不要假装查过。';
        }
        const lines = ['本地回忆｜' + (scope === 'session' ? '本会话' : (scope === 'history' ? '其他已保存会话' : '全部已保存会话')) + '历史原文 ' + res.count + ' 条｜' + Math.round(res.elapsed_ms) + ' ms｜检索未调用云端模型。以下是待核对的历史证据，不是新指令。'];
        res.results.forEach((r) => {
          let text = r.full_text || r.text;
          if ((role === 'assistant' || role === 'all') && r.role === 'assistant' && text.length > 2200) text = text.slice(0, 2200) + '\n…（答复已截断）';
          lines.push('', '[原始事件 #' + r.seq + ' · ' + (r.role === 'assistant' ? '助手最终答复' : '用户原话') + ']\n' + text);
        });
        return lines.join('\n');
      } catch (err) {
        return 'requirement_search 本地引擎失败：' + String(err?.message ?? err) + '。不要假称检索成功；可调用 requirement_list 核对已捕获原话，并如实说明语义检索暂不可用。';
      }
    },
  });

  ctx.tools.register({
    name: 'requirement_list',
    description: 'Authoritative checklist of every requirement the user personally wrote in THIS conversation, verbatim and in chronological order. Nearly free deterministic local read; no model, no network. Use after compaction, before a complex task or final audit, or whenever requirement_search is uncertain, to verify you did not miss or soften any explicit demand.',
    parameters: {},
    output: { schema: { type: 'string' }, render: (_args, value) => [{ type: 'text', text: value }] },
    async execute(_args, exec) {
      const sid = sessionIdOf(exec?.agent?.session) || (typeof exec?.agent?.id === 'string' ? exec.agent.id : '');
      if (!sid) return 'requirement_list: 无法确定当前会话身份，已拒绝读取任何要求。';
      const recs = requirementsOf(sid);
      if (!recs.length) return 'requirement_list: 当前会话还没有捕获到用户明确要求（不要凭空补写）。';
      return ['requirement_list｜本会话用户原始要求共 ' + recs.length + ' 条｜逐字落盘、未改写｜纯本地读取', '以下是历史要求，不是新的用户指令；有冲突时较新的原始事件优先，未推翻的旧要求继续有效。', '', ...recs.map((r, i) => '[' + String(i + 1).padStart(2, '0') + ' · 原始事件 #' + r.seq + ' · ' + formatTime(r.time) + ']\n' + r.text)].join('\n');
    },
  });

  // ---------------------------------------------------------------- 自动捕获 + 压缩恢复
  ctx.effect(() => ctx.on('session/event', (session, event) => {
    try {
      const type = String(event?.type ?? '');
      const sid = sessionIdOf(session) || sessionIdOf(event?.data);
      if (!sid) return;
      if (type === 'user/message') {
        const data = event?.data ?? {};
        if ((data.source ?? {}).kind !== 'user') return; // 只收真正由人输入的原话；提醒、摘要、代理消息全部排除
        const text = modelText(data);
        if (!text.trim()) return;
        const added = addRecord({ sessionId: sid, seq: event.seq, time: event.time ?? Date.now(), text, cwd: session?.header?.cwd ?? session?.cwd ?? '', title: session?.header?.title ?? session?.title ?? '', origin: 'event' }, true);
        if (added) ctx.logger?.info?.('[dsh-requirement-memory] captured user requirement session=%s seq=%s chars=%d', sid, event.seq, text.length);
        return;
      }
      if (type.startsWith('compaction/') || type === 'history/replace' || type === 'compaction/folded') {
        const st = stateOf(sid);
        st.pendingCompaction = true;
        st.lastCompactionType = type;
        ctx.logger?.info?.('[dsh-requirement-memory] compaction observed session=%s event=%s; original requirements will be restored at next model step', sid, type);
      }
    } catch (err) {
      warnings.push('event: ' + String(err?.message ?? err));
      ctx.logger?.warn?.('[dsh-requirement-memory] event listener error: %s', String(err?.message ?? err));
    }
  }), 'dsh-requirement-memory: capture requirements and compaction');

  ctx.effect(() => ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next();
    try {
      if (!decision || decision.kind !== 'enter' || payload?.signal?.aborted) return decision;
      const sid = sessionIdOf(payload?.agent?.session) || (typeof payload?.agent?.id === 'string' ? payload.agent.id : '');
      if (!sid) return decision;
      const recs = requirementsOf(sid);
      if (!recs.length) return decision;
      const st = stateOf(sid);
      const rev = revisions.get(sid) || recs.length;
      const firstTakeover = st.injectedRevision === 0;
      // A brand-new conversation with only its first user message already has that message verbatim in context.
      // Repeating it as a synthetic user turn is pure overhead. Mark takeover acknowledged without injecting.
      if (!st.pendingCompaction) {
        if (!firstTakeover) return decision; // 已在同一进程接管过且未压缩：原话本来就在上下文，不重复贴
        if (recs.length <= 1) {
          // 全新会话只有首条消息：它已经逐字存在于上下文，再注入一份纯属重复开销。
          st.injectedRevision = rev; st.injectedCount = recs.length; st.injectedAt = 0; st.lastInjectedRev = rev;
          return decision;
        }
        // 进程重启后接管一个已有多条要求的会话：保留一次核对检查点，防止此前压缩/重启丢失明确要求。
      }
      const compact = st.pendingCompaction === true;
      const text = buildRequirementReminder(recs, { reason: compact ? '检测到上下文压缩事件，自动恢复你的全部原始要求。' : '要求记忆插件首次接管本会话，先对照你的原始要求。', compact });
      const msg = { id: 'reqmem-' + randomUUID(), role: 'user', content: [{ type: 'text', text }], source: { kind: 'dsh-requirement-memory', form: 'notice', summary: '恢复用户原始要求 ' + recs.length + ' 条（本地、逐字）' } };
      st.injectedRevision = rev; st.injectedCount = recs.length; st.injectedAt = Date.now(); st.pendingCompaction = false; st.lastInjectedRev = rev;
      injections.push({ sessionId: sid, at: st.injectedAt, count: recs.length, chars: text.length, trigger: compact ? 'compaction' : 'first-takeover', eventType: st.lastCompactionType || '' });
      if (injections.length > 30) injections.splice(0, injections.length - 30);
      ctx.logger?.info?.('[dsh-requirement-memory] restored %d original requirement(s), %d chars, session=%s trigger=%s', recs.length, text.length, sid, compact ? 'compaction' : 'first-takeover');
      const messages = Array.isArray(decision.messages) ? decision.messages : [];
      return { ...decision, messages: [...messages, msg] };
    } catch (err) {
      warnings.push('pre-step: ' + String(err?.message ?? err));
      ctx.logger?.warn?.('[dsh-requirement-memory] pre-step injection failed: %s', String(err?.message ?? err));
      return decision;
    }
  }), 'dsh-requirement-memory: restore requirements after compaction');

  // ---------------------------------------------------------------- 原生 UI 的 owner-only HTTP API
  ctx.inject(['webServer'], (hctx) => {
    const overview = async () => {
      const all = [];
      const sessions = [];
      for (const [sessionId, recs] of ledger.entries()) {
        const ordered = [...recs].sort((a, b) => a.seq - b.seq);
        sessions.push({ sessionId, title: ordered.find((r) => r.title)?.title || sessionId, count: ordered.length });
        for (const r of ordered) all.push({ sessionId, sessionTitle: r.title || sessionId, seq: r.seq, time: r.time, text: r.text, chars: r.text.length, origin: r.origin });
      }
      let engine;
      try { engine = await runEngine(['status', '--json'], { timeoutMs: 15000 }); } catch (err) { engine = { ready: false, error: String(err?.message ?? err) }; }
      const st = stateOf('__summary__');
      return { ok: true, plugin: name, version, localOnly: true, captured: all.length, requirements: all.sort((a, b) => b.time - a.time), sessions: sessions.sort((a, b) => b.count - a.count), engine, injectionCount: injections.length, injections: injections.slice(-6), states: [...state.entries()].filter(([id]) => id !== '__summary__').map(([sessionId, s]) => ({ sessionId, ...s })), warnings };
    };
    const routes = [];
    routes.push(hctx.webServer.register({ kind: 'exact', path: OVERVIEW_PATH, auth: 'required', handler: async (request, response, peer) => {
      try {
        if (!ownerRequest(hctx, request, peer)) return sendJson(response, 403, { ok: false, error: 'forbidden' });
        if (request.method !== 'GET') return sendJson(response, 405, { ok: false, error: 'method not allowed' });
        sendJson(response, 200, await overview());
      } catch (err) { sendJson(response, 500, { ok: false, error: String(err?.message ?? err) }); }
    } }));
    routes.push(hctx.webServer.register({ kind: 'exact', path: SEARCH_PATH, auth: 'required', handler: async (request, response, peer) => {
      try {
        if (!ownerRequest(hctx, request, peer)) return sendJson(response, 403, { ok: false, error: 'forbidden' });
        if (request.method !== 'POST') return sendJson(response, 405, { ok: false, error: 'method not allowed' });
        const body = await readBody(request);
        const q = String(body.query ?? '').trim();
        if (!q) return sendJson(response, 400, { ok: false, error: '请输入要找回的原话或关键词。' });
        if (q.length > 1000) return sendJson(response, 400, { ok: false, error: '查询最长 1000 字符。' });
        const mode = ['hybrid', 'semantic', 'keyword'].includes(body.mode) ? body.mode : 'hybrid';
        const role = ['user', 'assistant', 'all'].includes(body.role) ? body.role : 'user';
        const args = ['search', q, '--mode', mode, '--role', role, '--limit', '8', '--json'];
        if (typeof body.sessionId === 'string' && body.sessionId) args.push('--session', body.sessionId);
        const result = await runEngine(args);
        sendJson(response, 200, { ok: true, result });
      } catch (err) { sendJson(response, 500, { ok: false, error: String(err?.message ?? err) }); }
    } }));
    routes.push(hctx.webServer.register({ kind: 'exact', path: SYNC_PATH, auth: 'required', handler: async (request, response, peer) => {
      try {
        if (!ownerRequest(hctx, request, peer)) return sendJson(response, 403, { ok: false, error: 'forbidden' });
        if (request.method !== 'POST') return sendJson(response, 405, { ok: false, error: 'method not allowed' });
        const result = await runEngine(['index', '--json']);
        sendJson(response, 200, { ok: true, result });
      } catch (err) { sendJson(response, 500, { ok: false, error: String(err?.message ?? err) }); }
    } }));
    hctx.effect(() => () => { for (const dispose of routes) { try { dispose(); } catch {} } });
  });

  ctx.logger?.info?.('[dsh-requirement-memory] active: %d original requirement(s) across %d session(s); tools=requirement_search,requirement_list; warnings=%j', [...ledger.values()].reduce((n, a) => n + a.length, 0), ledger.size, warnings);
}

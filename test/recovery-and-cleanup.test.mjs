import test from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { forgetSessions } from '../index.js';
import forgetSessionsForPurge from '../purge-hook.mjs';
import { addDoc, createHost, depsDir, enginePath, modelsDir, probeEngine, VAULT_SCHEMA } from './helpers.mjs';

function tempRoot(t, prefix) {
  const root = mkdtempSync(join(tmpdir(), prefix));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

function emit(host, session, event) {
  for (const fn of host.handlers.get('session/event') ?? []) fn(session, event);
}

function userMessage(seq, text) {
  return { seq, time: seq * 1000, type: 'user/message', data: { role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } } };
}

test('single-requirement compaction state survives a real apply restart and injects only once', async (t) => {
  const root = tempRoot(t, 'reqmem-r2-');
  const sid = 'session-single-restart';
  const session = { id: sid, header: { cwd: root, title: 'single' } };
  const next = async () => ({ kind: 'enter', messages: [] });
  const stateFile = join(root, 'ledger', 'recovery-state.json');
  const requirement = '唯一要求：压缩后重启也必须恢复这条原话。';

  const h1 = createHost(root);
  emit(h1, session, userMessage(1, requirement));
  const fresh = await h1.handlers.get('agent/pre-step')[0]({ agent: { session }, step: 1, turn: 1 }, next);
  assert.equal(fresh.messages.length, 0, 'fresh first message stays un-duplicated');
  emit(h1, session, { seq: 2, time: 2000, type: 'compaction/summary', data: {} });
  assert.equal(existsSync(stateFile), true, 'pending compaction is persisted before the next step');
  assert.equal(JSON.parse(readFileSync(stateFile, 'utf8')).sessions[sid].pendingCompaction, true);
  h1.dispose();

  // New apply() over the same ledger simulates a plugin/process restart after compaction.
  const h2 = createHost(root);
  const recovered = await h2.handlers.get('agent/pre-step')[0]({ agent: { session }, step: 2, turn: 1 }, next);
  assert.equal(recovered.messages.length, 1, 'single requirement is restored exactly once after restart');
  assert.ok(recovered.messages[0].content[0].text.includes(requirement));
  assert.equal(recovered.messages[0].source.kind, 'dsh-requirement-memory');
  assert.equal(existsSync(stateFile), false, 'pending marker is cleared after successful injection');
  const later = await h2.handlers.get('agent/pre-step')[0]({ agent: { session }, step: 3, turn: 2 }, next);
  assert.equal(later.messages.length, 0, 'later ordinary steps do not repeat the checklist');
  h2.dispose();

  const h3 = createHost(root);
  const afterSecondRestart = await h3.handlers.get('agent/pre-step')[0]({ agent: { session }, step: 1, turn: 1 }, next);
  assert.equal(afterSecondRestart.messages.length, 0, 'a second restart does not inject again');
  h3.dispose();
});

test('torn ledger tails are quarantined, rewritten on clean boundaries, and never corrupt the next record', async (t) => {
  const root = tempRoot(t, 'reqmem-r3-');
  const ledgerDir = join(root, 'ledger');
  mkdirSync(ledgerDir, { recursive: true });
  const ledgerPath = join(ledgerDir, 'requirements.jsonl');
  const session = { id: 's1', header: { cwd: root, title: 't' } };
  const record = (seq, text) => JSON.stringify({ sessionId: 's1', seq, time: seq * 1000, text, cwd: root, title: 't', origin: 'event' });
  const first = record(1, '旧要求一');
  writeFileSync(ledgerPath, first + '\n' + '{"sessionId":"s1","seq":2,"text":"半写被截断', 'utf8');

  const h1 = createHost(root, { ledgerDir });
  assert.equal(readFileSync(ledgerPath, 'utf8'), first + '\n', 'valid lines survive and the file ends with a newline');
  const backups = readdirSync(ledgerDir).filter((name) => name.startsWith('requirements.corrupt-'));
  assert.equal(backups.length, 1);
  assert.ok(readFileSync(join(ledgerDir, backups[0]), 'utf8').includes('半写被截断'));
  emit(h1, session, userMessage(3, '新要求三'));
  assert.deepEqual(readFileSync(ledgerPath, 'utf8').trim().split(/\r?\n/).map((line) => JSON.parse(line).seq), [1, 3]);
  h1.dispose();

  // Corruption that appears after load must not capture the next appended record either.
  const h2 = createHost(root, { ledgerDir });
  appendFileSync(ledgerPath, '{"sessionId":"s1","seq":4,"text":"半写尾巴', 'utf8');
  emit(h2, session, userMessage(5, '新要求五'));
  const raw = readFileSync(ledgerPath, 'utf8');
  assert.ok(raw.endsWith('\n'));
  const physical = raw.trim().split(/\r?\n/);
  assert.equal(physical.length, 4, 'torn line and new record stay on separate physical lines');
  assert.ok(physical[2].includes('半写尾巴'));
  assert.equal(JSON.parse(physical[3]).seq, 5);
  assert.ok(!physical[3].includes('半写尾巴'), 'new record is not glued to the damaged tail');
  h2.dispose();

  const h3 = createHost(root, { ledgerDir });
  const listed = await h3.tools.get('requirement_list').execute({}, { agent: { id: 's1', session: { id: 's1' } } });
  assert.ok(listed.includes('共 3 条'), listed);
  for (const expected of ['旧要求一', '新要求三', '新要求五']) assert.ok(listed.includes(expected));
  const backupsAfter = readdirSync(ledgerDir).filter((name) => name.startsWith('requirements.corrupt-'));
  assert.equal(backupsAfter.length, 2);
  assert.ok(backupsAfter.some((name) => readFileSync(join(ledgerDir, name), 'utf8').includes('半写尾巴')));
  h3.dispose();
});

test('forgetSessions removes only the target session from ledger, vault, live tools and overview', async (t) => {
  const engine = probeEngine();
  if (!engine.ok) return t.skip('bundled Python engine dependencies unavailable: ' + engine.reason);
  const root = tempRoot(t, 'reqmem-forget-');
  const ledgerDir = join(root, 'ledger');
  mkdirSync(ledgerDir, { recursive: true });
  const target = 'session-forget-target';
  const other = 'session-forget-other';
  const caller = 'session-current-caller';
  const ledgerPath = join(ledgerDir, 'requirements.jsonl');
  const targetText = 'target secret requirement 原始要求';
  const otherText = 'other keep requirement 其他要求';
  const ledgerLine = (sessionId, text) => JSON.stringify({ sessionId, seq: 1, time: 1000, text, cwd: root, title: sessionId, origin: 'event' });
  writeFileSync(ledgerPath, ledgerLine(target, targetText) + '\n' + ledgerLine(other, otherText) + '\n', 'utf8');
  writeFileSync(join(ledgerDir, 'recovery-state.json'), JSON.stringify({
    version: 1,
    sessions: {
      [target]: { pendingCompaction: true, lastCompactionType: 'compaction/summary' },
      [other]: { pendingCompaction: true, lastCompactionType: 'compaction/summary' },
    },
  }), 'utf8');

  const sessionsDir = join(root, 'sessions');
  const project = 'audit-project';
  const native = {};
  for (const sid of [target, other]) {
    const dir = join(sessionsDir, project, sid);
    mkdirSync(dir, { recursive: true });
    const log = join(dir, 'session.v4.jsonl.zstd');
    writeFileSync(log, 'x');
    const st = statSync(log, { bigint: true });
    native[sid] = { path: log, size: Number(st.size), mtimeNs: st.mtimeNs };
  }
  const dbPath = join(root, 'vault.sqlite3');
  const db = new DatabaseSync(dbPath);
  db.exec(VAULT_SCHEMA);
  db.exec('PRAGMA journal_mode=WAL');
  for (const [sid, text] of [[target, 'target secret vault text'], [other, 'other keep vault text']]) {
    db.prepare('INSERT INTO sessions(id,native_file,cwd,title,created_at,file_size,mtime_ns) VALUES (?,?,?,?,?,?,?)')
      .run(sid, native[sid].path, root, sid, 0, native[sid].size, native[sid].mtimeNs);
    addDoc(db, { sessionId: sid, seq: 1, role: 'user', time: 1000, text });
  }
  db.close();

  const cfg = { workspaceRoot: root, ledgerDir, dbPath, enginePath, depsDir, modelsDir: join(root, 'no-models'), pythonPath: engine.python };
  const previousSessionsDir = process.env.WB_VAULT_SESSIONS_DIR;
  process.env.WB_VAULT_SESSIONS_DIR = sessionsDir;
  const host = createHost(root, cfg);
  try {
    const list = host.tools.get('requirement_list');
    assert.ok((await list.execute({}, { agent: { id: target, session: { id: target } } })).includes(targetText));
    const search = host.tools.get('requirement_search');
    const before = await search.execute({ query: 'target', mode: 'keyword', scope: 'all', limit: 5 }, { agent: { id: caller, session: { id: caller } } });
    assert.ok(before.includes('target secret'), before);

    // Simulate purge having removed the native target log before calling the cleanup API.
    rmSync(join(sessionsDir, project, target), { recursive: true, force: true });
    // Exercise the exact module purge loads: the hook has no config argument and must reuse the host-applied config.
    const report = await forgetSessionsForPurge([target, 'session-absent']);
    assert.equal(report.ok, true);
    assert.equal(report.ledger.removed, 1);
    assert.equal(report.ledger.kept, 1);
    assert.equal(report.recovery.removed, 1);
    assert.equal(report.vault.sessions_removed, 1);
    assert.equal(report.vault.docs_removed, 1);
    assert.equal(report.vault.chunks_removed, 1);
    assert.equal(report.vault.vacuumed, true);
    assert.equal(report.vault.integrity, 'ok');

    const ledgerAfter = readFileSync(ledgerPath, 'utf8');
    assert.ok(ledgerAfter.endsWith('\n'));
    assert.deepEqual(ledgerAfter.trim().split(/\r?\n/).map((line) => JSON.parse(line).sessionId), [other]);
    const stateAfter = JSON.parse(readFileSync(join(ledgerDir, 'recovery-state.json'), 'utf8'));
    assert.deepEqual(Object.keys(stateAfter.sessions), [other]);

    const check = new DatabaseSync(dbPath, { readOnly: true });
    const counts = check.prepare(
      'SELECT (SELECT COUNT(*) FROM sessions WHERE id=?) AS ts, (SELECT COUNT(*) FROM docs WHERE session_id=?) AS td, '
      + '(SELECT COUNT(*) FROM chunks WHERE doc_id IN (SELECT id FROM docs WHERE session_id=?)) AS tc, '
      + '(SELECT COUNT(*) FROM sessions WHERE id=?) AS os, (SELECT COUNT(*) FROM docs WHERE session_id=?) AS od, '
      + '(SELECT COUNT(*) FROM chunks c JOIN docs d ON d.id=c.doc_id WHERE d.session_id=?) AS oc'
    ).get(target, target, target, other, other, other);
    assert.deepEqual([counts.ts, counts.td, counts.tc, counts.os, counts.od, counts.oc].map(Number), [0, 0, 0, 1, 1, 1]);
    check.close();
    for (const suffix of ['', '-wal', '-shm']) {
      const file = dbPath + suffix;
      if (existsSync(file)) assert.equal(readFileSync(file).includes(Buffer.from('target secret vault text')), false, 'deleted target text remains in ' + file);
    }

    const targetList = await list.execute({}, { agent: { id: target, session: { id: target } } });
    assert.ok(targetList.includes('还没有捕获'), targetList);
    const otherList = await list.execute({}, { agent: { id: other, session: { id: other } } });
    assert.ok(otherList.includes(otherText), otherList);

    const afterTarget = await search.execute({ query: 'target', mode: 'keyword', scope: 'all', limit: 5 }, { agent: { id: caller, session: { id: caller } } });
    assert.ok(!afterTarget.includes('target secret'), afterTarget);
    assert.ok(afterTarget.includes('没有命中'), afterTarget);
    const afterOther = await search.execute({ query: 'other', mode: 'keyword', scope: 'all', limit: 5 }, { agent: { id: caller, session: { id: caller } } });
    assert.ok(afterOther.includes('other keep vault text'), afterOther);

    const route = host.routes.get('/dsh-requirement-memory/overview');
    let statusCode;
    let payload;
    const response = { writeHead(code) { statusCode = code; }, end(body) { payload = JSON.parse(body); } };
    await route.handler({ method: 'GET', headers: {} }, response, { principal: { kind: 'owner' } });
    assert.equal(statusCode, 200);
    assert.equal(payload.ok, true);
    assert.equal(payload.requirements.some((r) => r.sessionId === target), false);
    assert.equal(payload.requirements.some((r) => r.sessionId === other), true);

    await assert.rejects(() => forgetSessions([123], { config: cfg }), TypeError);
  } finally {
    host.dispose();
    if (previousSessionsDir === undefined) delete process.env.WB_VAULT_SESSIONS_DIR;
    else process.env.WB_VAULT_SESSIONS_DIR = previousSessionsDir;
  }
});

test('forgetSessions reports cleanup failures explicitly instead of silently succeeding', async (t) => {
  const root = tempRoot(t, 'reqmem-forget-fail-');
  const ledgerDir = join(root, 'ledger');
  mkdirSync(ledgerDir, { recursive: true });
  const ledgerPath = join(ledgerDir, 'requirements.jsonl');
  writeFileSync(ledgerPath, JSON.stringify({ sessionId: 'target', seq: 1, time: 1, text: 'target', cwd: '', title: '', origin: 'event' }) + '\n', 'utf8');
  const dbPath = join(root, 'broken.sqlite3');
  writeFileSync(dbPath, 'this is not a sqlite database', 'utf8');
  let failure;
  try {
    await forgetSessions(['target'], { config: { workspaceRoot: root, ledgerDir, dbPath } });
  } catch (error) {
    failure = error;
  }
  assert.ok(failure, 'forgetSessions must reject when the vault cannot be cleaned');
  assert.equal(failure.code, 'forget-failed');
  assert.match(failure.message, /^forgetSessions failed: vault:/);
  assert.equal(failure.report.ok, true);
  assert.equal(failure.report.ledger.removed, 1);
  assert.ok(failure.report.vault.error);
});

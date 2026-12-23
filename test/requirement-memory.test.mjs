import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import vm from 'node:vm';
import { apply, buildRequirementReminder, name } from '../index.js';

function fakeHost(root) {
  const handlers = new Map(); const tools = new Map(); const routes = new Map(); const slots = new Map();
  const ctx = {
    logger: { info() {}, warn() {} },
    tools: { register(def) { tools.set(def.name, def); return () => tools.delete(def.name); } },
    effect(fn) { const d = fn(); return typeof d === 'function' ? d : () => {}; },
    on(type, fn) { if (!handlers.has(type)) handlers.set(type, []); handlers.get(type).push(fn); return () => {}; },
    inject(names, cb) { cb(ctx); },
    webServer: { getOrigin: () => 'http://127.0.0.1:1570', register(route) { routes.set(route.path, route); return () => routes.delete(route.path); } },
  };
  apply(ctx, { workspaceRoot: root, ledgerDir: join(root, 'ledger'), dbPath: join(root, 'missing.sqlite3'), enginePath: join(root, 'missing.py'), depsDir: join(root, 'deps'), pythonPath: join(root, 'missing.exe') });
  return { ctx, tools, routes, handlers };
}

test('buildRequirementReminder keeps all original words and newest-wins policy', () => {
  const text = buildRequirementReminder([{ seq: 19, time: 1700000000000, text: '旧要求：必须用红色。' }, { seq: 3, time: 1600000000000, text: '先保存原话。' }], { compact: true });
  assert.ok(text.startsWith('<requirement-memory>'));
  assert.ok(text.includes('共 2 条'));
  assert.ok(text.includes('旧要求：必须用红色。'));
  assert.ok(text.includes('先保存原话。'));
  assert.ok(text.includes('原始事件 #19'));
  assert.ok(text.indexOf('#3') < text.indexOf('#19'), 'chronological order');
  assert.ok(text.includes('原始事件编号更大（更新）的用户消息为准'));
  assert.ok(text.includes('不要为了回忆而通读旧对话'));
  assert.ok(text.includes('不得把没做成说成已完成'));
});

test('host captures only genuine user text, injects once on takeover and again after compaction', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-reqmem-'));
  const host = fakeHost(root);
  assert.equal(name, 'dsh-requirement-memory');
  assert.deepEqual([...host.tools.keys()].sort(), ['requirement_list', 'requirement_search']);
  assert.ok(host.routes.has('/dsh-requirement-memory/overview'));
  assert.ok(host.routes.has('/dsh-requirement-memory/search'));
  assert.ok(host.routes.has('/dsh-requirement-memory/sync'));
  const sid = 'session-test-isolated';
  const session = { id: sid, header: { cwd: root, title: '测试会话' } };
  for (const fn of host.handlers.get('session/event')) {
    fn(session, { seq: 1, time: 1000, type: 'user/message', data: { role: 'user', content: [{ type: 'text', text: '第一要求：入口必须点一下就在 DSH 里。' }], source: { kind: 'user' } } });
    fn(session, { seq: 2, time: 1001, type: 'user/message', data: { role: 'user', content: [{ type: 'text', text: '系统提醒，不是用户要求。' }], source: { kind: 'runtime-context' } } });
    fn(session, { seq: 3, time: 2000, type: 'user/message', data: { role: 'user', content: [{ type: 'text', text: '第二要求：不要通读旧对话，直接检索原话。' }], source: { kind: 'user' } } });
  }
  const pre = host.handlers.get('agent/pre-step')[0];
  const payload = { agent: { session }, step: 1, turn: 1 };
  const next = async () => ({ kind: 'enter', messages: [] });
  const d1 = await pre(payload, next);
  assert.equal(d1.messages.length, 1);
  assert.equal(d1.messages[0].role, 'user');
  assert.equal(d1.messages[0].source.kind, 'dsh-requirement-memory');
  assert.ok(d1.messages[0].content[0].text.includes('第一要求：入口必须点一下就在 DSH 里。'));
  assert.ok(d1.messages[0].content[0].text.includes('第二要求：不要通读旧对话，直接检索原话。'));
  assert.ok(!d1.messages[0].content[0].text.includes('系统提醒，不是用户要求'));
  const toolList = host.tools.get('requirement_list');
  const listed = await toolList.execute({}, { agent: { id: sid, session } });
  assert.ok(listed.includes('共 2 条'));
  assert.ok(listed.includes('第一要求：入口必须点一下就在 DSH 里。'));
  const isolated = await toolList.execute({}, { agent: { id: 'another-session', session: { id: 'another-session' } } });
  assert.ok(isolated.includes('还没有捕获'));
  // No compaction: ordinary later step is not bloated with a repeated checklist.
  const d2 = await pre({ ...payload, step: 2 }, next);
  assert.equal(d2.messages.length, 0);
  for (const fn of host.handlers.get('session/event')) fn(session, { seq: 10, time: 3000, type: 'compaction/summary', data: {} });
  const d3 = await pre(payload, next);
  assert.equal(d3.messages.length, 1);
  assert.ok(d3.messages[0].content[0].text.includes('上下文刚刚被压缩'));
  assert.ok(d3.messages[0].content[0].text.includes('共 2 条'));
  const d4 = await pre(payload, next);
  assert.equal(d4.messages.length, 0, 'compaction checkpoint is injected once, not every step');
  // New explicit requirement is captured immediately; it is already visible in ordinary chat, then included on next compaction.
  for (const fn of host.handlers.get('session/event')) fn(session, { seq: 20, time: 4000, type: 'user/message', data: { role: 'user', content: [{ type: 'text', text: '第三要求：UI 要原生侧栏入口。' }], source: { kind: 'user' } } });
  const d5 = await pre(payload, next);
  assert.equal(d5.messages.length, 0);
  for (const fn of host.handlers.get('session/event')) fn(session, { seq: 21, time: 4100, type: 'compaction/end', data: {} });
  const d6 = await pre(payload, next);
  assert.equal(d6.messages.length, 1);
  assert.ok(d6.messages[0].content[0].text.includes('共 3 条'));
  assert.ok(d6.messages[0].content[0].text.includes('第三要求：UI 要原生侧栏入口。'));
  assert.ok(!d6.messages[0].content[0].text.includes('系统提醒，不是用户要求'));
  const ledgerPath = join(root, 'ledger', 'requirements.jsonl');
  const lines = readFileSync(ledgerPath, 'utf8').trim().split(/\r?\n/).map((x) => JSON.parse(x));
  assert.equal(lines.length, 3);
  assert.ok(lines.every((x) => x.origin === 'event'));
});

test('fresh first message is not duplicated; real compaction and multi-requirement takeover still recover', async () => {
  const root = mkdtempSync(join(tmpdir(), 'dsh-reqmem-lean-'));
  const host = fakeHost(root);
  const sid = 'session-lean-fresh';
  const session = { id: sid, header: { cwd: root, title: '新会话' } };
  const emit = (seq, text) => { for (const fn of host.handlers.get('session/event')) fn(session, { seq, time: seq * 1000, type: 'user/message', data: { role: 'user', content: [{ type: 'text', text }], source: { kind: 'user' } } }); };
  emit(1, '唯一首条要求：不要重复注入已经可见的原话。');
  const pre = host.handlers.get('agent/pre-step')[0];
  const next = async () => ({ kind: 'enter', messages: [] });
  const first = await pre({ agent: { session }, step: 1, turn: 1 }, next);
  assert.equal(first.messages.length, 0, 'a single first message is already in context; no duplicate user turn');
  const second = await pre({ agent: { session }, step: 2, turn: 1 }, next);
  assert.equal(second.messages.length, 0, 'takeover stays acknowledged on later ordinary steps');
  for (const fn of host.handlers.get('session/event')) fn(session, { seq: 9, time: 9000, type: 'compaction/summary', data: {} });
  const recovered = await pre({ agent: { session }, step: 3, turn: 1 }, next);
  assert.equal(recovered.messages.length, 1, 'real compaction still restores the original words');
  assert.ok(recovered.messages[0].content[0].text.includes('唯一首条要求：不要重复注入已经可见的原话。'));
  assert.equal((await pre({ agent: { session }, step: 4, turn: 1 }, next)).messages.length, 0);
  // After a process restart, a conversation with several captured requirements still gets one safety checklist.
  emit(20, '第二条要求：回答必须给出原始事件编号。');
  const restarted = fakeHost(root);
  const takeover = await restarted.handlers.get('agent/pre-step')[0]({ agent: { session }, step: 1, turn: 1 }, next);
  assert.equal(takeover.messages.length, 1);
  assert.ok(takeover.messages[0].content[0].text.includes('第二条要求：回答必须给出原始事件编号。'));
});

test('native client contributes one real better-sidebar tab and no footer/overlay fallbacks', () => {
  const clientPath = resolve(import.meta.dirname, '..', 'client.js');
  let definition;
  const created = [];
  const sandbox = { window: { __ModuleLoader__: { load(d) { definition = d; } } }, document: { createElement: () => { const el = { dataset: {}, remove() {}, textContent: '' }; created.push(el); return el; }, head: { appendChild() {} } } };
  vm.runInNewContext(readFileSync(clientPath, 'utf8'), sandbox, { filename: clientPath });
  assert.equal(definition.id, 'dsh-requirement-memory');
  const fakeReact = { createElement(type, props, ...children) { return { type, props, children }; }, useSyncExternalStore(_subscribe, getSnapshot) { return getSnapshot(); } };
  const plugin = definition.factory((id) => { assert.equal(id, 'react'); return fakeReact; });
  assert.deepEqual([...plugin.inject], ['betterSidebar']);
  const registered = [];
  const effects = [];
  const ctx = { effect(fn) { const dispose = fn(); if (typeof dispose === 'function') effects.push(dispose); }, betterSidebar: { registerTab(descriptor) { registered.push(descriptor); return () => {}; } } };
  plugin.apply(ctx);
  assert.equal(registered.length, 1);
  const tab = registered[0];
  assert.equal(tab.id, 'lean-workbench:requirements');
  assert.equal(tab.title(), '要求记忆');
  assert.equal(tab.single, true);
  assert.ok(tab.description().includes('压缩后回灌'));
  assert.equal(typeof tab.component, 'function');
  const tree = tab.component({});
  assert.equal(typeof tree.type, 'function');
  const surface = tree.type(tree.props);
  assert.equal(surface.props.className, 'rm-tabsurface', 'embedded component uses a shrinkable flex class, not an inline fixed minimum height');
  assert.equal(surface.props.style, undefined);
  assert.equal(effects.length, 2, 'style and tab registration receive lifecycle disposers');
  const css = created[0].textContent;
  assert.match(css, /\.rm-tabsurface \{[^}]*flex:1 1 0%;[^}]*min-height:0;[^}]*overflow:hidden;/);
  assert.match(css, /\.rm-tabsurface \.rm-body \{[^}]*flex:1 1 0%;[^}]*min-height:0;[^}]*overflow-y:auto/);
  assert.ok(!css.includes('.rm-tabsurface .rm-body { overflow:visible'));
  const source = readFileSync(clientPath, 'utf8');
  assert.ok(!source.includes('registerTab({ id: \'lean-workbench:workbench\''));
  assert.ok(source.includes("fetch(url, { credentials: 'same-origin'"));
  assert.ok(!source.includes('sidebar_open'));
});

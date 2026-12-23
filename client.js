window.__ModuleLoader__.load({
  id: 'dsh-requirement-memory',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const NS = 'dsh-requirement-memory'
    const OVERVIEW_PATH = '/dsh-requirement-memory/overview'
    const SEARCH_PATH = '/dsh-requirement-memory/search'
    const SYNC_PATH = '/dsh-requirement-memory/sync'
    const MODE_LABEL = { hybrid: '语义 + 关键词', semantic: '纯语义', keyword: '纯关键词' }
    const CSS = [
      '@keyframes rm-spin { to { transform: rotate(360deg); } }',
      '.rm-footer-action { flex:0 0 100%; width:100%; display:flex; align-items:center; gap:8px; margin:0 0 4px; padding:9px 12px; min-height:38px; box-sizing:border-box; appearance:none; border:0; border-radius:10px; cursor:pointer; color:var(--dsw-alias-label-secondary); background:transparent; font:inherit; font-size:14px; text-align:left; }',
      '.rm-footer-action:hover { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-interactive-bg-hover,var(--dsw-alias-bg-layer-3)); }',
      '.rm-footer-action:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }',
      '.rm-footer-action-rail { flex:0 0 auto; width:38px; height:38px; padding:0; margin:0 auto 4px; justify-content:center; }',
      '.rm-footer-label { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }',
      '.rm-overlay { position:fixed; inset:0; z-index:1000; display:flex; align-items:center; justify-content:center; padding:24px; box-sizing:border-box; background:rgba(0,0,0,.46); backdrop-filter:blur(3px); }',
      '.rm-dialog { width:min(920px,calc(100vw - 32px)); max-height:min(88vh,920px); display:flex; flex-direction:column; box-sizing:border-box; color:var(--dsw-alias-label-primary,#e8eef7); background:var(--dsw-alias-bg-layer-2,var(--dsw-alias-bg-layer-1,#121c29)); border:1px solid var(--dsw-alias-border-l2,var(--dsw-alias-border-l1,rgba(140,165,195,.25))); border-radius:20px; box-shadow:0 24px 80px rgba(0,0,0,.42); overflow:hidden; font-family:var(--dsw-alias-font-family,inherit); }',
      '.rm-head { display:flex; gap:13px; align-items:center; padding:20px 22px 15px; border-bottom:1px solid var(--dsw-alias-border-l1,rgba(140,165,195,.18)); }',
      '.rm-logo { width:42px; height:42px; flex:none; display:grid; place-items:center; border-radius:13px; color:var(--dsw-alias-brand-primary,#4da3ff); background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4da3ff) 13%,transparent); }',
      '.rm-head-copy { flex:1; min-width:0; }',
      '.rm-title { margin:0; font-size:19px; font-weight:650; letter-spacing:-.01em; }',
      '.rm-sub { margin:4px 0 0; font-size:12.5px; line-height:1.55; color:var(--dsw-alias-label-secondary); }',
      '.rm-close { width:34px; height:34px; flex:none; border:0; border-radius:9px; cursor:pointer; color:var(--dsw-alias-label-secondary); background:transparent; font-size:24px; line-height:1; }',
      '.rm-close:hover { color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-layer-3,rgba(128,150,180,.12)); }',
      '.rm-body { padding:17px 22px 22px; overflow:auto; min-height:0; }',
      '.rm-banner { display:flex; gap:9px; align-items:flex-start; padding:10px 13px; margin-bottom:13px; border-radius:11px; font-size:12.5px; line-height:1.75; color:var(--dsw-alias-label-secondary); background:color-mix(in srgb,var(--dsw-alias-brand-primary,#4da3ff) 7%,transparent); border:1px solid color-mix(in srgb,var(--dsw-alias-brand-primary,#4da3ff) 19%,transparent); }',
      '.rm-banner b { color:var(--dsw-alias-label-primary); font-weight:600; }',
      '.rm-stats { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:14px; }',
      '.rm-stat { min-width:112px; flex:1; padding:10px 12px; border-radius:11px; border:1px solid var(--dsw-alias-border-l1,rgba(140,165,195,.18)); background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#121c29) 72%,transparent); }',
      '.rm-stat b { display:block; font-size:16px; font-weight:650; line-height:1.3; margin-bottom:3px; font-variant-numeric:tabular-nums; }',
      '.rm-stat small { display:block; font-size:11px; line-height:1.45; color:var(--dsw-alias-label-secondary); }',
      '.rm-good { color:var(--dsw-alias-state-success-primary,#2dbd8c); }',
      '.rm-warn { color:var(--dsw-alias-state-warn-primary,#e0a43a); }',
      '.rm-form { display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px; }',
      '.rm-input { flex:1 1 240px; min-width:0; height:38px; box-sizing:border-box; padding:0 12px; border-radius:10px; border:1px solid var(--dsw-alias-border-l1,rgba(140,165,195,.25)); color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-layer-1,#0d1622); font:inherit; font-size:13.5px; outline:none; }',
      '.rm-input:focus { border-color:var(--dsw-alias-brand-primary,#4da3ff); }',
      '.rm-select { height:38px; padding:0 9px; border-radius:10px; border:1px solid var(--dsw-alias-border-l1,rgba(140,165,195,.25)); color:var(--dsw-alias-label-primary); background:var(--dsw-alias-bg-layer-1,#0d1622); font:inherit; font-size:12.5px; }',
      '.rm-btn { height:38px; padding:0 14px; border-radius:10px; border:1px solid var(--dsw-alias-border-l1,rgba(140,165,195,.25)); background:transparent; color:var(--dsw-alias-label-primary); font:inherit; font-size:13px; font-weight:550; cursor:pointer; white-space:nowrap; }',
      '.rm-btn:hover { background:var(--dsw-alias-bg-layer-3,rgba(128,150,180,.1)); }',
      '.rm-btn:disabled { opacity:.55; cursor:default; }',
      '.rm-btn-primary { border-color:#2d7ff0; color:#fff; background:#2f80ed; }',
      '.rm-btn-primary:hover { filter:brightness(1.1); background:#2f80ed; }',
      '.rm-btn-ghost { height:33px; font-size:12px; padding:0 10px; }',
      '.rm-row-actions { display:flex; flex-wrap:wrap; gap:8px; align-items:center; justify-content:space-between; margin-bottom:11px; }',
      '.rm-result-meta { font-size:12px; color:var(--dsw-alias-label-secondary); line-height:1.6; }',
      '.rm-list { display:flex; flex-direction:column; gap:10px; }',
      '.rm-card { border:1px solid var(--dsw-alias-border-l1,rgba(140,165,195,.18)); border-radius:13px; padding:12px 14px 13px; background:color-mix(in srgb,var(--dsw-alias-bg-layer-1,#0d1622) 62%,transparent); }',
      '.rm-card.assistant { border-style:dashed; }',
      '.rm-card-head { display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:8px; font-size:11.5px; color:var(--dsw-alias-label-secondary); }',
      '.rm-role { padding:2px 7px; border-radius:6px; font-weight:600; color:var(--dsw-alias-state-success-primary,#46d6a0); background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#46d6a0) 11%,transparent); }',
      '.rm-role.assistant { color:var(--dsw-alias-brand-primary,#6ab4ff); background:color-mix(in srgb,var(--dsw-alias-brand-primary,#6ab4ff) 11%,transparent); }',
      '.rm-score { margin-left:auto; font-variant-numeric:tabular-nums; }',
      '.rm-text { margin:0; white-space:pre-wrap; overflow-wrap:anywhere; font:inherit; font-size:13.5px; line-height:1.82; color:var(--dsw-alias-label-primary,#e8eef7); }',
      '.rm-empty { padding:28px 15px; text-align:center; color:var(--dsw-alias-label-secondary); font-size:13px; line-height:1.8; }',
      '.rm-error { color:var(--dsw-alias-state-danger-primary,#f16c7a); background:color-mix(in srgb,var(--dsw-alias-state-danger-primary,#f16c7a) 8%,transparent); border:1px solid color-mix(in srgb,var(--dsw-alias-state-danger-primary,#f16c7a) 22%,transparent); border-radius:11px; padding:10px 12px; margin-bottom:11px; font-size:12.5px; line-height:1.7; }',
      '.rm-loading { display:flex; align-items:center; justify-content:center; gap:9px; padding:24px; color:var(--dsw-alias-label-secondary); font-size:13px; }',
      '.rm-spin { width:14px; height:14px; display:inline-block; border:2px solid currentColor; border-right-color:transparent; border-radius:50%; animation:rm-spin .8s linear infinite; vertical-align:-2px; margin-right:5px; }',
      '.rm-foot { margin-top:13px; font-size:11.5px; color:var(--dsw-alias-label-secondary); line-height:1.8; }',
      '.rm-wb-overlay { position:fixed; inset:0; z-index:1100; display:flex; align-items:center; justify-content:center; padding:12px; box-sizing:border-box; background:rgba(2,8,15,.78); backdrop-filter:blur(5px); }',
      '.rm-wb-dialog { width:min(1540px,calc(100vw - 24px)); height:calc(100vh - 24px); max-height:1180px; display:flex; flex-direction:column; overflow:hidden; border-radius:16px; border:1px solid rgba(125,211,252,.22); background:#07111c; box-shadow:0 28px 100px rgba(0,0,0,.62); }',
      '.rm-wb-bar { height:46px; flex:none; display:flex; align-items:center; gap:9px; padding:0 11px 0 15px; color:#e7f3fb; background:linear-gradient(100deg,#0d2336,#0c1b2c); border-bottom:1px solid rgba(125,211,252,.15); font-size:13px; }',
      '.rm-wb-mark { width:26px; height:26px; display:grid; place-items:center; flex:none; border-radius:8px; color:#052621; background:linear-gradient(135deg,#5eead4,#38bdf8); font-weight:800; font-size:16px; }',
      '.rm-wb-title { font-weight:650; letter-spacing:.02em; }',
      '.rm-wb-sub { color:#7695b0; font-size:11px; margin-left:2px; }',
      '.rm-wb-spacer { flex:1; }',
      '.rm-wb-link { color:#94dce8; font-size:11.5px; text-decoration:none; padding:5px 9px; border-radius:8px; border:1px solid rgba(148,180,214,.17); }',
      '.rm-wb-link:hover { color:#e7fbff; background:rgba(125,211,252,.1); }',
      '.rm-wb-btn { height:29px; padding:0 10px; border-radius:8px; border:1px solid rgba(148,180,214,.18); background:rgba(15,35,55,.7); color:#d5e6f5; font:inherit; font-size:11.5px; cursor:pointer; }',
      '.rm-wb-btn:hover { background:rgba(32,67,93,.75); color:#fff; }',
      '.rm-wb-frame { flex:1; width:100%; min-height:0; display:block; border:0; background:#07111c; }',
      '.rm-wb-fallback { padding:14px; color:#9bb2c7; font-size:13px; line-height:1.8; }',
      '@media (max-width:640px) { .rm-wb-overlay { padding:4px; } .rm-wb-dialog { width:calc(100vw - 8px); height:calc(100vh - 8px); border-radius:10px; } .rm-wb-sub { display:none; } }',
      '@media (max-width:640px) { .rm-overlay { padding:10px; } .rm-head { padding:15px 15px 12px; } .rm-body { padding:13px 15px 17px; } .rm-dialog { border-radius:15px; } .rm-score { margin-left:0; width:100%; } }',
    ].join('\n')

    function Icon({ size = 19 }) {
      return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true },
        h('path', { d: 'M12 3.2 4.6 6.1v5.3c0 4.3 3 7.4 7.4 9.4 4.4-2 7.4-5.1 7.4-9.4V6.1L12 3.2Z' }),
        h('path', { d: 'M8 10.3h8M8 13.6h8M8 16.9h5' }))
    }
    function createStore(initial) {
      let value = initial
      const listeners = new Set()
      return { get: () => value, set(next) { value = next; for (const fn of [...listeners]) fn() }, subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn) } }
    }
    function formatTime(ms) {
      const n = Number(ms)
      if (!Number.isFinite(n) || n <= 0) return ''
      try { return new Date(n).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) } catch { return new Date(n).toISOString() }
    }
    async function requestJson(url, options) {
      let res
      try { res = await fetch(url, { credentials: 'same-origin', ...options }) } catch (err) { throw new Error('无法连接 DSH 本地插件，请确认应用仍正常运行。') }
      let payload = null
      try { payload = await res.json() } catch {}
      if (!res.ok || !payload || payload.ok === false) throw new Error(payload?.error || payload?.message || ('HTTP ' + res.status))
      return payload
    }
    function EntryButton({ wide, store }) {
      const label = '要求记忆'
      const open = () => {
        const trigger = typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null
        store.set({ open: true, refresh: (store.get().refresh || 0) + 1, trigger })
      }
      return h('button', { type: 'button', className: 'rm-footer-action' + (wide ? '' : ' rm-footer-action-rail'), title: label + '：主代理的用户要求账本（DSH 原生插件）', 'aria-label': label, onClick: open }, h(Icon, { size: wide ? 18 : 20 }), wide ? h('span', { className: 'rm-footer-label' }, label) : null)
    }
    function WorkbenchIcon({ size = 19 }) { return h('span', { style: { display:'inline-grid', placeItems:'center', width:size, height:size, fontWeight:800, fontSize:size-2, lineHeight:1 }, 'aria-hidden':true }, '¥') }
    function WorkbenchButton({ wide, store }) {
      const label = '省钱工作台'
      const open = () => store.set({ open: true, at: Date.now() })
      return h('button', { type: 'button', className: 'rm-footer-action' + (wide ? '' : ' rm-footer-action-rail'), title: '省钱工作台：模型、工具、场景经验与上下文保险库（原生入口）', 'aria-label': label, onClick: open }, h(WorkbenchIcon, { size: wide ? 18 : 21 }), wide ? h('span', { className: 'rm-footer-label' }, label) : null)
    }
    function WorkbenchOverlay({ store }) {
      const state = React.useSyncExternalStore(store.subscribe, store.get)
      if (!state?.open) return null
      return h(WorkbenchDialog, { onClose: () => store.set({ ...store.get(), open: false }) })
    }
    function WorkbenchDialog({ onClose }) {
      const [reload, setReload] = React.useState(0)
      React.useEffect(() => {
        const key = (ev) => { if (ev.key === 'Escape') onClose() }
        window.addEventListener('keydown', key)
        return () => window.removeEventListener('keydown', key)
      }, [])
      return h('div', { className: 'rm-wb-overlay', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) onClose() } },
        h('div', { className: 'rm-wb-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': '省钱工作台 · 指挥中心' },
          h('div', { className: 'rm-wb-bar' },
            h('span', { className: 'rm-wb-mark' }, '¥'),
            h('span', { className: 'rm-wb-title' }, '省钱工作台'),
            h('span', { className: 'rm-wb-sub' }, '指挥中心 · 模型 / 工具 / 场景经验 / 上下文保险库'),
            h('span', { className: 'rm-wb-spacer' }),
            h('button', { type: 'button', className: 'rm-wb-btn', onClick: () => setReload((n) => n + 1), title: '重新载入本机控制台' }, '↻ 刷新'),
            h('a', { className: 'rm-wb-link', href: 'http://127.0.0.1:8788/', target: '_blank', rel: 'noreferrer' }, '浏览器打开 ↗'),
            h('button', { type: 'button', className: 'rm-wb-btn', onClick: onClose, 'aria-label': '关闭省钱工作台' }, '× 关闭')),
          h('iframe', { key: reload, className: 'rm-wb-frame', src: 'http://127.0.0.1:8788/?native=1', title: '省钱工作台 · 本机指挥中心', allow: 'clipboard-read; clipboard-write' })))
    }
    function Overlay({ store }) {
      const state = React.useSyncExternalStore(store.subscribe, store.get)
      if (!state?.open) return null
      return h(Panel, { store, refresh: state.refresh })
    }
    function Panel({ store, refresh, embedded = false }) {
      const [data, setData] = React.useState(null)
      const [loading, setLoading] = React.useState(true)
      const [error, setError] = React.useState('')
      const [query, setQuery] = React.useState('')
      const [mode, setMode] = React.useState('hybrid')
      const [role, setRole] = React.useState('user')
      const [searching, setSearching] = React.useState(false)
      const [syncing, setSyncing] = React.useState(false)
      const [result, setResult] = React.useState(null)
      const [notice, setNotice] = React.useState('')
      const close = () => { if (!embedded) store.set({ ...store.get(), open: false }) }
      const load = async () => {
        setLoading(true); setError('')
        try { setData(await requestJson(OVERVIEW_PATH)) } catch (err) { setError(err.message) } finally { setLoading(false) }
      }
      React.useEffect(() => { void load() }, [refresh])
      React.useEffect(() => {
        const key = (ev) => { if (ev.key === 'Escape') close() }
        window.addEventListener('keydown', key)
        return () => window.removeEventListener('keydown', key)
      }, [])
      const doSearch = async (ev) => {
        if (ev) ev.preventDefault()
        const q = query.trim()
        if (!q) { setNotice('先输入你想核对的原始要求或关键词。'); return }
        setSearching(true); setError(''); setNotice('')
        try {
          const payload = await requestJson(SEARCH_PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ query: q, mode, role }) })
          setResult(payload.result)
        } catch (err) { setError(err.message) } finally { setSearching(false) }
      }
      const doSync = async () => {
        setSyncing(true); setNotice(''); setError('')
        try {
          const payload = await requestJson(SYNC_PATH, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
          const r = payload.result || {}
          setNotice('索引已同步：新增你的原话 ' + (r.new_user_docs || 0) + ' 条、答复 ' + (r.new_assistant_docs || 0) + ' 条；当前共 ' + (r.docs || 0) + ' 条消息 / ' + (r.chunks || 0) + ' 个向量片段。')
          await load()
        } catch (err) { setError(err.message) } finally { setSyncing(false) }
      }
      const engine = data?.engine || {}
      const lastInjection = data?.injections && data.injections.length ? data.injections[data.injections.length - 1] : null
      const renderText = (r, searched) => h('article', { className: 'rm-card ' + r.role, key: (r.doc_id || r.id || r.sessionId) + ':' + r.seq },
        h('div', { className: 'rm-card-head' },
          h('span', { className: 'rm-role ' + r.role }, r.role === 'assistant' ? '助手当时最终答复' : '你亲口说的原始要求'),
          h('span', null, formatTime(r.time)),
          h('span', null, '原始事件 #' + r.seq),
          searched ? h('span', { className: 'rm-score' }, (r.semantic == null ? '' : '语义 ' + Number(r.semantic).toFixed(3) + ' · ') + (r.keyword == null ? '' : '关键词 ' + Number(r.keyword).toFixed(2))) : null),
        h('pre', { className: 'rm-text' }, r.full_text || r.text))
      let cards
      if (result !== null) {
        cards = result.results.length ? result.results.map((r) => renderText(r, true)) : h('div', { className: 'rm-empty' }, '这次没有找到相关原文。可换更具体的主题词，或切到“语义 + 关键词 / 原话 + 最终答复”。')
      } else if (data?.requirements?.length) {
        cards = data.requirements.map((r) => renderText(r, false))
      } else {
        cards = h('div', { className: 'rm-empty' }, '还没有捕获到原话。你发送一条真实消息后，插件会在本机自动记录；主代理用 requirement_search / requirement_list 读取。')
      }
      return h('div', { className: 'rm-overlay', onMouseDown: (ev) => { if (ev.target === ev.currentTarget) close() } },
        h('div', { className: 'rm-dialog', role: 'dialog', 'aria-modal': 'true', 'aria-label': '要求记忆：主代理的原始要求账本' },
          h('div', { className: 'rm-head' },
            h('div', { className: 'rm-logo' }, h(Icon, { size: 23 })),
            h('div', { className: 'rm-head-copy' },
              h('h2', { className: 'rm-title' }, '要求记忆'),
              h('p', { className: 'rm-sub' }, 'DSH 原生插件 · 给主代理用的原始要求账本 · 本机运行、不调用云端模型')),
            h('button', { type: 'button', className: 'rm-close', onClick: close, 'aria-label': '关闭' }, '×')),
          h('div', { className: 'rm-body' },
            h('div', { className: 'rm-banner' }, h('span', null, '◈'), h('div', null, h('b', null, '你不需要把要求复制粘贴给主模型。'), ' 插件自动逐字捕获你亲自发的每条消息；检测到 DSH 压缩事件后，会在下一模型步骤把本会话全部原始要求重新附给主代理，并明确最新要求优先。未压缩的普通轮次不重复贴，省 token。')),
            error ? h('div', { className: 'rm-error' }, error) : null,
            notice ? h('div', { className: 'rm-banner' }, h('span', null, '✓'), h('div', null, notice)) : null,
            loading && !data ? h('div', { className: 'rm-loading' }, h('span', { className: 'rm-spin' }), '正在读取本机要求账本…') :
              h(React.Fragment, null,
                h('div', { className: 'rm-stats' },
                  h('div', { className: 'rm-stat' }, h('b', { className: 'rm-good' }, data?.captured || 0, ' 条'), h('small', null, '已捕获你的真实原话')),
                  h('div', { className: 'rm-stat' }, h('b', null, data?.sessions?.length || 0, ' 个会话'), h('small', null, '自动按会话隔离保存')),
                  h('div', { className: 'rm-stat' }, h('b', { className: engine.ready ? 'rm-good' : 'rm-warn' }, engine.ready ? '就绪' : '待同步'), h('small', null, '本地 BGE + BM25 · ' + (engine.chunks || 0) + ' 片段')),
                  h('div', { className: 'rm-stat' }, h('b', { className: lastInjection ? 'rm-good' : 'rm-warn' }, lastInjection ? '已自动恢复 ' + lastInjection.count + ' 条' : '待命'), h('small', null, lastInjection ? (lastInjection.trigger === 'compaction' ? '压缩后回灌 · ' : '首次接管核对 · ') + formatTime(lastInjection.at) : '检测到压缩后自动回灌原始要求'))),
                h('form', { className: 'rm-form', onSubmit: doSearch },
                  h('input', { className: 'rm-input', value: query, onChange: (ev) => setQuery(ev.target.value), placeholder: '主代理同款本地检索：例如 原生插件、入口、不要通读全文…', maxLength: 1000, 'aria-label': '要找回的原始要求或关键词' }),
                  h('select', { className: 'rm-select', value: mode, onChange: (ev) => setMode(ev.target.value), 'aria-label': '检索方式' },
                    h('option', { value: 'hybrid' }, '语义 + 关键词'), h('option', { value: 'semantic' }, '纯语义'), h('option', { value: 'keyword' }, '纯关键词')),
                  h('select', { className: 'rm-select', value: role, onChange: (ev) => setRole(ev.target.value), 'aria-label': '消息范围' },
                    h('option', { value: 'user' }, '只看我的原话'), h('option', { value: 'all' }, '原话 + 最终答复'), h('option', { value: 'assistant' }, '只看助手答复')),
                  h('button', { type: 'submit', className: 'rm-btn rm-btn-primary', disabled: searching }, searching ? h('span', { className: 'rm-spin' }) : null, searching ? '本地检索中…' : '本地检索'),
                  h('button', { type: 'button', className: 'rm-btn', disabled: syncing, onClick: doSync, title: '把最新已落盘的真人原话和助手最终答复补进本地向量索引' }, syncing ? h('span', { className: 'rm-spin' }) : null, syncing ? '同步中…' : '同步原话索引')),
                result !== null ? h('div', { className: 'rm-row-actions' },
                  h('span', { className: 'rm-result-meta' }, '找到 ' + result.count + ' 条原文 · ' + (MODE_LABEL[result.mode] || result.mode) + ' · 本地推理 ' + Math.round(result.elapsed_ms) + ' ms · 0 次云端模型调用'),
                  h('button', { type: 'button', className: 'rm-btn rm-btn-ghost', onClick: () => setResult(null) }, '← 返回全部原始要求')) :
                  h('div', { className: 'rm-row-actions' }, h('span', { className: 'rm-result-meta' }, '全部原始要求（最新在前）· 与主代理工具 requirement_list 同一账本'), lastInjection ? h('span', { className: 'rm-result-meta rm-good' }, '✓ 最近自动回灌：' + formatTime(lastInjection.at)) : null),
                h('div', { className: 'rm-list' }, cards),
                data?.warnings?.length ? h('div', { className: 'rm-foot rm-warn' }, '插件提示：' + data.warnings.join('；')) : null,
                h('div', { className: 'rm-foot' }, '分界线：控制台这个面板不经过主模型，点搜索只花本机 CPU。主代理调用 requirement_search / requirement_list 时，工具结果会进入它的上下文并正常计 token；它拿到的同样是你当时的原文，而不是再次通读旧对话。')))))
    }
    function RequirementsTab({ store }) {
      return h('div', { className: 'rm-tabsurface' }, h(Panel, { store, refresh: 0, embedded: true }))
    }
    return {
      inject: ['betterSidebar'],
      apply(ctx) {
        const style = document.createElement('style')
        style.dataset.plugin = NS
        style.textContent = CSS + '\n' + [
          // Embedded in Better Sidebar: paneContent clips overflow, so every flex item must be allowed to shrink. Only .rm-body scrolls.
          '.rm-tabsurface { flex:1 1 0%; align-self:stretch; width:100%; min-width:0; min-height:0; display:flex; flex-direction:column; overflow:hidden; }',
          '.rm-tabsurface .rm-overlay { position:static; inset:auto; flex:1 1 0%; min-width:0; min-height:0; width:100%; padding:8px; box-sizing:border-box; background:transparent; backdrop-filter:none; display:flex; flex-direction:column; align-items:stretch; justify-content:flex-start; overflow:hidden; }',
          '.rm-tabsurface .rm-dialog { flex:1 1 0%; width:100%; height:auto; max-height:100%; min-height:0; border-radius:14px; box-shadow:none; overflow:hidden; }',
          '.rm-tabsurface .rm-head { flex:none; }',
          '.rm-tabsurface .rm-close { display:none; }',
          '.rm-tabsurface .rm-body { flex:1 1 0%; min-height:0; overflow-y:auto; overflow-x:hidden; overscroll-behavior:contain; scrollbar-gutter:stable; }',
        ].join('\n')
        document.head.appendChild(style)
        ctx.effect(() => () => style.remove(), 'dsh-requirement-memory: styles')
        const tabStore = createStore({ open: true, refresh: 0, trigger: null })
        ctx.effect(() => ctx.betterSidebar.registerTab({ id: 'lean-workbench:requirements', title: () => '要求记忆', description: () => '给主代理的原始要求账本：自动捕获、压缩后回灌、本地检索原文', icon: (size) => h(Icon, { size: size || 18 }), order: 21, single: true, component: () => h(RequirementsTab, { store: tabStore }) }), 'dsh-requirement-memory: better-sidebar tab')
      },
    }
  },
})

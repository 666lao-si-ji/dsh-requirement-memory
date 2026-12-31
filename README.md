# dsh-requirement-memory v0.4.0

给主代理和用户用的 DSH 原生要求记忆插件。要求捕获、缓存与检索全部在本机运行；除首次联网下载向量模型外不调用云端模型。面向 DeepSeek Harness Desktop `0.4.0-rc.2`（Electron 44.11.5 / Node 24.22.3）与 `dsh-better-sidebar 0.37.0`；`engines.dsh` 声明为 `>=0.4.0-rc.2 <0.5.0`，Node 要求 `>=24.22.3`。当前发布验证环境为 Windows；POSIX 路径与解释器查找已做兼容处理，但尚未在 Linux/macOS 实机验收。

- **自动捕获**：只记录真实用户原话（`source.kind === 'user'`），逐字不改写。
- **压缩恢复**：首次接管或观察到压缩后，把本会话原始要求作为检查点附到下一步；普通步骤不重复注入，省 token。最新要求优先。
- **主代理工具**：`requirement_search` 本地 BGE+BM25 检索原文，`requirement_list` 返回完整权威清单。
- **原生 UI**：通过 Better Sidebar 注册“要求记忆”标签页，显示捕获条数、会话数、本地索引、自动恢复记录；可本地检索、同步索引并逐条查看原始要求，无云端成本。

## v0.4.0：DSH 0.4 适配、稳定性修复与清理 API

- 清单明确声明只支持 DSH 0.4.x 与 better-sidebar 0.37+；运行时 `overview.version` 与包版本统一为 `0.4.0`。
- **history 检索不再假阴性**：`requirement_search(scope='history')` 在引擎排序/截断前用 `--exclude-session` 排除当前会话，当前会话命中再多也不会挤空其他历史会话的结果。
- **单条要求的压缩恢复**：压缩事件触发的待恢复状态持久化到 `<ledgerDir>/recovery-state.json`；压缩后插件/进程重启仍会在下一步注入一次，注入完成后清除标记，后续步骤与再次重启不重复刷屏。
- **要求账本损坏隔离**：加载 `requirements.jsonl` 时，半写或非法行先备份为 `requirements.corrupt-<时间>-<随机>.jsonl`，再把合法行原子重写并以换行结尾；每次追加前检查文件末尾，缺少换行先补换行，新要求不会粘到损坏尾部上。
- **SQLite 只读 URI 编码**：`status`/`search` 的只读连接使用标准 URI 编码，数据库路径含 `#`、`?`、`%`、空格时可正常打开。
- **就绪状态更诚实**：`status` 新增 `deps_ready`/`missing_deps`/`model_cached`/`index_compatible`/`keyword_ready`；`ready` 仅在索引完整、依赖可定位、本地模型已缓存且向量模型/维度与当前引擎一致时为真。旧 chunks 或缺失模型不会再显示“就绪”；`hybrid/semantic` 遇到旧模型向量会明确报错，`keyword` 仍兼容旧向量。
- **跨平台**：Node 侧 `PYTHONPATH` 使用平台分隔符；非 Windows 默认 `python3`，引擎可在 Linux/macOS 的 DSH runtime 布局中查找 `python3`；错误信息显示实际 `DEPS_DIR`/`MODEL_CACHE`。
- **精确清理 API**：见下文“清理要求记忆副本”，用于 purge 永久删除后同步删除要求账本、SQLite 索引和同进程内存副本。
- 保留 v0.3.0 的跨会话紧凑召回：新会话只注入一次，压缩后再恢复，不重复灌入全部历史。
- 保留 v0.1.1 的 Better Sidebar 滚动修复（只让 `.rm-body` 作为内部滚动区域）。

## 本地检索引擎的前置条件与安装（Windows）

捕获、`requirement_list` 与侧栏账本不依赖 Python；`requirement_search`、侧栏“本地检索/同步索引”与索引状态需要本地 Python 引擎、`engine/requirements.txt` 中的依赖以及 BGE 模型。

**默认位置（代码实际行为）**：

| 内容 | 默认值 | 覆盖方式 |
|---|---|---|
| 工作区根 `workspaceRoot` | `LEAN_WORKBENCH_HOME` 环境变量，否则 `%USERPROFILE%\.dsh-lean-workbench` | 插件配置 `workspaceRoot` |
| 要求账本 | `<workspaceRoot>/data/requirement-memory/requirements.jsonl` | 配置 `ledgerDir` |
| 向量索引 | `<workspaceRoot>/data/vault/context-vault.sqlite3` | 配置 `dbPath` |
| Python 依赖目录 | `WB_VAULT_DEPS` 环境变量，否则 `<workspaceRoot>/runtime/deps` | 配置 `depsDir` |
| 模型缓存 | `WB_VAULT_MODELS` 环境变量；否则若 `<workspaceRoot>/.tools/vault-models` 存在则用它，否则 `<workspaceRoot>/runtime/models` | 配置 `modelsDir` |
| Python 解释器 | `WB_VAULT_PYTHON` 环境变量，否则 Windows 用 `python`、其他平台用 `python3` | 配置 `pythonPath` |

原生会话日志默认从 `%DSH_HOME%\sessions`（`DSH_HOME` 未设时依次看 `WB_DSH_DATA_DIR`、`~/.dsh/data`）读取，可用 `WB_VAULT_SESSIONS_DIR` 覆盖。

> **与 lean-workbench 共用本机环境时**：lean-workbench 现有依赖与模型通常在 `<workbench>\.tools\vault-deps` 与 `<workbench>\.tools\vault-models`（不是插件默认的 `<workspaceRoot>/runtime/...`）。只需设置 `WB_VAULT_DEPS`、`WB_VAULT_MODELS` 指向这两个目录；若希望账本/索引位于工作台 `workbench/data`，设置 `LEAN_WORKBENCH_HOME=<workbench>`（或显式配置 `workspaceRoot/ledgerDir/dbPath`）。不要把真实账本、索引或模型提交到公开仓库。

**全新安装（无需重新下载已有依赖时）**：

1. 找到 DSH 随附 Python（DSH 0.4.x 安装数据目录下）：`<DSH_HOME>\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe`。建议把 `WB_VAULT_PYTHON` 设为该路径；若外部 `python` 缺少 `zstandard/numpy`，引擎会尝试自动切换到该随附 Python。
2. 把依赖安装到上表的依赖目录（示例用 `<workspaceRoot>\runtime\deps`；若已有 `.tools\vault-deps` 可直接用 `WB_VAULT_DEPS` 指向它，不需要安装）：

   ```powershell
   $py = "<DSH_HOME>\dsh-runtimes\dsh-primary-runtime\dependencies\python\python.exe"
   & $py -m pip install --disable-pip-version-check --target "<workspaceRoot>\runtime\deps" -r engine\requirements.txt
   ```

   依赖版本见 `engine/requirements.txt`（fastembed/onnxruntime/zstandard/numpy）。本插件不安装任何网络包；此步骤需要能访问你的 pip 源或离线 wheel。
3. 准备模型 `BAAI/bge-small-zh-v1.5`（ONNX 缓存需含大于 1MB 的 `.onnx` 文件）：
   - 复用已有模型：设置 `WB_VAULT_MODELS=<已有缓存目录>`（例如 lean-workbench 的 `.tools\vault-models`）。
   - 或联网预热一次（仅在此时访问 Hugging Face；之后搜索强制离线）：

     ```powershell
     $env:WB_VAULT_PYTHON = $py
     $env:WB_VAULT_DEPS = "<workspaceRoot>\runtime\deps"
     $env:WB_VAULT_MODELS = "<workspaceRoot>\runtime\models"
     $env:PYTHONPATH = $env:WB_VAULT_DEPS
     & $py engine\context_vault.py warmup
     ```

4. 在插件配置或 DSH 启动环境中设置所需的 `WB_VAULT_PYTHON / WB_VAULT_DEPS / WB_VAULT_MODELS`（及可选的 `LEAN_WORKBENCH_HOME`），重载插件。验证：

   ```powershell
   & $py engine\context_vault.py status --json
   ```

   期望 `deps_ready:true`、`model_cached:true`、`ready:true`（已有该模型/当前版本索引时）；若显示 `missing_deps` 或 `semantic_ready:false`，先修依赖/模型。缺依赖或模型时捕获与 `requirement_list` 仍可用，`requirement_search` 会明确返回本地引擎错误而不会假装检索成功。

## 清理要求记忆副本（供 purge / 主进程集成）

**永久删除对话不会自动删除本插件的副本**，除非调用下面的清理 API：

- 要求账本：`<ledgerDir>/requirements.jsonl`（插件捕获/回填的原文，只追加保存）
- 向量索引：`context-vault.sqlite3` 的 `sessions`/`docs`/`chunks`（原文与片段）

### Node API（推荐，完整清理）

从本包主入口 `index.js` 导出：

```js
import { forgetSessions } from 'dsh-requirement-memory'

const report = await forgetSessions(sessionIds, {
  config: { workspaceRoot, ledgerDir, dbPath, /* 与 apply() 相同的可选配置 */ },
})
```

- `sessionIds`：`string[]`（也兼容单个 string；非空、无首尾空白；重复自动去重）。空数组是安全的无操作。
- `config`：可选，形状与插件 `apply(ctx, config)` 相同；不传时使用上表默认位置/环境变量。**必须与实际插件配置一致**，否则清不到真实位置。
- 语义：对每个命中的 `sessionId`，删除要求账本中该会话的全部记录（**其他会话的记录逐行保留**）；损坏行先隔离备份；删除恢复状态中的对应标记；删除 SQLite 中该会话的 `chunks/docs/sessions` 行（其他会话不动），随后 `wal_checkpoint(TRUNCATE)` + `VACUUM` + `integrity_check`；同 Node 进程内已加载的本插件实例同步从内存 ledger/state/injections 移除，因此 `requirement_list`、`requirement_search` 与侧栏 overview 不再返回该会话。
- 返回 `{ ok: true, sessions, ledger: { existed, removed, kept, corrupt, backup, rewritten }, recovery: { existed, removed, rewritten }, vault: { database_exists, sessions_removed, docs_removed, chunks_removed, vacuumed, integrity, checkpoint_busy }, warnings }`。任一步失败抛出带 `code: 'forget-failed'` 与 `error.report` 的 Error，不会静默成功；清理是幂等的，可重试。
- **集成到 purge 的方式（由 purge 主进程/宿主插件调用，本插件不改 purge）**：在永久删除流程确认原生日志/缓存已从 `<DSH_HOME>/sessions` 移除之后（永久删除完成或回收站到期/手动彻底删除完成时），解析本插件包并调用上面的 `forgetSessions(deletedIds, { config })`；不要在“移入回收站（仍可恢复）”阶段调用。**顺序必须是先删原生会话日志，再调用清理**，因为 `requirement_search` 每次会先对现存原生日志增量索引，若日志仍在会被重新写回；清理失败应向上抛出/让 purge 标记待重试，不要显示全部完成。
- 兼容旧版入口：`index.js` 的 `forgetSessions` 使用 Node 24 内置 `node:sqlite`，无需 Python 依赖即可清理账本与 SQLite。

### 引擎 CLI（仅 SQLite 索引）

```powershell
& $py engine\context_vault.py forget --session <session-id> [--session <id2> ...] --json
# 别名：forget-sessions
```

只删除 SQLite 索引中指定会话的 `chunks/docs/sessions` 行并 checkpoint/VACUUM/integrity_check，不读写 `requirements.jsonl`、不清理运行中插件内存；适合索引维护/独立验证。完整清理请用 Node API。

## 自动恢复状态

- `<ledgerDir>/recovery-state.json`：只记录“已观察到压缩、尚未在下一步注入”的会话。压缩事件时原子写入，注入成功时清除；重启后读取恢复。文件损坏会在 overview warnings 中提示，不会阻塞捕获。
- 注入失败/写状态失败会记录 warning；宁可重启后多注入一次，也不丢失待恢复原话。

## 验证

在插件目录用 DSH 自带 Node.js 24+ 执行：

```powershell
node --test test/*.test.mjs
```

当前自动化测试 **13 项**（需要能定位 DSH 随附 Python 与已有 `.tools/vault-deps` 时引擎相关用例才会执行，否则自动 skip 并在输出中标注原因）：

- 清单/版本/打包文件一致性（1）
- 原文提醒格式/原文捕获/压缩回灌/首次接管/多要求重启（3）
- Better Sidebar 原生客户端注册与布局（1）
- 单条要求 + 压缩 + 真实 `apply()` 重启恢复且只注入一次、再次重启不重复（1）
- 要求账本尾部半写/损坏行隔离备份、边界换行修复、追加不粘连（1）
- `forgetSessions`：账本/恢复状态/SQLite（WAL 模式）/同进程 `requirement_list`/`requirement_search`/overview 精确清理并保留其他会话，并验证删除文本不残留在数据库/WAL 文件（1）
- `forgetSessions` 清理失败显式抛出 `forget-failed` 错误并携带 report（1）
- 引擎 keyword 检索 `--exclude-session` 在多当前会话条件下的排序前排除（1）
- 引擎 SQLite URI 特殊字符编码与 `ready` 对旧 chunks/缺失模型/旧模型向量的判断、semantic 明确报错（1）
- 引擎 `forget` CLI 精确删行、VACUUM/integrity 与清理后检索（1）
- `requirement_search(scope='history')` 经真实引擎路径的多会话回归（1）
- 引擎测试需要 Python 的 `zstandard`/`numpy`（使用已有 `.tools/vault-deps`，不联网安装）；模型就绪断言复用已有 `.tools/vault-models`，不存在时跳过该子断言。

实际结果以 `node --test test/*.test.mjs` 输出为准。运行数据（如本机原始要求账本、索引）只在工作区 `workbench/data`（或你配置的 `workspaceRoot`），不包含在公开包中；不要把私人原话发布到仓库或市场。

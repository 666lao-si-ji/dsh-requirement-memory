# dsh-requirement-memory · 要求记忆

给主代理用的 DSH 原生插件：逐字保留用户明确要求，压缩后恢复原始要求，并可只在本机按会话检索。

## 功能

- Host：只捕获 `user/message` 中 `source.kind=user` 的真人文本；不把系统提醒、压缩摘要、工具输出当用户要求。
- 只在真实 DSH 压缩事件后，将本会话全部原始要求按事件序号和时间逐字追加到下一模型步骤。全新会话的只有一条首句本来就在上下文里，不再重复注入；进程重启后接管已有多条要求的会话仍保留一次核对检查点。
- 注册一等工具 `requirement_list` 与 `requirement_search`。`requirement_search` 默认回忆**其他已保存会话**的原文并排除当前会话，避免把本次提示当命中；`scope:'session'` 只查本会话，`scope:'all'` 两者皆查。返回紧凑的原文+原始事件号，不再带冗余分数与长提示；一次主题查询优先于 shell、源码检查或多轮试探。
- Client：通过 `ctx.betterSidebar.registerTab` 注册原生 **要求记忆** Tab（`lean-workbench:requirements`）。不再注册左栏 footer 按钮或 shell overlay。
- 本地引擎 `engine/context_vault.py`：BGE-small-zh-v1.5 ONNX + BM25 混合检索，仅本地 CPU 推理；只读取 DSH 原生日志，结果给的是原文。检索省去重读旧对话，但工具返回进入主模型上下文仍正常计 token。

## 安装与依赖

独立插件包名 `dsh-requirement-memory@0.3.0`，依赖已启用的 `dsh-better-sidebar` 提供 `betterSidebar.registerTab`。推荐让助手按 [dsh-lean-workbench 安装说明](https://raw.githubusercontent.com/666lao-si-ji/dsh-lean-workbench/main/install/INSTALL.md) 一键安装；它会安装 Python 依赖并预热模型。

手动配置的目标 profile 补丁：

```yaml
- id: requirement-memory
  name: dsh-requirement-memory
  config:
    workspaceRoot: <your-home>/.dsh-lean-workbench
    ledgerDir: <your-home>/.dsh-lean-workbench/data/requirement-memory
    depsDir: <your-home>/.dsh-lean-workbench/runtime/deps
    modelsDir: <your-home>/.dsh-lean-workbench/runtime/models
    dbPath: <your-home>/.dsh-lean-workbench/data/vault/context-vault.sqlite3
    pythonPath: <python-3.12-executable>
```

`enginePath` 默认指向包内 `engine/context_vault.py`。环境变量 `WB_VAULT_PYTHON`、`WB_VAULT_DEPS`、`WB_VAULT_MODELS`、`WB_VAULT_DB`、`DSH_HOME` 可覆盖运行时位置。

模型首次下载（仅一次，需网络）：`PYTHONPATH=<deps> <python> engine/context_vault.py warmup`；之后搜索引擎以离线标志运行。固定版本见 `engine/requirements.txt`。

## 私人数据警告

`requirements.jsonl`、SQLite 索引、原生日志、凭据、备份均是私人材料，默认位于用户主目录且不随本包发布。它们不属于公开问题报告附件；请放私有备份仓库。公开仓库只含代码、通用测试、文档与空白默认值。

## 验证范围

已验证：真实 DSH 窗口的 better-sidebar 原生 Tab；host 自动捕获、真实压缩后回灌、新会话不重复注入、默认跨会话回忆并排除自回声；Node 回归 4/4。公开安装器已在隔离全新目录完整实跑通过（含宿主安装、固定版本本地依赖、模型下载与离线预热、自动启动），但未在第二台物理机验证，不能把该流程说成第二台机器实测。另用 DSH 自带 CLI 在隔离 `DSH_HOME` 执行 `dsh plugin --profile desktop add github:666lao-si-ji/dsh-requirement-memory`，实际从 GitHub 安装 `0.2.0` 成功；仅用 CLI 添加插件还需另行启用并配置 better-sidebar 宿主与本地引擎。

MIT，见 [LICENSE](LICENSE)。
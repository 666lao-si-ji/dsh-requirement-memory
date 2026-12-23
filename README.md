# dsh-requirement-memory v0.1.1

给主代理和用户用的 DSH 原生要求记忆插件。全部在本机运行；不调用云端模型。

- **自动捕获**：只记录真实用户原话（`source.kind === 'user'`），逐字不改写。
- **压缩恢复**：首次接管或观察到压缩后，把本会话原始要求作为检查点附到下一步；普通步骤不重复注入，省 token。最新要求优先。
- **主代理工具**：`requirement_search` 本地 BGE+BM25 检索原文，`requirement_list` 返回完整权威清单。
- **原生 UI**：通过 Better Sidebar 注册“要求记忆”标签页，显示捕获条数、会话数、本地索引、自动恢复记录；可本地检索、同步索引并逐条查看原始要求，无云端成本。

## v0.1.1：修复侧栏不能向下滚动

原因：嵌入 Better Sidebar 后，插件仍使用固定 `minHeight:540px`，并把 dialog/body 的 overflow 覆盖为 visible。Better Sidebar 面板本身是受限高度、裁剪溢出的纵向 flex 容器，内容超过可视高度后下段被裁掉且没有内部滚动容器。

修复：去掉固定最小高度；rm-tabsurface → rm-overlay → rm-dialog 每层都可收缩/伸展并限制溢出；只让 rm-body 作为内部滚动区域（overflow-y:auto、min-height:0、overscroll-behavior:contain）。独立浮层模式保留原行为。真实验收：插件重载后在要求记忆侧栏用无障碍 ScrollItem.ScrollIntoView 滚动页脚，右侧能看到末尾分界线说明/较早原话，滚动条位于下方；数据与搜索逻辑未改。

## 验证

```powershell
node --test test/requirement-memory.test.mjs
```

当前4项通过，其中 UI 回归断言嵌入组件没有内联固定高度，根容器可收缩并隐藏溢出，rm-body 自身设置 overflow-y:auto。

运行数据（如本机原始要求账本、索引）只在工作区 workbench/data，不包含在公开包中；不要把私人原话发布到仓库或市场。

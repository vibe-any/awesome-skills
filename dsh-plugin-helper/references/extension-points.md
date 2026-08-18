# dsh 扩展点速查

本表自足，无需仓库 checkout 即可使用。内容提取自上游 `docs/architecture.md` 与 `docs/cookbook/extension-cookbook.md`；需要原文时按 SKILL.md「上游文档怎么查」解析 `<DOCS>`（本地 checkout 的 `docs/`，否则 `https://raw.githubusercontent.com/deepseek-ai/deepseek-harness/master/docs`）。与代码不一致时以 `packages/*/*/src` 为准。

> **这里是 host 平面。** 浏览器 UI 的可扩展**位置**（侧边栏/输入框/面板/设置……哪些空着、哪些已被占）另见 `ui-surfaces.md`。

## 无代码扩展形态（先查这张表，再决定要不要写插件）

用户说「给 dsh 加个能力」时，很多需求根本不需要插件包。命中就直接走配置。

| 形态 | 装什么 | 放哪里 |
|---|---|---|
| **Skill** | `SKILL.md`（或扁平 Markdown 技能文件） | 按 rank 顺序扫描：`<projectRoot>/.dsh/skills`(100) → `<projectRoot>/.agents/skills`(200) → `$DSH_HOME/skills` → `$DSH_AGENTS_HOME`（默认 `~/.agents`）。provider 是 `dsh-skill-filesystem`，默认 `watch: true` 热生效 |
| **MCP server** | 一个 cordis.yml 行（每 server 一个插件条目） | 发现的工具自动 `ctx.tools.register()`，无需写代码。包：`dsh-mcp-client` |
| **Hooks 桥** | 复用 Claude Code / Codex 的现成 hook 配置 | 包：`dsh-hooks-claude-code` / `dsh-hooks-codex`，桥到 `agent/session-start`、`agent/pre-step`、`tools/pre-execute` 等扩展点 |
| **Agent preset** | preset `cordis.yml`（per-session agent 组合） | 包：`dsh-agent-presets`。**preset 里发布的服务必须坐在 `isolate` realm 后面**，否则 invariant 报错 |
| **Subagent provider** | 选一个现成 provider 配上 | 已有 `subagent-acp` / `-claude-code` / `-codex` / `-dsh-sdk` / `-fork-in-process` / `-spawn-in-process` 等，配 `ctx.subagents` 即可 |
| **Settings / 模型 / 权限** | 改 settings 文档或 profile patch 的 `config` | `dsh-settings` 的用户设置文件；部署开关一律是 Config 字段 |
| **动态插件（临时）** | `cordis_define` → `cordis_run` 传源码字符串 | 仅内存，重启消失；秒级验证用。需 `dsh-tool-cordis` |

判断口径：**只在需要新的代码行为时才写插件**。纯知识/流程 → Skill；已有外部工具 → MCP；只是换后端或换组合 → 配置/preset。

## 事件三域（先决定用哪个域）

- **session events**：追加到会话日志、可重放的持久事实：`turn/*`、`step/*`、`user/message`、`assistant/*`、`tool/*`。需要跨重启保留时用它。
- **agent events**（`agent/*`）：携带活 `Agent`，观察/拦截进行中的工作：inbox、step、status、request、validation、continuation。waterfall：`agent/pre-step`、`agent/request`；serial：`agent/turn-stopping`。
- **capability events**（`fs/*`、`tools/*`、`telemetry/*`）：给能力缝挂策略/适配器，无需 import loop。

## 核心 ctx 键

| ctx 键 | 提供包 | 用途 |
|---|---|---|
| `ctx.tools` | `@deepseek-ai/dsh-tools` | 工具注册 + 执行管线（pre-execute/guard/execute/post-execute/result） |
| `ctx.llm` | `@deepseek-ai/dsh-llm` | 消息/流词汇 + 模型 adapter 缝 |
| `ctx.sessions` | `@deepseek-ai/dsh-session` | 追加式 SessionEvent 日志与内存存储 |
| `ctx.agents` | `@deepseek-ai/dsh-agent` | Agent 接口、活注册表、`agent/*` 事件 |
| `ctx.agentLoop` | `@deepseek-ai/dsh-agent-loop` | 默认 agent 驱动（可整体替换） |
| `ctx.systemPrompt` | `@deepseek-ai/dsh-system-prompt` | prompt section 与工具 schema 装配 |
| `ctx.shell` / `ctx.terminals` / `ctx.subprocess` | shell / terminal / subprocess 组 | 执行后端缝（bash / PTY / 子进程） |
| `ctx.fs` | `@deepseek-ai/dsh-fs` | 文件系统缝 + `fs/*` 策略事件 |
| `ctx.sandbox` | sandbox 组 | 子进程隔离后端 |
| `ctx.commands` | interaction 组 | 人工命令（不经模型回合） |
| `ctx.jobs` | `@deepseek-ai/dsh-jobs` | 后台任务运行时 + `job_*` 控制工具 |
| `ctx.goals` | goal 组 | 同会话目标持久化 |
| `ctx.sessionTitle` | session 组 | 会话标题（唯一 provider） |
| `ctx.subagents` | `@deepseek-ai/dsh-subagent` | 子代理 provider 注册表 |
| `ctx.approval` | `@deepseek-ai/dsh-user-approval` | 审批/交互缝 |
| `ctx.dynamicCordisRunner` | `@deepseek-ai/dsh-cordis-host-runner` | 动态插件 vm 运行时（`cordis_define` / `cordis_run` / `cordis_stop` / `cordis_undefine` / `cordis_inspect_list` / `cordis_inspect_query`，由 `@deepseek-ai/dsh-tool-cordis` 提供） |
| `ctx.workflowEngine` | `@deepseek-ai/dsh-workflow` | workflow 引擎缝 |

## feature → mechanism（精简自 extension-cookbook.md）

| 需求 | 机制 |
|---|---|
| 钩子系统（用户+项目级） | 监听 `agent/session-start`、`agent/pre-step`、`agent/request`、`tools/pre-execute`、`tools/post-execute`、`agent/turn-stopping`；hooks 桥把 Claude Code/Codex 钩子配置映射到这些扩展点 |
| /loop 循环 | 监听 `turn/end`，`followup()` 下一轮 |
| 动态 workflow | `ctx.workflowEngine` + worker-thread 引擎 + `workflow` 工具 |
| 排队/引导消息 | `agent.followup()` / `agent.steer()` |
| 压缩（自动+手动） | `ctx.compaction` 缝 + `dsh-compaction-basic` |
| 系统提示词可配置 | `ctx.systemPrompt.section()` + 排序 + 作用域遮蔽 |
| AGENTS.md 上下文 | section provider 读文件；子目录 on-touch 用 `agent.inject()` |
| 内置工具 | `ctx.tools.register()`（dsh-tool-* 家族是范例） |
| 工具超时/重试/指标 | 包 `tools/execute`（可替换 `exec.signal`） |
| 工具结果审计 | 观察 `tools/result`（不可变最终结果）；要改写结果才用 `tools/post-execute` |
| 权限/AskUserQuestion | `tools/pre-execute` 返回 `ask`，经 `ctx.approval` 作答；普通提问另注册模型工具 |
| 子代理委托 | `ctx.subagents` provider 注册表 + 委托工具（每 provider 一个包） |
| MCP | 每服务器一个插件：发现工具 → `ctx.tools.register()` |
| Skills | section + 工具注册；调用时 `inject()` 内容 |
| 定时任务 (cron) | 注册调度工具；定时器 → 空闲时 `followup()` / 忙时 `inject()` |
| UI | 监听 `session/event`；输入 → `followup()`。**浏览器内的 Web UI 不走这条**，走 client 平面插件，位置选型查 `ui-surfaces.md` |
| 模型适配器 | `LlmAdapter` 子类经 `registerAdapter`（dsh-llm-deepseek 是范例） |
| 插件热重载 | 所有注册都是 ctx.effect → vendored HMR 开箱即用 |

## 工具执行管线的五个扩展点（选型）

| 事件/API | 用途 | 语义 |
|---|---|---|
| `tools/pre-execute` | allow/deny/ask 策略（可扩展、可重排） | waterfall，返回类型化决策 |
| `ctx.tools.guard()` | 单调最终拒绝（后注册监听器不可撤销） | 注册 API |
| `tools/execute` | 包住实际派发（超时/重试/指标）；只有 `exec.signal` 可替换 | waterfall |
| `tools/post-execute` | 改写结果内容/返回值、阻止结果、附加上下文 | waterfall |
| `tools/result` | 只读观察规范化后的最终结果 | emit |

## 决策指南

1. 模型要一个动作 → tool-plugin 模板。
2. 要在某事件上观察/拦截 → function-plugin 模板 + 上面的事件表。
3. 要新后端/新能力 → service-plugin 模板；先写 Service Definition（接口），再写 Provider，最后写 Consumer；一个角色单独存在不构成缝。
4. 要跨会话持久 → 扩展 `SessionEventMap`，别用全局变量。
5. 要部署可调 → Config 字段，别硬编码。

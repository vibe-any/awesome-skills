# Web UI 可扩展位置速查（client 平面）

**用途**：用户说「加个入口」「做个面板」时，**先用这张表把可选位置摆给用户**，不要反过来问用户「你想注册到哪个 slot」——用户看不见 slot 名，也不该背它们。

**这是快照，会过时。** 能复核就复核：

- **手边有 deepseek-harness 源码 checkout**（只读）→ 在 checkout 根目录跑：

  ```sh
  # 全部 slot 声明（键、kind、scope、声明包）
  grep -rn "kind: '\(single\|list\|keyed\|chain\)'; scope:" packages/client --include="*.ts" | grep -v /lib/

  # 某个 slot 是否已被占（有人 register 就是已占）
  grep -rn "name: '<slot 键>'" packages/client --include="*.ts" --include="*.tsx" | grep -v /lib/
  ```

- **没有 checkout 但能上网** → 读对应源文件的 raw 内容确认关键声明（slot 声明集中在各 `packages/client/<pkg>/src/client/` 的 `index.ts` 与 `contract/slots.ts`）。
- **无 checkout 也无网** → 直接用本表，但要告知用户“位置信息来自快照，未经当前版本校对”；若注册后 UI 没出现，第一个怀疑对象就是 slot 名或占用情况变了。

运行时还有一个不依赖源码的核实手法：插件里用 `ctx.slots.entries('<slot 键>')` 看当前有几个条目（`0` = 空着）。

## 先懂四种 kind

| kind | 语义 | 第三方能不能用 |
|---|---|---|
| `list` | 附加式，多个条目按 `order` 并存 | **能**，加自己的 `id` 即可，这是留给你的坐位 |
| `single` | 独占式，注册进去 = **整块替掉**现有占居者，连它声明的子 slot 一起消失 | 已占的**别碰**；未占的可以进 |
| `keyed` | 按 key 分派（如每个工具一种渲染） | **能**，注册你自己的 key |
| `chain` | 选择器路由的替换链 | 能，但要懂它的选举规则 |

**声明即占有**：子 slot 只能由渲染它的拥有者在自己 `register` 的 `children` 表里开。**外部插件无法凭空新增一个 slot** —— 想要的位置没有坐位，就只能挑邻近的 `list`，或走 DOM 挂载（见 SKILL.md）。

`scope`：`root` = 全局；`session` = 需要当前会话，无会话时不渲染；`session-maybe` = 跨「有/无会话」都在。

## 空闲坐位（第三方直接可用）

### 框架级

| slot | kind/scope | 位置与用途 |
|---|---|---|
| `shell.overlay` | list/root | 三栏之上的**全局浮层**，在所有列的滚动容器之外。整屏面板、角标、toast 都放这里。层本身**点击穿透**，你的条目要自己 `pointer-events: auto` |

### 侧边栏

| slot | kind/scope | 位置与用途 |
|---|---|---|
| `sidebar.footer.action` | list/root | 侧边栏**最底部**、Settings 之上。收到 `wide`（false = 56px 折叠 rail），窄态要只画图标 |

> 侧边栏**没有「会话列表上方」的坐位**：`sidebar.workspaces` 与 `sidebar.settings` 都是 single 且已被占。要放在那里只能 DOM 挂载。

### 对话与输入框

| slot | kind/scope | 位置与用途 |
|---|---|---|
| `conversation.session.header.actions` | list/session | 会话顶栏的动作区（`dsh-client-ui-jobs` 在此） |
| `conversation.session.header.utilities` | list/session | 会话顶栏的次要工具区（**目前无人入坐**） |
| `conversation.view` | list/session | 会话主体的**视图**：`chat`（ui-conversation）与 `trajectory`（ui-trajectory）就是两个条目。要加一种全新的会话浏览方式就在这里 |
| `conversation.input.dock` | list/session | 输入框卡片**上方的整行**。内容会换行或带成段文字时选它（queue / todo / goal 都在此） |
| `conversation.composer.dock` | list/session | 输入框卡片**下方**的窄带，适合环境读数（统计行在此） |
| `conversation.input.left` | list/session | 卡片内工具行**左端**，紧随常驻控件（access mode / plan / 附件）之后。小而常驻的控件放这里 |
| `conversation.input.right` | list/session | 同一行**右端**，发送按钮之前 |
| `tool.call.toolview` | keyed/session | 按工具名注册**该工具的结果卡片**渲染（`dsh-client-ui-skill` 注册了 `skill`） |
| `conversation.chat.commandview` | keyed/session | 按命令名注册命令行渲染 |

`input.*` / `composer.dock` 的条目会收到 owner share `{ session, input }`（`input.draft` 是当前草稿）与框架标准 props `inputActions`、`useInput`。**`inputActions` 只有 `setDraft(text)`，没有光标 API**（详见 SKILL.md）。

### 设置面板

| slot | kind/scope | 位置与用途 |
|---|---|---|
| `settings.section` | list/root | 设置里**一整个自定义分区**。仓库自己就用了四次（models / plugins / agent-preset / general），`dshmarket` 的插件市场也是一个 section。功能带较多配置项时，这是比自建面板更省事的落点 |
| `settings.general.item` | list/root | 「通用」里加一行偏好项 |
| `settings.onboarding` | list/root | 首次引导步骤 |
| `settings.action` | list/root | 设置头部的动作按钮 |
| `settings.plugins.tab` | list/root | 插件页里加一个 tab |

## 已被占用的 single（不要注册进去）

| slot | 现占居者 | 想改这块该怎么办 |
|---|---|---|
| `root` | ui-layout 的 AppFrame | 用 `shell.overlay` |
| `sidebar` | ui-sidebar | 用 `sidebar.footer.action` 或 DOM 挂载 |
| `sidebar.workspaces` | ui-workspace（会话浏览区） | 同上 |
| `sidebar.settings` | ui-settings-general | 用 `settings.*` 那几个 list |
| `sidebar.workspaces.directoryFlow` | 目录选择器插件 | —— |
| `conversation` | ui-conversation | 用 `conversation.*` 的 list 坐位 |
| `details` | ui-conversation 的详情面板 | 用 `conversation.details.tool` 或 `shell.overlay` |
| `conversation.session` / `.header` | ui-conversation | 用 `.header.actions` / `.header.utilities` |
| `conversation.composer.bar` | ui-conversation 的 InputBar | 用 `input.left` / `input.right` / `input.dock` |
| `conversation.input.plan` | ui-plan | —— |
| `conversation.input.model` | ui-model-selection | —— |
| `conversation.details.tool` | ui-conversation | 单个工具的渲染用 `tool.call.toolview` |
| `conversation.hero.workspace` / `.agentPreset` | ui-workspace / ui-agent-preset | —— |
| `settings.trigger` / `.header` / `.close` | ui-settings-general | —— |

> 未被占用的 `single` 也可以进（进去就是你独占渲染），但先确认真的没人占：`grep "name: '<键>'"`。

## 常见需求 → 推荐落点

| 用户这么说 | 推荐位置 | 备注 |
|---|---|---|
| 「侧边栏加个入口，点开一个页面」 | 入口 `sidebar.footer.action`（底部）或 DOM 挂载（指定位置）；页面 `shell.overlay` + `position: fixed` | 页面左边界用 `ResizeObserver` 量侧边栏宽度 |
| 「输入框旁边加个按钮」 | `conversation.input.left`（靠常驻控件）或 `.right`（靠发送键） | 高于一行的内容改用 `input.dock` |
| 「输入框上方显示一条状态」 | `conversation.input.dock`（整行）或 `conversation.composer.dock`（窄带读数） | |
| 「会话顶部加个按钮」 | `conversation.session.header.actions` | |
| 「给某个工具做自定义结果卡片」 | `tool.call.toolview`，key = 工具名 | 必须是 `args`/结果的纯函数，可重放 |
| 「加一整块设置」 | `settings.section` | 比自建面板省事，天然跟随设置页交互 |
| 「换一种看会话的方式」 | `conversation.view` | |
| 「做个全局悬浮的东西」 | `shell.overlay` | 记得 `pointer-events: auto` |

## 样式

用宿主设计令牌跟随主题与皮肤，并带兜底值：`var(--dsw-alias-text-primary, #1a202c)`、`--dsw-alias-bg-default`、`--dsw-alias-bg-hover`、`--dsw-alias-bg-selected`、`--dsw-alias-border-default`、`--dsw-alias-text-secondary`、`--dsw-alias-text-danger`、`--dsw-alias-bg-elevated`。类名自己加前缀防撞。

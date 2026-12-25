# Codex Workbench — dsh-codex-ux 设计说明

- 日期：2026-12-25
- 项目：`dsh-codex-ux`（独立仓库）
- 基线：DSH `0.1.6-alpha.2`、`dsh-codex-ux@0.1.0`
- 状态：设计稿待确认。方向与顺序 **A → B → C** 已经确认；本文件确认后才开始实现。

## 1. 意图

用户希望把 Codex 桌面端的体验带进 DSH 的 Codex 会话视图。目标不是换一套配色，而是让 DSH 在关键动作上呈现 Codex 的节奏：任务优先的导航、完成后收起过程、工作物件不离开当前语境、输入框像一块完整的控制面板。

我实际看了用户正在使用的 Codex 桌面窗口。值得迁移的不是紫色气泡本身，而是四个决定：

1. 左栏先给项目与任务，正在运行的任务只留一个小 spinner。
2. 一轮结束后默认只留最终回答，过程藏在 `Worked for …` 展开行里。
3. 文件改动回执贴在轮次上，文件、diff、图片在右侧画布打开，不跳走。
4. composer 的底栏就是控制台：权限、模型、语音、发送/停止都在同一个大圆角容器里。

用户已经确认按 **A → B → C** 推进，并要求把产品界面做成中英文两版，语言跟随 DSH 的语言设置自动切换。

## 2. 目标、非目标与反目标

### 目标

- **A（现在）**：在不修改 DSH 核心、不替换共享座位的前提下，把会话层做成“完成态安静、过程可展开、回执可用、中英文完整、跟随 DSH 语言实时切换”的 Codex 质感。
- **B（A 之后，单独确认）**：增加可切换的 Codex Workbench 模式：任务优先侧栏、单线程标题栏、右侧画布、命令面板和键盘路径，同时保留 DSH 原有的设置、插件、搜索、轨迹等能力。
- **C（以后）**：把审批、计划、代码评审、Undo/checkpoint 等协作流程 Codex 化；只有 Host 能真实支持的按钮才出现。

### 非目标

- 不把整个 DSH 改名为 Codex，也不默认隐藏或删除对话、轨迹、设置、插件入口。
- 不改变模型行为、会话事件、Session 格式或 DSH Host；本仓库仍是一个独立插件 bundle。
- 不新增插件的语言开关、语言设置项或语言持久化；语言只由 DSH 的 locale 服务决定。
- 不改 Host 的审批权限模型、模型选择数据或消息提交管线。

### 反目标

- 为了“像”而替换 `conversation.session.header`、`conversation.composer.bar` 或 `sidebar` 这样的共享 single 座位，导致其它插件入口消失。
- 展示不存在的数据：没有结构化 diff 时显示假的 `+/−` 行数，没有 checkpoint 时放一个不可用的 Undo 按钮。
- 让新界面文案绕过 locale 字典，或为了英文长度牺牲可读性与焦点样式。
- 这轮把“视觉方案的终态”当成 A 的验收图；A 只承担下表列出的边界。

## 3. 方案取舍

| 方案 | 做法 | 取舍 | 结论 |
| --- | --- | --- | --- |
| 只借视觉语言 | 调字体、墨蓝底、紫色用户气泡、留白和圆角 | 最快，但信息结构与交互节奏仍是原来的 DSH；用户仍要面对一整排视图 tab 和原始过程流 | 否决：解决不了“体验”而不是“皮肤” |
| 一次做到三栏工作台 | 同时替换侧栏、header、右栏、composer | 最接近 Codex 桌面端，但共享 single 座位多；必须同时重做设置、插件、其它 header 动作等入口，风险大且难以分批验证 | 否决：不作为第一步 |
| **A → B → C** | 先在插件自己的会话层里做出节奏，再以独立的 Codex 模式搭三栏工作台，最后补协作纵深 | 每阶段都能单独使用、评审和停止；A 风险低，B 可单独设计后再确认 | **采用** |

视觉方案的终态画面是 B 的方向示意。A 的实现边界比画面窄，以下是核查过 DSH 公开扩展点之后的取舍。

## 4. 约束与事实依据

以下依据均来自 DSH `0.1.6-alpha.2` 的源码/发布类型与 `dsh-codex-ux` 现有实现。

- 会话视图通过 `conversation.view` 列表槽注册，id 为 `codex`；只读 `ChatSnapshot` 快照，通过 `useChat` / `useSession` 订阅。现有投影和活动分组都在 `src/client/model.ts`。
- `conversation.session.header` 是 **single** 座位，且 `ui-conversation` 同时拥有标题、lineage、actions、utilities、corner 等子座位。替换 header 会让其它插件贡献的 header 动作/工具消失；插件不能重新声明已被拥有的子座位。
- `conversation.composer.bar` 是 **single** 座位，`conversation.composer` 是带选择器的 **chain** 座位（用于会话级接管，例如审批），不是通用换肤挂点。composer 的输入编辑器和提交逻辑属于 `ui-conversation`。
- `conversation.input.left` / `right` / `plan` / `permission` / `model` 是既有增补座位，能加控件，但不能无侵入地重排整个 composer 皮肤。
- `sidebar` 是 single 座位（B 的约束）；`sidebarRight` 已有 `openResource` / `openTab`、tab registry 与已有 tab 类型，可供 B 复用。
- `ChatSnapshot` 能给出：用户/steering 消息、assistant 文本与流式状态、工具调用/结果与参数原文、图片引用、turn 起止时间与运行状态。turn 的 `location.data` 由 `ui-deliverables` 提供 **`deliverables`** 业务值：成功的第一方变更调用所记录的 `produced` 路径（`write`、`edit`、会变更的 `str_replace_editor`；不包含只读的 `view`，不含 `apply_patch`）、`presented` 交付物与 `changes` 公告序号。独立插件只读取这个已发布的值，不重新解析工具参数、不把只读动作算作编辑。
- `deliverables` 的类型合并随 `ui-deliverables` 的内部声明发布，但 `0.1.6-alpha.2` 公开的 `./client` 声明没有重导出它；插件读取 `location.data.get('deliverables')` 时用本地窄结构类型（只声明用到的 `produced: { seq, path }[]`），不 deep import 内部路径、不加运行时依赖。它未装载时回执自动缺席。`ui-deliverables` 还提供原生变更汇总卡与 review tab（数据来自 Host 路由，不在 `ChatSnapshot` 中）；A 不复刻它的 diff/review 逻辑，也不显示 `+/−` 行数或 Undo（见 A3 / Phase C）。
- 语言：`dsh-client-locale` 内置 `zh` / `en`；用户选择在 Settings → General 中生效并即时刷新槽渲染文案；loopback 页面由 Host 的 `settings.yaml` 持久化，无显式偏好时按浏览器语言匹配并回退到 English。插件只注册字典并从 `t` 取文案。

## 5. A —— 会话层做完整（现在这一轮）

**结果**：用户升级/重新安装 `dsh-codex-ux` 后，打开 Codex 视图就能感到“完成时安静、运行时清楚、展开有内容”，且中英文都完整、自动跟随 DSH 语言。A 不修改 DSH 仓库，不替换共享座位。

### A1. 完成态默认收起

- 已完成（`turn.running === false` 且已结束）且有 `turn.index !== null` 的 turn 默认折叠：页面只保留该轮的用户消息、最终 assistant 正文、必要的轮次提示（错误、token 上限、重试除外规则沿用现有 `collapseTurnItems`）以及 A3 的工作回执。
- 折叠状态保留“最后一个正文块 + 所有用户消息 + 非 retry 的 notice + 该轮工作回执”。如果这一轮没有任何正文，仍显示 notice、回执（若有）和 `Worked` 行，不显示空白。
- 正在运行的 turn 默认展开：用户能看到当前流式正文和正在进行的 activity 分组，最新活动在可视区跟随底部。
- 每个 turn 的展开/收起用**稳定身份**记录，不用数组下标；加载更早历史导致插入新节点时，不能把另一轮的开合状态带错。有 turn 编号的轮次直接用 `turn.index`；没有编号的 session-level 输出不参与 A 的默认折叠（见下）。
- 用户点击 `Worked for …` 行可以切换开合，按钮带 `aria-expanded` 和本地化可访问名称。轮次从 running 变为 done 时回到默认收起；用户之后再次展开，仅在本视图实例内保持，不写入 localStorage。
- **`turn.index === null` 的轮次保持现状、始终展开**：它们没有 `Worked` 行可作开关，A 不新增第二种开关，避免隐藏后无法恢复。负责人已确认这些 session-level 节点（例如系统输出）继续正常可见。
- 折叠/展开只影响渲染，不重建 `ChatSnapshot`、不增加会话事件。

### A2. 工作行与过程中的活动分组

- 工作行显示已完成用时（`Worked for …` / `工作了 …`）或运行中用时（`Working for …` / `正在工作 …`），运行中每秒更新一次，清理 interval。
- 展开后沿用现有投影：命令、图片、编辑、其他工具、思考分别成组；相邻同类合并；`run_code` 有子调用时只显示子调用。
- 同时修正分类中的一个误报：`str_replace_editor` 的只读 `view` 命令不能算 edit，显示归入 tools，也不进工作回执。是否真编辑只由 `deliverables` 记录决定，不能只看工具名。
- 分组内部的默认展开规则不改变现有行为（思考默认折叠，其它分组保持当前规则）；A 只把“整轮过程”的默认开关改为收起。
- 长 reasoning/命令仍做截断；错误行保留 error 详情；waiting 工具保留 running 状态和脉冲；`prefers-reduced-motion` 下关闭循环动画。

### A3. 轻量工作回执

- **数据源是 `turnLocation.data.get('deliverables')?.produced`**（`ui-deliverables` 已发布的本轮事实），不是 edit 分组里的工具行，也不是重新解析 `argsRaw`。`produced` 已按首次出现顺序去重、只包含成功结算第一方变更；`apply_patch` 与读文件类工具不在其中，不显示匿名“编辑”占位，不猜数量。`deliverables` 未装载或列表为空时，该轮没有回执。
- **可见性与位置**：回执是完成态也可见的独立摘要，放在该 turn 的最顶部，位于该轮的用户气泡 / `Worked` 行之前。它不参与折叠：A1 的折叠集合始终加回回执；用户展开/收起过程时，回执位置不变。DOM 阅读顺序也是“回执 → 用户消息 → 工作行 → 正文”。
- 回执显示“已编辑 N 个文件”/“Edited N files”（按 `produced` 去重后的长度）和文件列表；文件名按钮和“打开文件”动作调用现有 `openFile`，在右侧栏打开对应文件。`openFile` 仍经过 `fileAddressFor` 与工作区路径解析，不改变 MarkdownDelegate 行为。
- `ui-deliverables` 的 `changes` 公告与 Host 汇总卡、review tab 是另一条已有能力；A 不复制其 diff/review、不请求 summary 路由，也不显示 `+/−` 行数或 Undo。视觉稿的 `+128 −24` 与 `Undo` 属于目标方向示意（见 Phase B/C）。
- 测试必须覆盖：没有 deliverables / 空 produced、成功 write/edit 去重、失败调用不进入记录、`str_replace_editor view` 不进入记录、读/编辑混合、回执在折叠状态下仍可见、`openFile` 收到正确路径。文案全部进语言字典，单复数按语言处理（英文 one/other，中文不强行加复数）。

### A4. 会话层的排版与表面

- 把当前 Codex 视图的排版对齐目标画面中属于会话层的部分：正文行高约 1.78、15px 正文、每轮之间更清楚的留白、用户气泡维持当前紫色系（由主题 token 推导的局部 `--dsh-codex-ux-*` 变量）、assistant 正文不套卡片。
- **A 不新增日期分隔/相对日期格式**；目前视图没有这类元素，target 画面中的 “Today 16:48” 留在 B 的标题/时间语境里一起决定。A 只调整现有元素的排版。
- 轮次头与正文层级只靠字重、字号、留白与细边框区分；颜色来自 DSW 语义 token 或由它们推导的局部变量，不写死暗色主题下的绝对颜色，保证浅色主题也可读。
- 不改共享的 composer、header、侧栏、主题全局 token；这些属于 B（或上游）。(**A 边界**)
- 图片附件维持当前缩略图/加载失败回退；图片进右侧画布 tab 属于 B。

### A5. 文件与链接行为

- 保留 Markdown 链接委托、右侧文件打开、Markdown 复制、分页加载与待提交回声的现有行为，不破坏键盘焦点。
- 工作回执里的文件名按钮复用同一个 `openFile` 注入，不新增 service，不绕过会话/工作区路径解析。

### A6. 中英文完整

- 见第 8 节。A 完成时 `zh` / `en` 两个字典必须覆盖所有新增和已有产品文案，包括 `aria-label`、`title`、空态、错误、plural 与用时单位。切换语言即时生效，无需刷新页面。

### A 明确不做（留给 B 或 C）

| 画面里的东西 | 为什么不在 A | 去向 |
| --- | --- | --- |
| 对话 / Codex / 轨迹收进“视图”下拉、极简单线程 header | `conversation.session.header` 是共享 single 座位，直接替换会吞掉其它插件的 header 动作 | B，先做 slots 审计；不排除需要上游提供更细的挂点 |
| composer 的大圆角皮肤与底栏重排 | `conversation.composer.bar` 是 single 座位，输入编辑器/提交逻辑归 `ui-conversation` | B / 上游协作；A 只改我们自己的视图 |
| 在 Codex 视图里直接展示 diff、`+/−` 行数、Undo/checkpoint | DSH 的原生变更卡/review tab 已由 `ui-deliverables` 用 Host 汇总路由实现，A 不复刻它；Undo 还没有可调用的能力 | C（接入原生变更数据或 Host 新能力后再做） |
| 图片打开在右侧画布 tab | 当前 `loadImage` 给的是浏览器 URL，右栏 tab 需要资源/类型接入 | B |
| 任务优先侧栏、右侧画布 tab 化、⌘K 命令面板、切模型/开会话的键盘路径 | 需要替换 sidebar 等 single 座位与完整的新壳 | B |
| 日期分隔、“Today 16:48” 之类的相对日期 | 当前视图没有这类元素；新增需要本地化日期分组与跨时区规则 | B（和标题/时间语境一起决定） |

## 6. B —— 三栏工作台（A 确认落地后再单独立项）

B 的目标是视觉稿的终态：任务优先的左栏、单线程中心区、右侧画布，以及 ⌘K / Ctrl+K 命令面板。B 必须在单独的 slots 审计和小设计确认后开工，不跟着 A 一起改。

B 的硬要求：

- 是**可切换的 Codex 模式**，退出后回到 DSH 原布局；切换不改变当前会话、登录态或模型设置。
- DSH 的设置、插件、搜索、新建会话、会话列表、轨迹视图必须继续可达；不能因为替换 `sidebar` 或 header 让其它插件席位消失。
- 右侧画布优先复用 `sidebarRight` 的既有文件/终端/浏览器/预览 tab 能力；新 tab 类型走公开 registry，不复制其它插件组件。
- 命令面板先做只读导航与已有动作（新会话、切会话、开关画布、切模型、回到对话），不新增模型可见输入。
- 中英文同样完整并实时跟随 locale；键盘可达，焦点可见。
- 如果 slots 的公开边界不允许无丢失地完成某一项，先把缺口反馈给上游；不静默删功能。

## 7. C —— 协作纵深（暂不实现）

- 计划进度（计划条/计划 tab）与审批卡进对话、composer 上沿显示计划进度；审批仍遵守 DSH 的权限与风险说明。
- Code Review：变更回执可展开文件列表、按文件查看 diff、就地评论；需要 Host 暴露可靠的变更数据与 diff。
- Undo / checkpoint：只有 DSH 真实支持撤销时才显示按钮，且只撤销它明确声明可撤销的范围。
- 画布多 tab、图片对比、全屏与“在编辑器打开”：依赖已有 tab registry 与资源能力，先有真实入口再做。

## 8. 中英文与语言切换

**用户的确认是对的**：插件不提供单独的语言选择；它跟随 DSH 的语言设置自动切换。DSH 的 `dsh-client-locale` 内置 `zh` 与 `en`，在 Settings → General 中切换后：当前 UI 文案即时更新，`<html lang>` 随之更新；用户选择由 DSH 的 Host 设置持久化（loopback 页面），新浏览器在没有显式偏好时按浏览器语言匹配并回退到 English。插件不应该读取浏览器语言、缓存 locale 或自己写 localStorage。

实现约定：

- 继续在插件 apply 内 `ctx.locale.register(NS, { zh, en })`，组件通过 `PropsLocale<'codex'>` 的 `t` 取所有产品文案。`Codex` 等品牌名保持原样，模型名、工具名、路径、用户正文原样显示，不翻译。
- `locales.ts` 用同一个 `CodexKey` 约束中英两个完整字典（现有结构）；新增的 key 必须同时有中文和英文。所有新增可见文案、`aria-label`、`title`、placeholder、加载/错误/空态与复数用 `t`，组件不能写字面量。
- 中文文案用自然的中文界面语气（沿用 DSH 用词），英文简洁、不加语气词；英文比中文长时允许容器换行/省略，不挤压按钮到不可点击。时长与数量词走本地化格式（如 `Ran 2 commands` / `运行了 2 条命令`，`1 file` / `2 files`）。
- 现有 `zh` / `en` 词典已经提供基础用词（`工作了…`、`Worked for…`、分组标签、图片状态、错误提示等）；A 的新文案继续加在同一命名空间，不新建第二个 locale 命名空间。B 的新侧栏/命令面板同样使用 `codex` 命名空间或新增明确命名的命名空间并在 `LocaleNamespaceMap` 中声明。
- 语言切换不能重置视图状态（展开的 turn、滚动位置、待提交内容）或重新订阅会话；只换文案。语言切换测试用真实 DSH locale 运行时验证，不能只测纯函数。
- 测试：单元/组件测试分别以 `zh`、`en` 渲染至少关键状态（完成折叠、展开过程、运行中、工作回执、空态/错误），断言可见文案和 `aria` 属性；再用真实 DSH 0.1.6-alpha.2 profile 在设置里切一次语言，确认 Codex 视图即时从中文变为英文且无刷新/无控制台错误。

## 9. 可访问性、性能与兼容

- 所有可操作行都是真正的按钮或 tab，支持 Enter/Space；展开状态用 `aria-expanded`，图片加载状态有可读名称。键盘焦点样式不能被自定义样式盖掉。
- 折叠只改变显示：不重新解析会话，不新增订阅；时长 interval 在非运行状态不启动，并在卸载/结束后清理。`prefers-reduced-motion` 下停止脉冲和旋转动画。
- 仍以 DSH `0.1.6-alpha.2` 的公开类型和模块表为基线；`react`、`react/jsx-runtime`、`@deepseek-ai/dsh-client-ui-primitives` 继续是宿主基线外部依赖，其余内联。升级 DSH 版本另开兼容任务，不把版本范围悄悄放宽。
- 退出/卸载插件时槽注册、词典、effect 都自动撤销；不写 localStorage（默认视图偏好沿用既有 `dsh.conversation.<sessionId>` 契约，见 `default-view.ts`）。

## 10. 验收标准（A）

1. 完成的编号轮在默认情况下只显示用户消息、最终回答、必要 notice、该轮工作回执（若有）与 `Worked for …` 行；运行中的会话仍显示流式正文与当前活动。点击工作行可展开/收起，`aria-expanded` 正确；`turn.index === null` 的输出保持展开、不丢内容。
2. 加载更早历史、切换轮次的收/合状态不会串到另一轮；空正文轮、只有工具调用轮、错误轮都有合理显示；`str_replace_editor view` 不显示为编辑。
3. 工作回执只来自 `deliverables.produced`：已去重、只含成功变更、不含只读/失败调用、不显示匿名计数、假行数或假 Undo；在折叠和展开状态下都可见；点击文件名能打开右侧栏里的同一文件。
4. `zh` 与 `en` 两套字典完整；在真实 DSH 中从 Settings → General 切换语言时，Codex 视图即时切换；切换不丢当前视图/展开状态。
5. 暗色与亮色主题下，文字、标签、悬停、焦点与运行态都达到可读对比；`prefers-reduced-motion` 下无无限动画。
6. `pnpm typecheck`、`pnpm test`、`pnpm build`、`pnpm pack` 通过；新行为有单元/组件测试；在隔离 `DSH_HOME` + 临时 profile 里用打好的 tarball 做一次真实 DSH 冒烟，确认中英文及工作回执/收起行为，并清理临时环境。
7. 不修改 DSH 源码、不新增 Host 事件、不改变现有默认视图偏好的存储方式与 view id `codex`。

## 11. 留给实现者的决定

- 现有组件树内 state 的具体结构与稳定 key 的函数名（只要满足 A1）；时间格式函数的扩展方式。
- A4 的具体 CSS 数值与局部 token 名称；在 DSW 主题 token 约束下实现视觉方向。
- A3 的 `deliverables` 读取封装与回执展示的精确微排版（数据与计数规则已定）。
- 测试 fixture 的扩展与 locale 切换测试的接线方式。

## 12. 后续

本文件确认后，下一步先调用 `writing-plans` 把 Phase A 拆成可执行的小步骤（测试先行、真实 DSH 冒烟、提交），再开始改代码。B 的设计另起文档，不继承本文件对 A 的实现许可。

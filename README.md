# dsh-codex-ux

DeepSeek Harness（DSH）Web 端的 **Codex 风格会话体验插件**。当前是首版 `0.1.0`：在现有的 Chat target 之上提供独立的 `Codex` 会话视图，并把没有显式选择过视图的会话默认切到这个视图。

项目、npm 包名、Cordis 插件名与行 id 统一为 **`dsh-codex-ux`**；会话视图 id 仍是 `codex`（已保存的 `view: "codex"` 偏好与 localStorage key 保持兼容）。以后若改名，`package.json` 的 `name`、`tsdown.config.ts` 的 `PLUGIN_ID`、`cordis.patch.yml` 中行的 `name` 三处必须一起改。

兼容目标：DSH `0.3.0-rc.5`（Web profile，Node `^24.22.3` 或 `>=26.13.1`，React 19.3）。Web 插件宿主已提供 React、React JSX runtime 与共享的 `@deepseek-ai/dsh-client-ui-primitives/client` 模块；插件构建依赖与类型也锁定在同一 DSH 版本。

## 已实现

- **Codex 风格会话记录**：右对齐用户气泡、附件缩略图与文件卡片。
- **回合折叠与展开**：已完成的编号回合默认折叠，只保留用户消息、最终回答、轮次提示与本轮变更回执；点击 `Worked for …` / `工作了…` 展开推理、命令、图片与中间过程文本。运行中的回合默认展开并流式显示，运行期间仍可手动展开或折叠。无法归入编号回合的会话级输出始终显示，不提供折叠切换。
- **本轮变更回执**：只读取 `ui-deliverables` 通过回合数据发布的成功的一手文件变更事实（`TurnLocation.data.get('deliverables')?.produced`），按路径去重后显示 `Turn changes` / `本轮变更` 与 `Edited …` / `已编辑 …`。回执在回合折叠时仍可见；点击文件名按钮会经现有右侧边栏打开该文件。回执不解析 `write`、`edit`、`apply_patch` 等工具参数，不统计失败或只读调用，也不显示 `+/−` 行数、匿名编辑计数或撤销入口。
- **自动活动分组**：
  - 连续命令类工具（`bash`、`pwsh`、`shell`、`run_code`）→ `Ran N commands`；
  - 连续图片查看结果 → `Viewed N images`，横向缩略图条，带加载占位与失败回退；
  - 连续编辑类工具（`write`、`edit`、`str_replace_editor`、`apply_patch`）→ `Edited N files`（只统计过程活动分组，不等同于本轮变更回执）；
  - 其它工具 → `Used N tools`；
  - 推理文本 → 默认折叠的 `Thought for a while`。
- **细节**：命令与工具参数提取成单行标签并截断；失败行显示错误详情；等待中的调用有 `Running` 状态与脉冲；`run_code` 有子调用时只展示子调用；任务结束错误、重试、token 上限有轮次级提示。
- **流式与分页**：使用共享的 Markdown 渲染器（含本地化代码复制、脚注标签），支持加载更早消息、底部自动跟随、待处理提交回声。
- **默认视图策略**：会话没有保存过视图偏好时默认选择 `Codex`；用户显式选择「对话」或「轨迹」后不会被覆盖；插件移除后残留的 `codex` 偏好会回退到 Chat。
- **语言 / Language**：视图文案跟随 DSH **设置 → 通用**（Settings → General）里的语言设置（`zh` / `en`）；切换后已挂载的 Codex 视图直接更新文案与无障碍名称，无需刷新页面，并保留当前回合的展开状态与滚动位置。插件不提供自己的语言开关，也不持久化语言选择。
- **本地化与主题**：完整中英文词典；只用 `--dsw-*` 主题 token 与 CSS Modules，暗色/亮色主题都可用。
- **独立构建**：输出标准 DSH client bundle（`lib/client.js`，`window.__ModuleLoader__.load({ id, factory, meta })` 闭包工厂），只从宿主模块表取 `react`、`react/jsx-runtime`、`@deepseek-ai/dsh-client-ui-primitives/client`，其余代码内联。CSS Modules 由 lightningcss 编译，样式文本随注册 `meta.stylesheets` 交给 DSH 渲染器安装和卸载，模块求值时不直接写 `<style>`。

## 快速开始

要求：Node `^24.22.3` 或 `>=26.13.1`、pnpm 11（可用 `corepack pnpm`），以及已安装并可运行的 DSH `0.3.0-rc.5` CLI（或对应版本的 DSH 源码 checkout 里的 `pnpm dsh`）。

```sh
corepack pnpm install
corepack pnpm check       # 类型检查 + 33 个行为测试（5 个测试文件） + 构建
corepack pnpm pack        # 生成 dsh-codex-ux-0.1.0.tgz
```

### 安装到 DSH profile

安装成 bundle 前，profile 需要已包含 Web 应用。对已有 `web` profile 直接添加即可：

```sh
dsh plugin --profile web add ./dsh-codex-ux-0.1.0.tgz
dsh --profile web
```

想用独立 profile，先以 Web 模板初始化，再安装：

```sh
dsh --profile codex-dev --from-default-profile web --dump-config >/dev/null
dsh plugin --profile codex-dev add ./dsh-codex-ux-0.1.0.tgz
dsh --profile codex-dev
```

也可以在插件 checkout 目录直接 `dsh plugin --profile <name> add .`（或 `link:.` 做本地联动）。卸载：

```sh
dsh plugin --profile <name> remove dsh-codex-ux
```

> 安装插件会执行包代码；请只安装你信任的包。Windows 上如果 DSH 子进程找不到 `pnpm`，确保 PATH 里有可用的 `pnpm` 命令即可（`corepack enable` 或自建包装脚本）。

### 接入 DSH 源码 checkout 开发

先在插件仓库构建，然后在 DSH checkout 里用 overlay 直接加载本仓库的 Host 入口（client 模块扫描会依据最近的 `package.json` 找到 `lib/client.js`）：

```sh
# dsh-codex-ux 仓库
corepack pnpm build

# 写一个仅本机使用的 patch（路径按实际修改），例如 dev.patch.local.yml：
# - insert:
#     - id: dsh-codex-ux-dev
#       name: 'D:/Code/gitProjects/dsh-codex-ux/lib/index.js'

# deepseek-harness 仓库
corepack pnpm dsh --profile web --patch D:/Code/gitProjects/dsh-codex-ux/dev.patch.local.yml
```

改完插件源码后重新 `corepack pnpm build` 并刷新页面或重启即可。源码开发时如修改了默认视图策略，已有显式视图偏好的会话保持原选择；要恢复默认视图，选择侧栏里的「Codex」标签。

## 目录结构

```
src/index.ts                     Host 侧空 apply（插件仅做浏览器 UI）
src/client/index.ts              Cordis 浏览器插件：注册词典、默认视图策略、conversation.view 条目与注入面
src/client/CodexView.tsx         视图与全部展示组件
src/client/CodexView.module.css  样式（主题 token + 本地 color-mix 用户气泡色）
src/client/model.ts              ChatSnapshot → CodexTurn 的纯投影、活动分组与工具分类
src/client/format.ts             用时、分组标签与折叠保留规则
src/client/default-view.ts       默认视图偏好写入与会话列表订阅
src/client/locales.ts            `codex` 命名空间中英词典
tests/                           模型、格式化、默认视图与组件交互测试
tsdown.config.ts                 独立 Host/Client 构建（含 CSS Modules 编译与注册样式元数据）
cordis.patch.yml                 bundle layer：插入 id=dsh-codex-ux、name=dsh-codex-ux 的插件行
```

## 实现要点

- 视图只读现成的 `chat` target 快照，通过标准 `useChat` / `useSession` 钩子订阅，不注册 Conversation Definition，也不新增 Session 事件、工具或 prompt 分节。
- 活动分组在可见节点上单遍完成；相邻同类项目合并，跨助手正文会关闭当前分组。用户消息、最终正文与轮次提示在折叠状态保留。
- 图片通过 `ctx.uiConversation.imageUrl` / `peekImageUrl` 加载，并随会话生命周期缓存；Markdown 链接委托给 `MarkdownDelegateProvider`，文件在右侧边栏经 `fileAddressFor` 打开。
- 所有注册挂在 Cordis effect 上：卸载时槽位注册、词典和会话列表订阅都会自动撤销；不发布不变量伴生入口。
- 构建使用 tsdown + lightningcss 输出 DSH 0.3 的 lazy-CJS factory 产物：`.module.css` 被编译成带哈希类名的模块，样式文本作为注册 `meta` 的 `stylesheets` 描述符交给 DSH 渲染器安装，随插件卸载/热替换清理。

## 已知限制（首版）

- **依赖 Chat target**：需要启用 `ui-chat` 的 Web 组合；其它插件贡献的自定义 Chat 节点类型（goal 的 command-input、workflow-run、skill 等）暂未映射渲染；系统提示词/上下文注入、斜杠命令、压缩行、token 用量、turn-tail 交付物扩展暂未展示。
- **没有虚拟化**：Chat 快照每次发布变化时会重建整个投影；超长历史比 Chat 的按键逐节点渲染更重。
- **文件与图片交互**：文件链接从顶部打开，不带行号跳转；图片缩略图暂无灯箱或查看原图动作。
- **留待 Phase B/C 的体验项**：`+/−` 差异行数、Undo/checkpoint、diff review、图片右侧画布标签页、视图下拉头部与输入框（composer）改版不在 Phase A 范围内；当前回执只列出文件路径，不做行数统计或差异审阅。
- **默认视图仅写浏览器本地存储**：`localStorage` 中 `dsh.conversation.<sessionId>` 写入 `view: "codex"`；在插件激活前已经渲染的会话要重新选择或刷新才生效；排队提交仍由队列 dock 展示。
- **类型与测试依赖**：`devDependencies` 全部锁定 DSH `0.3.0-rc.5` 与 React `19.3`；jsdom 测试通过 Vite alias 把 `@deepseek-ai/dsh-client-ui-primitives/client` 指向已发布包内的 `src/client/index.ts`，因此也声明了该源码所需的测试依赖。升级 DSH 版本时需同步升级全部 `@deepseek-ai` 包并重跑 `corepack pnpm check`。
- **覆盖率**：已有 33 个行为测试（5 个测试文件），但尚未补齐 DSH 仓库要求的 per-file 100% 覆盖率门禁；后续迭代应继续补全分支测试。
- **运行时验证范围**：0.3.0-rc.5 隔离 profile 已验证 tarball 安装、配置组合、页面启动、样式安装和无浏览器控制台错误；真实会话中的完整交互由 jsdom 组件测试覆盖，仍建议在常用会话里做一次目视验收。

## 下一步

- 兼容其它插件贡献的自定义 Chat 节点（优先 goal command-input、workflow-run、skill、subagent）。
- 增加全局命令面板与快捷键（`shell.overlay`）、会话顶栏状态胶囊。
- 右侧任务/制品面板、审批与 review 流程的 Codex 化增强、设置开关。
- 虚拟化与长会话性能、文件行号跳转、图片灯箱。
- 补齐逐文件覆盖率与更多真实会话 snapshot 测试。

## License

Apache-2.0

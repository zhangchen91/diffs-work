# DSH 插件：让 agent 的每一次编辑都渲染成 diff 卡片

装了插件之后，**不需要调用任何命令**。agent 改文件时，对话里就是 diffs.work 的差异卡片。

## 它是怎么做到的（以及为什么没有别的做法）

对话里一张工具卡片的内容来自 `tool/result` 事件的 `meta` 字段，而唯一能写这个字段的钩子
是工具定义上的 `presentationMeta` —— 它在注册表构造这个事件的过程中被调用。所以**外部插件无法
往别人工具的卡片里追加内容**。

插件能拿的是**名字**：在 agent 作用域里 `tools.register()` 注册同名工具，会覆盖该 agent 看到的
全局定义，其他 agent 不受影响。

因此本插件为每个 agent 注册自己的 `edit` / `write` / `bash`；函数体调用原工具，所以写入、权限、
沙箱、持久化仍然全部走原实现 —— 变的只是写在结果旁边的那份元数据。

## 两个关键细节（都踩过坑）

**1. `get(name, scope)` 的 scope 是 agent 对象本身。**
分发器调用的是 `chainLayers(exec.agent)`。不带 scope 的 `get(name)` 读的是**调用者自己那一层**，
而插件那一层没有任何工具 —— 所以它永远回答“0 tools”。

**2. 覆盖时机在 `agent/pre-step`。**
`agent/created` 触发时工具包还没注册（实测 `registry has 0 tool(s)`）；第一次模型调用之前才是
该 agent 工具集齐全的最早时刻。

## 拿“改动前”内容的两种方式

| 工具 | 怎么拿 |
|---|---|
| `edit` / `write` | 参数里有路径，直接读 |
| `bash` | 参数里只有命令。索引命令中**点名的路径**（只取 stat，不读内容），把其中的文档字节留一份，命令结束后比对 |

`bash` 有两个必须处理的行为：后台执行会先返回 job id（必须等 job 结束再比对），以及同一毫秒内的
重写会让 mtime 看起来没变。

## 实测结果（本机，2026-11-27）

| 文件族 | 卡片内容 |
|---|---|
| 代码 | `+1/-0`，含符号统计 |
| Markdown | `+1/-1 行` |
| Word | `+1/-1 · 1 insertion(s) / 1 deletion(s) across 1 part(s)` |
| Excel | `2 sheet(s), 1 changed cells` |
| PowerPoint | `+1/-1 across 5 part(s)` |
| PDF | `+1 -1 ~1 >1`（文本层，含移动），与归一路径的 CLI / MCP 同值 |

`dsh web` 里的界面截图：`docs/evidence/dsh-web-word-card.png`（agent 用 `bash` + python 改了一份
`.docx`，卡片并排显示旧版「45 日」与新版「30 日」）。

复现检查：

```bash
node scripts/inspect-session-cards.mjs <session 目录>
```

会把每条工具结果是否带卡片、卡片指向哪个文件打出来。

## 改完插件之后需要重启吗：不需要，先查它到底在跑什么

**不要靠进程启动时间判断代码新旧。** 本机曾因此把「桌面端一直空」误判成"跑着旧进程"，浪费了
好几轮 —— 那次判断是错的。

正确做法是直接问：

```bash
node scripts/check-desktop-plugin.mjs
```

它会读出桌面端正在提供的 bundle，报告 release、插件是否在启动清单、bundle 里是否含关键逻辑，
并与本地构建比对：

```
release    0.2.2-rc.5
plugin     in the boot manifest
build      20261129131619
contains   turn-tail seat   yes
local      20261129131619
MATCH      the app is serving the build in this checkout
```

`client-hmr` 每 500ms 轮询 bundle 并通过 `/plugins/events` 推送重建，所以改完通常**不用重启**。
`MATCH` 只证明代码到位；**它不证明卡片画出来了** —— 后者需要一次真实的编辑，脚本的最后一行
`sessions` 会告诉你最近有没有人用过。

> 历史教训（保留，勿重犯）：DSH 在启动时把客户端插件打进页面，这一条本身没错；错的是据此用
> 进程启动时间推断代码版本。11/27 那次真实原因是插件自身 `EditCard` 没读 `meta`，不是进程旧。
**自查**：让 agent 改一行代码，应看到**恰好一张**卡片出现在正文里，带 `+1 -1`、并排双栏、
语法高亮，排在「已编辑 N 个文件」之上。

**另外要区分「没改动」和「没渲染」。** 反复出现的一种误判：agent 停下来提问、或者只 `read`
了文件，会话里 `0/N tool results carried a card` —— 这是**正确**的，没有文件变过就没有差异可画。
查会话记录里的工具名，比盯着界面猜快得多。

**桌面窗口是 1280×840（最小 880×600）**，见 `apps/desktop/src/main.ts`。卡片在那里约 700–900px 宽，
默认并排双栏。窄于 420px 时会自动改成上下两栏（容器查询），那是给被拖窄的窗口和侧栏准备的，
不是桌面端的常态。

## 卡片在哪儿：一个绕不过去的界面限制

装好插件后，卡片**渲染在「N 次工具调用」的折叠区里**。主界面上那一行
「已编辑 N 个文件 · +1 -1」是 **DSH 宿主的组件**（`ui-deliverables` 的 `ChangedFiles`），
不是我们的，而且插件无法替换它：

| 能不能换 | 结论 |
|---|---|
| `conversation.chat.turnTail` | 是 `list` slot，只能**追加**，不能替换宿主的 `ChangedFiles` |
| 从 turnTail 拿到本轮的差异 | **拿不到**。该 seat 只给 `{ turn, seq, openFile }`；`useChat().locations.getTurn(n)` 返回的是系统提示、用户消息、`turn-process` 折叠容器与 context 行——工具结果在容器内部，不在其中 |
| 宿主那张卡的数据 | 宿主自己按 turn 开始/结束抓文件算的（`workspace-changes/capture.ts`），与我们的 `meta` 无关 |

所以现状是：**卡片内容是对的，位置在折叠区**。要让它出现在主界面，只有一条路——DSH 上游
把「工具行」或「变更行」的渲染做成可替换的 keyed slot。插件侧没有别的办法。

## 「顶部那些功能介绍」不是本插件的

有人反馈插件界面顶部有「软广类」内容。查清楚了，**那几样都不属于本插件**：

| 界面上的内容 | 来源 | 能否由本插件去掉 |
|---|---|---|
| `探索未至之境` / `预览版` | DSH 宿主 `ui-conversation` 的 `hero.headline`、`hero.preview` | 不能 |
| `上下文注入 · AGENTS.md` / `skill-catalog` | DSH 宿主的 `message.contextInjection` | 不能 |
| `已编辑 N 个文件` | DSH 宿主的 `ui-deliverables` | 不能（只能排在它前面） |

本插件在页面上自己产出的文字只有这些：卡片标题（文件名）、`旧版` / `新版`、`单栏` / `并排`、
`+N -N` 计数、`在本地视图中打开 ↗`、底栏的 `对比 N` 与对比记录条。输入框上方那条常驻横条已经改成
「有对比才出现」。

要动上面三样，只能改 DSH 本身。

## 为什么插件不能直接复用官网视图组件

目标是「一套渲染」：插件直接 `import` 官网的 `RichHunkView`。这件事**在本机反复试过，不成立**。

| 做法 | 结果 |
|---|---|
| 去掉 i18n 强依赖（`useOptionalI18n`） | ✅ 成功，但只是搬走了一个次要障碍 |
| 错误边界包住官网视图 | ✅ 卡片不再整块消失，能降级 |
| 让 jsx-runtime 走宿主 `require` | ✅ 应用能启动，但官网组件仍报 `useContext` 为 null |
| 让 `react` 本身也走宿主 `require` | ❌ **55 个客户端入口全部 import 失败**，应用起不来 |

**根因**：宿主只把一个入口交给插件 —— `window.__ModuleLoader__.load({ id, factory })`，宿主的 React 通过
工厂函数的 `require("react")` 提供。但插件 bundle 是 IIFE，esbuild 在**模块求值期**就绑定了 import，
那时工厂的 `require` 还不存在。把 `react` 整体改道会污染宿主的模块表，波及所有插件，不只是这一个。

**结论**：只要插件是「IIFE + 自带 JSX runtime」，官网的 React 组件就挂不进来。
要真正做到，只能改 DSH 的客户端加载器（让插件在 factory 求值期解析 React），或把官网视图改成
不使用任何 hook 的纯组件。

**现在插件里复用的官网代码**（这些是纯函数/常量，不涉及 React 运行时）：
`highlight.ts`（语法高亮）、`token-colours.ts`（配色）、`diff-metrics.ts`（行度量）、
`ruler-marks.ts`（标尺位置计算）。

## 桌面端和 Web 端跑的不是同一个 DSH 版本（重要）

有人反馈「桌面端还是空的」。查桌面端实际加载的页面，`__DSH_BOOT__` 里写得很清楚：

| | 版本 |
|---|---|
| 桌面应用（`/Applications/DeepSeek Harness.app`） | **0.2.2-rc.5** |
| 本仓库 checkout（`deepseek-harness`） | **0.1.6-alpha.2** |

**插件的 `client.js` 是同一份**（两个 profile 都软链到 `diffs.work/apps/dsh-plugin`），但
**宿主暴露给它的 API 可能不同** —— `turnTail` 的 owner props、标准 props、加载方式都随版本变化。

所以：在 Web 端（0.1.6）验证通过，**不能证明桌面端（0.2.2）也是这样**。之前把「桌面端空」
归因于进程旧、或归因于代码错误，都可能是错的——前提就不成立。

要真正验证桌面端，需要在 **0.2.2-rc.5** 的 checkout 上构建插件并测试，或者让插件对两个版本都成立。

## 桌面端与 Web 端用的是同一份插件代码（已核实）

有人反馈「桌面端还是空的」。核实结论：**两端行为应当一致**，差异不在代码。

| 检查项 | 结果 |
|---|---|
| 两个 profile 的插件路径 | 同一个目录 `diffs.work/apps/dsh-plugin` |
| 桌面端 `diffs-turn-tail` | `order: -10`、`active: true`，排在宿主前面 |
| 桌面端 `tool.call.toolview` | 7 个 `@diffs/dsh-plugin` 注册全部 `active: true` |
| 热重载 | `client-hmr` 轮询 bundle 并通过 `/plugins/events` 推送，进程启动时间与代码新旧无关 |

桌面 profile 比 web 多 6 个 bundle，但都不占 `tool.call.toolview` 或 `conversation.chat.turnTail`。
（注：`dsh --profile desktop` 无法用 CLI 启动——被 Electron 独占。要复现桌面环境只能开 Electron。）

**所以再遇到「桌面端空」，请提供具体现象**，而不是「还是空的」：

1. 卡片完全不出现，还是出现了但内容不对？
2. 「N 次工具调用」点开后，里面有没有卡片？
3. 控制台里这两行是什么？
   ```js
   document.querySelectorAll('[data-testid="diffs-turn-tail"]').length
   document.querySelectorAll('[data-testid="diffs-card"]').length
   ```

## 两个宿主的 `turnTail` 契约不同（有官方类型为证）

桌面端跑 **0.2.2-rc.5**，本仓库是 **0.1.6-alpha.2**。这个差异曾经让桌面端卡片永不显示。

`@deepseek-ai/dsh-client-ui-chat@0.2.2-rc.5` 的 `lib/types/client/contract/slots.d.ts`：

```ts
export interface TurnTailOwnerProps {
    turn: TurnLocation;
    seq: number;
    openFile: (path: string) => void;
}
```

**没有 `sessionId`**，而且整个 slots 类型里 `sessionId` 只作为某个方法参数出现一次，不是标准 prop。

插件的归属逻辑因此必须两种形态都成立：

| 宿主 | 传入 | 归属键 |
|---|---|---|
| 0.1.6 | `{ turn, seq, sessionId, … }` | `sessionId` |
| 0.2.2 | `{ turn, seq, openFile }` | `"seq:" + seq` |

`apps/dsh-plugin/test/client.test.mjs` 里有两条测试分别按这两种 props 驱动座位；其中
「0.2.2 contract」那条是照着上面这段官方类型写的。

**教训**：曾经只看 0.1.6 的 Web 端就宣布「已修复」，而用户跑的是 0.2.2。判断 API 形状要以
目标版本的类型定义为准，不能以手边能跑的那个版本为准。

## 桌面端可以从外部查什么（端口 9230 是 DevTools，不是网关）

`127.0.0.1:9230` 一度被当成 WebSocket 网关。它其实是 **Chrome DevTools 端点**：

```bash
curl -s http://127.0.0.1:9230/json/version
# {"Browser":"dsh-experimental-inspector/0", ...}
curl -s http://127.0.0.1:9230/json/list
# page | DeepSeek Harness Host | dsh://host
```

连上那个 target 执行代码，拿到的是桌面端的 **Node 主进程**（没有 `window`/`document`，
`process.cwd()` 是 `~/.dsh/profiles/desktop`）。通过它确认了插件在磁盘上：

```
{ base: "…/profiles/desktop/node_modules/@diffs/dsh-plugin",
  exists: true, files: ["client.js", "index.js"] }
```

**它回答不了的**（试过，别重试）：CJS 模块缓存有 838 条但没有插件（ESM/bundle 不进这个缓存，
所以这什么也证明不了）；在这个 VM 里 `import()` 报 `ERR_VM_DYNAMIC_IMPORT_CALLBACK_MISSING`。

也就是说：这个端点能看进程，但**不能问它"插件挂载了没有"**。要回答那个问题，仍然需要一次真实
的编辑——`node scripts/check-desktop-plugin.mjs` 最后一行会显示最近有没有人用过。

## 插件依赖的宿主 API，在 0.2.2 上逐项核对过

桌面端 0.2.2-rc.5 与仓库 0.1.6 的差异，不止 `turnTail`。下面是从两个版本的**官方类型定义**对照的
结果（0.2.2 的包在 npm 上，`next` 标签即可拉到）：

| API | 0.1.6 | 0.2.2 | 兼容 |
|---|---|---|---|
| `TurnTailOwnerProps` | 含 `sessionId` 标准 prop | 只有 `{ turn, seq, openFile }` | **否**，已加 `seq` 回退 |
| `tool.presentationMeta` | `(args, value) => JsonValue` | 同左 | 是 |
| `tools.get(name, scope?)` | `get(name, scope?)` | `get(name, scope?, toolSet?)` | 是（只加可选参数） |
| `ToolResultNode.meta` | 存在 | 存在 | 是 |
| 六个槽位名 | — | 全部存在 | 是 |

唯一的破坏性差异是 `turnTail` 少了 `sessionId` —— 也就是让桌面端卡片永不显示的那一个。

## 已知缺陷：一条命令改多个文件，只显示第一个

**现象**：`cd dv && sed -i '' -e 's/a/b/' multi.ts && sed -i '' -e 's/c/d/' single.ts`
改了两个文件，但对话里只出现 `multi.ts` 一张卡片。

**已确认**：host 侧完全正确。`node scripts/inspect-session-cards.mjs` 显示会话里两张卡都在
（`multi.ts` 和 `single.ts`，各 `+1/-1`）。**丢在客户端**。

**原因**：`parseResult` 只取 `meta.files[0]`；记录是在卡片渲染时创建的，而 `turnTail` 渲染卡片用的是
已存下的 record（`record: rec`，没有 `block`），那时多文件载荷已经收敛成一条。

**试过但没成功的修法**（别重试）：

| 尝试 | 结果 |
|---|---|
| `toDiffs()` 返回全部文件，在卡片 effect 里逐个 `record()` | 仍只有 1 张：`props.block` 在 turnTail 路径上是 `undefined`（实测 `hasBlock: false`） |
| 把记录提到 `EditCard` 的 `useEffect` 里 | 仍只有 1 张：`EditCard` 渲染在折叠区内，默认不挂载，effect 不执行 |
| 在 `DiffCard` 里用 `props.block` 判断、多文件时 `recordAll(toDiffs(block))` | 仍只有 1 张。`turnTail` 渲染卡片时传入的是存好的 record（无 block），而 `EditCard` 那条路又没挂载 —— 两条路都拿不到完整载荷 |

**为什么这条路走不通（结构性原因）**：`ToolDefinition.presentationMeta` 的签名是 `(args, value) => JsonValue`，
**一个 tool result 只能带一个 `meta`**，没法拆成多条结果。而客户端能拿到完整 `meta.files` 的时机只有
工具视图挂载时 —— 它默认在折叠区里，不挂载。

**所以要么改协议**（host 侧让一条命令产出多条 tool result，或让 `presentationMeta` 支持数组），
**要么在折叠区之外先把 payload 读出来**。

### 出口 2 的实测进展（`turnTail` 能不能直接读工具结果）

在 turnTail 里调用 `useChat(s => s)`，`locations.getTurn(turn)` 返回 13 个节点，其中有：

```
{ kind: "tool-call", rootKeys: ["kind","seq","time","callId","call","callTime","content","isError"],
  rootKind: "tool-result" }
```

**`root` 就是 `tool-result`，`meta` 可达。** 所以这条路技术上成立 —— 之前判断「拿不到工具结果」是错的，
平铺节点里确实没有，但它藏在 `tool-call` 节点的 `root` 字段里。

**尚未验证的部分**：用 bash 多文件场景时，`meta` 里是不是 `files` 数组（探测时该次只读到单文件结构，
且第二次探测 `tool-call` 节点没有出现 —— 结果不稳定）。要继续验证，探测要打完整 `meta` 的键名，
并且确认 `tool-call` 节点在 `getTurn` 里的出现条件。

**下一步该从哪下手**：需要一个在**折叠区之外**、又能拿到完整 `block` 的时机 —— 工具视图挂载时不可靠，
`turnTail` 又拿不到 `block`。可能的出口是让 host 半把 `meta.files` 拆成**多次 tool result**，
而不是一个结果里塞多份。那不改变客户端结构，值得先试。

## 已知缺陷：正文卡片偶尔拿不到（或拿错）本轮的差异

`conversation.chat.turnTail` 里那张卡，归属判断依赖一个**插件拿不到的**信息：会话身份。

这个 seat 只给 `{ turn, seq, openFile }`，而 `turn` **在每个会话都从 1 开始**，卡片 store 又是
整个页面共享的。于是：

- 先看过历史会话，再开新会话 → 新回合的 tail 可能拿到**历史卡片**
- 或者反之 → 历史会话用 turn 1 认领过之后，**新会话的 turn 1 拿不到自己的卡**（卡片退回折叠区）

**试过并失败**的判据（都实测过，不要重试）：`turn` 号、时间窗口、tail 的 `seq`、单调序号水位、
按文件名去重、每个 tail 实例独立 key。每一种要么串卡，要么一张都拿不到。

**根治需要 DSH 侧**：让 tail 的 owner props 带上会话 id（或让插件能读到 `ctx.sessionId`）。
在此之前，工具视图（折叠区里那张）的归属**永远正确**，因为它按 call id 派发。

## 已知边界（不打算含糊）

- **PDF 只比文本层**：扫描件（没有文字层）报「某页没有文本层」，不会假装比过。
- **`bash` 只能看见命令文本里点名的文件**。用 `find … -exec` 或编译脚本里写死路径去改的文件
  不会有卡片 —— 这是取舍：本机工作区有 82 000 个文件的目录，每次 `ls` 都全量 stat 不可接受。
- **工作区过大时降级**：在超过 20 000 个候选文件的目录里，插件不产出卡片，保留原卡片。
- **登录态截图**：Web 版由 `dsh web` 打印带 token 的 URL，用的是一次性 cookie。

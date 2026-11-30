# DSH 插件：让 agent 的每一次编辑都渲染成 diff 卡片

装了插件之后，**不需要调用任何命令**。agent 改文件时，对话里就是 diffs.work 的差异卡片。

## 现状（30 秒版）

| 问题 | 答案 |
|---|---|
| Web 端能用吗 | **能。** 最近 15 个会话里，凡是真改了文件的 **12/12 都出了卡** |
| 桌面端能用吗 | **代码层面全部就绪**（见下方六环表），但**没有人在那个应用里实际改过一次文件**，所以「卡片在窗口里是什么样」未被观测 |
| 和官网差多少 | 视觉、交互、文档词级高亮、卡片标题都已对齐；唯一的差距是**复用官网 React 组件**这件事做不成（五条路都试过，见对应章节） |
| 顶部那些「功能介绍」 | 是 **DSH 宿主的空状态设计**，源码级确认（`hero.headline` / `message.contextInjection` / `changes.title`），插件改不了 |

**一条命令自查桌面端**：

```bash
node scripts/check-desktop-plugin.mjs
```

最后一行会说 `newest carries a diffs.work card` 或 `NO card` —— 这是**产出**，不是打包情况。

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
`.docx`，卡片并排显示旧版「45 日」与新版「30 日」）。更完整的证据表见下面「证据」一节。

复现检查：

```bash
node scripts/inspect-session-cards.mjs <session 目录>
```

会把每条工具结果是否带卡片、卡片指向哪个文件打出来。

## 证据（每张图对应一条已验证的行为）

都在 `docs/evidence/`，都是 Web 版真实会话的截图，不是示意图。

| 图 | 证明什么 |
|---|---|
| `dsh-card-accepted.png` | 卡片在正文里，排在宿主「已编辑 1 个文件」之上；并排、高亮、`+1 -1` |
| `dsh-card-two-files.png` | 一条命令改两个文件 → 两张卡，各 `+1 -1` |
| `dsh-card-three-families.png` | 一条命令改 `.ts` / `.md` / `.csv` → 三张卡，没有空卡、没有备用文件 |
| `dsh-card-two-turns.png` | 同一会话连续两轮，每轮只显示自己的卡 |
| `dsh-card-word-fixed.png` | Word 卡片用正文字体、深色文字，`30 日 → 88 日` 可读 |
| `dsh-card-host-tokens.png` | 改用宿主 `--dsw-alias-*` token 后的浅色主题 |
| `dsh-card-dark-syntax.png` | 深色主题下语法色可读（关键字亮蓝、字符串亮绿） |
| `dsh-pending-scoped.png` | 「待处理对比」只列本会话的 2 条，不是整页的 50 条 |
| `dsh-dock-quiet.png` | 输入框上方不再有常驻横条 |
| `dsh-card-write-created.png` | `write` 新建文件：旧版为空、新版三行、`+3 -0` |
| `dsh-card-rename.png` | 重命名：`new.ts +1 -0` 与 `old.ts +0 -1` 两张卡 |
| `dsh-card-titled-document.png` | 文档卡片标题是 `合同.docx`，且 `30 → 45` 有词级高亮 |

**并发调用不会互相抢卡**（2026-11-30 实测）：载荷按**工具名**交接，所以三个并行的 `edit`
写的是同一个槽位 —— 看起来是竞态。实测三个并行 `edit` 各出一张卡（`par1/par2/par3` 全对），
两个串行 `edit` 也一样。原因是每个调用的 `presentationMeta` 在下一个调用发出前就读走并清空了槽位；
设计上容得下，但从代码本身看不出来，所以记在这里。

**删除文件也会出卡**（2026-11-30 补）：`rm dv/todelete.ts` 画出 `todelete.ts`，`+0 -2`。
此前删除**不产生任何卡片** —— `compare()` 需要读取「新版」文件，而它已经不在磁盘上，`compareFiles`
直接抛 ENOENT。现在删除会把空文件当作「新版」交给它比对。

**重命名出两张卡**（2026-11-30 补）：`mv dv/old.ts dv/new.ts` 画出 `new.ts` `+1 -0` 与
`old.ts` `+0 -1`，即「新名字是新建、旧名字是删除」。此前**完全不出卡**，两个原因叠加：
`shellPayload` 里调用了只存在于 `installCards` 的 `note()`（ReferenceError 被外层 catch 吞掉），
以及新名字的内容等于旧文件前像，被「备份副本」规则误判。

过时的截图已删除 —— 留着它们会让读者以为现状还是那样。

## 和参考插件的功能边界：只读，不审批

参考插件（`docs/design-refs/dsh-diff-approval-panel.png`）是一套**审核面板**：左列文件清单、
右上是并排/单栏/搜索/下载，右下是 **保留 / 退回 / 全部保留 / 全部退回 / + 添加**，还有「待审队列 / 评论」
两个页签。本插件**没有这些** —— 它只画对比，不改文件。

这个边界是有意的：用户的诉求是「agent 改完能看清改了什么」，不是「在对话里批阅代码」。
审批要动文件，而一旦能删能改，卡片就不再是**证据**而是**操作入口**，风险与职责都不同了。

如果将来要加，最小的一步是「整份文件退回」，而不是逐 hunk 审批 —— 后者需要一套修订状态机。

## 为什么默认是并排，而不是参考插件那种单栏

参考插件（`docs/design-refs/dsh-edit-diff-card.webp`）画的是**单栏紧凑卡**：工具名 + 绝对路径 + 只有
改动行 + `L +1 -1 · 1 file`。用户最初截图里的卡片也是「单栏」。本插件的默认是**并排**，这个选择值得说明：

- 并排能直接看出「这一行原来是什么、现在是什么」，单栏需要读者自己配对
- 实测在正常宽度下并不拥挤：双栏各 **457px**，长代码行**没有溢出**（`overflow` 检查为 false）
- 卡片右上角的按钮显示的是**切换目标**（并排时显示「单栏」），点一下换成单栏

所以两种都在，默认选并排，切换保留。若更偏好参考插件那种紧凑形态，切一次即可。

## 窄窗口下并排会塌成上下两栏

问题：卡片在窄窗口或打开右侧栏时会挤成两条细缝，每行代码被折成好几段。

规则：

```css
@media (max-width: 760px) { .dsw-2p { grid-template-columns: 4px 1fr } }
```

**为什么用视口宽度而不是容器宽度**：读者能改变的是窗口，不是卡片。`@container` 先试过，
在本机**没有触发** —— 卡片缩到 300px 仍是两个 149px 的列，尽管容器声明、规则顺序、规则内容
三项都验过是对的。媒体查询是浏览器不会静默忽略的条件。

**验证到哪一步**：浏览器解析出的规则是 `@media (max-width: 760px) { .dsw-2p { grid-template-columns: 4px 1fr; } … }`；
把同一组声明手动应用，网格确实变成 `4px + 901px` 的单列。1700px 宽时查询不匹配、保持两列。
**媒体查询机制本身验证过**：在一个 600px 宽的 iframe 里（iframe 有自己的视口），同样写法的
规则把网格变成了 `4px 580px` 单列。

**在真实样式表上验证过，而且抓到一个真 bug**：把插件的 `<style>` 用 `textContent` 注入一个
600px 的 iframe（第一次失败是因为拼字符串时被 CSS 里的引号截断），媒体查询匹配上了，网格却
仍是 `291px 291px` —— 因为同一样式表后面还有一条

```css
.dsw-2p:not(:has(.dsw-ruler)){grid-template-columns:1fr 1fr}
```

`:not(:has(…))` 的特异性高于裸 `.dsw-2p`，把媒体查询的单列覆盖掉了。给塌陷规则加上同样的
选择器后，同一个 iframe 里量到 **`4px 578px`**（单列）。

**没有做的**：在本应用的真实窄窗口里目视确认 —— 本机的浏览器自动化改不了视口
（`Emulation.setDeviceMetricsOverride` 被拒，`newPage` 不接受尺寸参数）。

### 一条可重复的检查

上面这些是手工验的。固化成脚本：

```bash
node scripts/check-card-css.mjs "http://127.0.0.1:<port>/?token=<token>"
```

它断言四件事：**页面上当前那张卡有真实内容**（不是 `+0 -0`、不是 `diff`、有两侧）、宽卡片并排、
窄卡片塌成单列、深色主题换掉语法颜色。当前输出：

```
OK    live card "cc.ts" carries a real change — +1-1, 2 pane(s)
OK    wide card is side by side — 441px 441px
OK    narrow card stacks — 4px 578px
OK    dark theme recolours syntax — rgb(10, 95, 168) → rgb(142, 205, 245)
```

第一条是原来那张图的症状（「两版内容一致」）的自动检查。

**「一张卡都没有」也会失败**（`FAIL a card is on screen to check — 0 card(s)`，退出码 1）：
否则在一轮没有产生卡片的会话上运行，循环不执行、脚本静默通过 —— 那不是「卡是对的」，
是「什么都没查」。

**查卡片必须限定在 `conversation.chat.turnTail` 里**：折叠区里的工具视图会画同一份比对，
所以 `[data-testid="diffs-card"]` 不加限定会把每张卡查到两次 —— 实测同一张 `cc.ts` 出现两条，
而读者只看到一张。

**为什么不放进 `pnpm test`**：它需要一个正在运行的 `dsh web` 和 token，没有 URL 就无法执行；
挂进套件只会让 CI 失败。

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

**桌面端确有这条通道**（2026-11-30 实测）：`curl http://127.0.0.1:52761/plugins/events` 返回
`: connected` 加一帧 graph，其中含

```json
{"id":"@diffs/dsh-plugin","url":"plugins/??@diffs/dsh-plugin/client.js&rev=f8131946d61e","rev":"f8131946d61e"}
```

也就是说**桌面端登记了我们这个插件的客户端 bundle 并跟踪它的 revision**。

**而且 rev 会真的变**（2026-11-30 实测）：重建 `client.js` 之后 3 秒内再读，从
`f8131946d61e` 变成了 `98c711123f59`。

这不再是"机制应该会工作"，而是**看着它工作了一次**。客户端侧的每一项修复，都会以这个方式到达桌面端。

**但它只轮询客户端 bundle**（`packages/client/hmr/src/index.ts` 的注释写明 "stat-polls every graph
row's **client** bundle"），`lib/index.js` 这一半**不在它的监视范围内**。所以：

| 改了 | 是否立即生效 |
|---|---|
| `client.js`（卡片渲染、样式、键盘） | ✅ 被 `client-hmr` 轮询重建 |
| `lib/index.js`（host 半：前像、比对、`find`、删除、重命名） | ❌ **要重启 DSH 进程** |

本机桌面端进程从 11/27 起没重启过，所以它跑的是**那时加载进内存的 host 半**，磁盘上的文件已经
是新的、内存里的不是。**验证 `MATCH` 只覆盖客户端 bundle** —— 它不能证明 host 半也是新的。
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

## 卡片在哪儿：在正文里，排在宿主那一行之上

装好插件后，卡片**渲染在对话正文里**，插在宿主那张「已编辑 N 个文件 · +1 -1」的**上方**。
宿主那一行是 DSH 自己的组件（`ui-deliverables` 的 `ChangedFiles`），插件不能替换它，但可以排在
它前面：`conversation.chat.turnTail` 是 **list** slot，宿主用默认 `order: 0`，插件用 `order: -10`。

| 问题 | 结论 |
|---|---|
| 能不能替换宿主那张卡 | 不能。list slot 只能追加 |
| 能不能排到它前面 | **能**，`order` 为负即可 |
| 能不能拿到本轮的差异 | **能**，见下 |

### 从 turnTail 读本轮的工具结果

`useChat(st => st).locations.getTurn(turn)` 返回的节点里，工具结果**不是平铺的**，而是藏在一个
`tool-call` 节点里：

```
{ kind: "tool-call",
  rootKeys: ["kind","seq","time","callId","call","callTime","content","isError"],
  rootKind: "tool-result" }
```

`root` 就是 `tool-result`，`meta` 可达。**这一条我错了好几轮**：按平铺遍历只看到
`system-prompt` / `user` / `turn-process` / `context`，就断定"拿不到"，而它就下移了一层。

找到这个入口之后，一条命令改多个文件才能画出多张卡（见下文「多文件」一节）。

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

**2026-11-30 逐行核对过源码**，不只是按截图推断：

| 界面上的文字 | 宿主源码 |
|---|---|
| `探索未至之境` | `ui-conversation/src/client/locales.ts:70` — `'hero.headline'` |
| `上下文注入` | `ui-chat/src/client/locale.ts:39` — `'message.contextInjection'` |
| `已编辑 {count} 个文件` | `ui-deliverables/src/client/locales.ts:41` — `'changes.title'` |

也顺便确认了**为什么插件动不了它们**：`EmptyHero.tsx` 里 headline 是直接渲染的
（`<span>{t('hero.headline')}</span>`），**没有走 slot**。而同一区域里确实有三个 `single` 型槽位
（`conversation.hero.brand.mark` / `.workspace` / `.agentPreset`）——`single` 意味着可替换，
但它们控制的是品牌标记与工作区行，不是那句标题。

**核实过一遍**：页面上「上下文注入」那一行的类是 `_title_luwio_79` / `_row_luwio_16`（CSS Modules 哈希），
而本插件的类名一律是 `dsw-diffs-*`。所以那一行确实不是插件的。

**插件自己那点噪音也清掉了**：侧边栏底部的 `对比 0` 原本无条件渲染，等于常驻一个「插件什么都没做」的
标签。现在没有对比记录时整个按钮不出现（`dsw-diffs-btn` 计数为 0），有记录时才显示 `对比 1`。

## 卡片 vs 官网：并排截图看过的差异

2026-11-30 把两者放进同一张工作台对比（`docs/evidence/cmp-site.png` 与 `cmp-card.png`）：

| 项 | 官网 compare | 插件卡片 |
|---|---|---|
| 并排双栏 | ✅ | ✅ |
| 双列行号 | ✅ | ✅ |
| 语法高亮 | ✅ | ✅ |
| 增删红绿底 | ✅ 较饱和 | ✅ **较淡** |
| 改动标尺 | ✅ 右侧 | ✅ 左侧窄条 |
| 折叠未改动 | ✅ | ✅ |
| 底部统计 | ✅ | ✅ |

**结构一致，差异只在视觉浓度** —— 卡片刻意更淡：它嵌在对话流里，抢眼会盖过 agent 的文字。
这不是"没做到"，是取舍。

### Word 是例外：这里差的是实质

同一个对比做在 `.docx` 上，差距就明显了（`docs/evidence/cmp-site-word.png`）：

| 项 | 官网 `docx-flow` | 插件卡片 |
|---|---|---|
| 段落级左右对照 | ✅ 完整段落 | ❌ 只有改动行 |
| 分类统计 | ✅ 新增 2 / 删除 2 / **移动 1** | ❌ 只有 `+1 -1` |
| 段落内词级高亮 | ✅ `30` 红底、`45` 绿底 | ✅（2026-11-30 补） |
| **移动**标注 | ✅ 紫色整段 | ❌ |

**代码文件看不出这个差距，Word 一看就见。** 卡片的段落信息在 `diff-tool` 转成 `lines` 时被压平了
（详见「Word 卡片和官网的真实差距」一节），补它要同时改协议和渲染。

所以「和官网差太多」这句话，**对代码成立、对文档不成立** —— 这是这轮最重要的结论。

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

### 具体是"两份 React"，位置已定位到行

在编译产物里可以直接看出来：

| 代码 | 取 React 的方式 | 拿到的是 |
|---|---|---|
| 插件自己的代码 | `var React4 = require2("react")` | **宿主的** |
| 官网组件 | `var React3 = __toESM(require_react(), 1)` | **打包进来的**（`node_modules/.pnpm/react@19.3.1/.../react.development.js` 整份在 bundle 里） |

所以不是"挂载姿势不对"，是官网组件的 hook 从一开始就绑在另一份 React 上，dispatcher 永远是 null。

**试过并失败的第四条：共享 dispatcher。**

打包进来的是 React 19.3.1 的 **development** 构建，它的 dispatcher 挂在
`__CLIENT_INTERNALS_DO_NOT_USE_OR_WARN_USERS_THEY_CANNOT_UPGRADE` 上；思路是把官网组件那份的这个
键指向宿主的同一个对象。为此给 `hunk-view` 加了一个 `VIEW_REACT` 导出，让插件能拿到那一份实例。

**实测结果：宿主的 React 根本没有这个键**（`hostHasKey: false`）——
它是生产构建，内部结构与开发构建不同，两者无法对上。这不是实现问题，是两个构建产物不兼容。

所以这条也关了：**只要 bundle 内打包的是 development React 而宿主是 production React，
dispatcher 就无法共享**。可行的方向只剩两个——改 DSH 加载器，或让打包时用宿主的 React 解析。

### 第五条也评估过：把官网组件改成纯函数

`RichHunkView` 336 行里有 6 处 hook，用途是**标尺视野**（`useRef` + `useState` + 滚动监听）和
**`n` / `p` 键跳转**（`useEffect` 绑键盘）。这些都需要真实 DOM 与事件，**纯函数做不了**。

而插件目前**完全没有这两项能力**（`client.ts` 里 `onScroll`/`keydown` 一次都没有）。也就是说：
复用官网视图本可以带来**功能升级**，不是只有外观。

代价：把官网组件改成无 hook 的纯函数，等于把这些能力从**官网本身**也删掉。那不是「一套渲染」，
是「一套降级」。所以这条路不取。

### 一个槽位不存在，不该让后面的全部失效

五个 `ctx.slots.inject` 过去是**裸调用**。宿主若没有其中某个槽位（桌面端和 Web 端不是同一个构建），
`inject` 抛出就会中断 `apply`，**其后的所有注册都不执行** —— 包括 `conversation.chat.turnTail`，
而卡片正是画在那里。一个可选的座位缺席，不该赔上卡片本身。

现在每个座位都经过 `seat(name, fn)`，单独捕获，并把失败原因写到 `globalThis.__diffsSeatError`。
实测：让第二个座位抛错，第三个仍然被尝试（三个全部到达）；正常路径上 `__diffsSeatError` 为 null。

**但这个假设已排除**：用 `cordis_inspect_query` 读桌面端（0.2.2）的槽位目录，五个座位**全部在册且
`active: true`**：

| 槽位 | 桌面端占用者 |
|---|---|
| `shell.overlay` | `diffs-pending`（order 40） |
| `sidebar.footer.action` | `diffs-changes`（order 5） |
| `conversation.chat.turnTail` | `diffs-turn-tail`（order -10） |

也就是说：**桌面端的插件注册完全正常**，不存在"某个座位缺失导致后续中断"。`seat()` 作为防御保留，
但它不是桌面端空白的原因。

### 样式表不再依赖 `ctx.effect`

卡片样式过去是在 `ctx.effect(...)` 里安装的。**如果宿主上下文的 `effect` 缺失或抛错，卡片就会
渲染出没有任何 CSS 的裸 DOM** —— 对读者来说，那和「空卡片」没有区别。

现在样式**无条件先装**，`ctx.effect` 只负责在卸载时移除。`ensureStyle` 也做成了幂等的（按
`style[data-plugin]` 查找），否则每次调用都会追加一份 —— 实测去掉查找后同一页面出现 123 个
`<style>` 标签。

> 排查时注意：`document.querySelectorAll('style[data-plugin]')` 会把**整个页面所有插件**的样式都数进来
> （本机 123 个，其中 `@diffs/dsh-plugin` 只占 1 个）。按 `data-plugin` 的值分组才看得出自己的数量。

### 视野窗口与 `n` / `p` 跳转（2026-11-30 已补上）

官网视图有两项卡片原本没有的能力，现在都有了：

| 能力 | 实现 | 实测 |
|---|---|---|
| **标尺视野窗口** | 监听 `.dsw-diffs-body` 滚动，在标尺上画半透明色带（按可视比例） | 120 行全改：`top: 0%`、`height: 22.9%`（559/2439） |
| **`n` / `p` 跳转** | `window` 上监听 keydown，在 `[data-change]` 行之间移动 | 起始 `scrollTop 0` → 按 n `18.5` → 按 p `0` |

**为什么监听 `window` 而不是卡片**：卡片正文是 `div`，默认不可聚焦；绑定在它上面时，除非读者正好点中它，
按键永远不触发。守卫会跳过 `INPUT` / `TEXTAREA` / `contentEditable`，所以聊天输入框里打 `n` 不受影响 ——
**这也是验证时最容易被这个功能"看起来没生效"骗到的地方**：输入框有焦点时按键是被正确忽略的。

**中文输入法拼字时不会误触发**（2026-11-30 补）：拼音的 `n`（你、年、能…）和 `p`（跑、批…）
都是常用首字母，而 guard 只看了 `INPUT` / `TEXTAREA` / `contentEditable` —— 焦点不在输入框时
（比如刚点过卡片）按 `n` 会把卡片滚走。现在同时检查 `event.isComposing` 与 `keyCode === 229`
（部分 macOS 输入法只发后者）。实测：组合状态下的 `n` **不动**（`scrollTop 0`），普通 `n` 正常跳到 18.5。

**一张卡还是多张卡**：`window` 级监听意味着页面上每张卡都会响应同一次按键。实测一页两张卡时按一次 `n`，
**两张同时滚动**到 18.5。现在按指针所在的那张卡生效；页面上只有一张卡时不需要悬停。

**数卡要数正文里的**（2026-11-30 补）：折叠区的工具视图会画同一份比对，所以 `[data-testid="diffs-card"]`
在读者只看到一张卡时返回 **2** —— 实测正是如此（`all: 2, inTail: 1`）。第一版按 `cards > 1` 判断，
于是在「其实只有一张可见卡」的页面上拒绝响应按键。现在只数
`[data-testid="diffs-turn-tail"] [data-testid="diffs-card"]`。

### 曾经以为「卡在测试约束上」

试过在 `TwoPane` 里加 `useRef` + `useState` + 滚动监听，给标尺画一个半透明窗口（官网有、卡片没有）。
构建通过，但**三个既有测试立刻失败**：

测试用一个假的 `h()` 把组件树摊平，遇到函数类型的组件就直接 `n.type(n.props)` 调用 ——
**那是在 React 之外**。任何 hook 在这里都抛错，而测试的 `try/catch` 把子树整个丢掉，
于是断言看到的是一个没有列的卡片。

**当时的结论是「组件在测试里渲染不了」，这个结论是错的。** 真正的原因是测试的 `fakeReact` 只实现了
`useState`/`useMemo`/`useEffect`，**缺 `useRef`**：hook 调用抛错，测试的 `try/catch` 把子树整个丢掉，
断言于是看到一张没有列的卡片。

补上 `useRef`（以及 `useCallback` / `useContext`）之后，两个功能都顺利落地，30 个测试全绿。
**差一个桩函数，被我记成了架构限制。**

**已经排除的**：改 `external: ["react"]` / jsx-runtime 走宿主 / 各种 shim —— 三种都会让 55 个客户端
入口全部 import 失败，应用起不来（见上表）。

**现在插件里复用的官网代码**（这些是纯函数/常量，不涉及 React 运行时）：
`highlight.ts`（语法高亮）、`token-colours.ts`（配色）、`diff-metrics.ts`（行度量）、
`ruler-marks.ts`（标尺位置计算）。

### 给 DSH 上游：要做到「一套渲染」，缺的是什么

结论不是「不可能」，而是**三件事互斥**，宿主没给插件同时满足它们的出口：

| 插件想做的 | 后果 |
|---|---|
| `external: ["react"]` | IIFE 格式下 esbuild 生成对 `globalThis.React` 的引用，**宿主不设这个全局** |
| 把 React 打进 bundle | 得到**第二份** React，官网组件的 hook 绑在它上面，`useContext` 永远是 null |
| 用 factory 的 `require("react")` | 它只在**运行时**存在，而 IIFE 的 import 在**模块求值期**就绑定了 |

宿主这边的机制是齐的 —— `packages/client/web/src/seed.ts` 明确把
`'react'`、`'react/jsx-runtime'`、`'react-dom'`、`'react-dom/client'` 放进 `staticModules`，
由 `moduleLoader.create({ staticModules })` 交给插件的 `factory(require)`。

**缺的是「让 IIFE 在求值期拿到 factory 的 require」。** 可行的两个改法：

1. **宿主方**：在调用 `factory` 之前，把 `staticModules` 里那四个 React 词条也挂到
   `globalThis`（如 `__DSH_MODULES__`），并让 esbuild 的 external 指向它 ——
   插件侧只需 `external: ["react"]` + 一个小 banner 把 `globalThis.React` 赋值一次。

   **2026-11-30 复核**：这一条**插件侧自己做不到**。在 bundle 里量过位置——

   | 位置 | 字节偏移 |
   |---|---|
   | 官网组件的 React 绑定 `__toESM(require_react())` | **77 933** |
   | `__ModuleLoader__.load({…})` 调用 | **276 105** |

   官网组件的 React 在**加载器被调用之前**就已经绑定完了。`banner` 注入确实可用（试过），
   但它在同一时机执行——那时 `factory(require)` 还没跑，宿主 React 还不存在。
   所以必须由**宿主**先把 React 放到全局，插件侧才有东西可绑。
2. **插件方**：放弃 IIFE，改用 `format: "esm"` 并在 factory 里 `await import()`；
   这需要宿主的加载器接受 ESM bundle。

两条都要动一遍加载器，**不是这个插件能单方面解决的**。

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

### 通过它加载插件的 host 半（能做）

`process.getBuiltinModule('module').createRequire(...)` 拿到 `require`，就可以在那个进程里**真正
加载插件并看它导出了什么**：

```json
{ "name": "diffs", "inject": ["tools","commands"],
  "exports": ["Config","DEFAULT_LOCAL_URL","DIFF_TOOL_NAME", …] }
```

并且能读到文件本身：

```
version 0.2.0 | hasPreStep true | hasCopyCheck true | hasShell true
mtime   2026-11-29T15:47:40Z
```

**结论：桌面端加载的 host 半就是最新的构建**（md5 与仓库里的 `lib/index.js` 完全相同）。

而且它在那个进程里**真的能跑**。用同一个 `require` 调 `createDiffTool()` 并执行一次比对：

```json
{ "ok": true, "hasPortable": true,
  "head": "{\"schema\":\"diffs.work/portable@1\",\"kind\":\"binary\",
           \"summary\":\"2 insertion(s) / 2 deletion(s) across 1 part(s)\"}" }
```

也就是说：桌面端里**插件可加载、工具可执行、载荷能产出**。这三件此前都是"应该"，现在是实测。

**2026-11-30 复核**：桌面端进程里的 `client.js` 含今天新增的全部能力 —— `dsw-ruler-window`（标尺视野）、
`isComposing`（输入法守卫）、`data-change`（跳转锚点）三项都在，构建戳 `20261129220621` 与本地一致。
**桌面端跑的就是最新代码**，不存在"改了没生效"。

主进程没有暴露窗口/webContents 引用（`globalThis` 上搜 `window|browser|webContents|electron` 为空），
所以无法从外部触发一次渲染。

**CDP 的 Target 域也试过，同样到不了渲染进程**（2026-11-30）：

| 方法 | 结果 |
|---|---|
| `Schema.getDomains` | ok |
| `Target.setDiscoverTargets` | ok（接受调用） |
| `Target.getTargets` | **Method not found** |
| 监听 `Target.targetCreated` 3 秒 | **发现 0 个 target** |

「接受方法」不等于「有东西可发现」——这个端点只服务于主进程。**想从外部驱动一次真实渲染，这条路是封死的。**

### `fromChat` 路径依赖的每个 API，在 0.2.2 上逐个核对过

从 0.2.2-rc.5 的官方类型（`dsh-client-ui-chat` + `dsh-client-ui-conversation`）读到：

| 依赖 | 0.2.2 上的形态 | 结论 |
|---|---|---|
| `useChat` | `standardProps` 里有 `useChat: UseChat` | ✅ |
| `locations.getTurn` | `getTurn(turn: number): readonly string[]` | ✅ 签名与 0.1.6 一致 |
| `tool-call` 节点 | `readonly root: ToolCallBlock` | ✅ |
| 结果节点 | `interface ToolResultNode { kind: 'tool-result'; callId: string; … }` | ✅ |
| **载荷** | **`meta?: unknown`** | ✅ **可达** |

也就是说：**`fromChat` 这条读法在两个版本上都成立**，桌面端不是因为没有这些 API 而空白。

### 时间线：用户看到的那张空卡片，已经是历史状态

| 时间 | 事件 |
|---|---|
| 11/27 15:59 | 桌面端进程启动 |
| **11/27 20:50** | **用户发截图（七张卡全是「两版内容一致」）** |
| 11/28 11:55 | `f66431b`：`EditCard` 开始读 `meta` |
| 11/29 22:54 | 桌面端 `client.js` 的当前文件时间 |

用户截图时，`EditCard` **还不读 `meta`** —— 它只从 `old_string`/`new_string` 推导，而文档编辑没有这两个参数，
于是每张卡都是空的。**这正是那张图的样子。**

而客户端 bundle 是 `client-hmr` 每 500ms 轮询的。桌面端现在的 `client.js`（11/29 22:54）已经包含读 `meta` 的逻辑
（实测 `readsMetaFirst: true`）。

**所以「一直空」描述的是 11/27 那一刻**，不是现在。如果现在打开桌面端改一个文件，卡片应当出现。

### 那张图上的三个现象，是同一个原因

用户截图里能看到三处异常：标题是 `edit`、「两版内容一致」、`+0 -0`。它们不是三个 bug：

| 现象 | 触发条件 |
|---|---|
| 标题显示 `edit` | `EditCard` 的兜底 `baseName(file) || "edit"` —— **没有 `meta` 时**才走 |
| 「两版内容一致」 | 兜底路径从参数推导，文档编辑没有文本参数 |
| `+0 -0` | 同上 |

**只要 `meta` 在，这三样都不会发生**：有 `meta` 就直接交给 `DiffCard`，读的是文件名和真实的行。

也就是说 11/27 那张图只有一个根因 —— **host 半当时没把载荷写进 `meta`** —— 而 `f66431b`（11/28）让客户端开始读它。

### `meta` 的写出条件，以及一个被排除的怀疑

`presentationMeta` 只在 **`inner.output !== undefined`** 时才被挂上（`cards.ts` 的 `shadow`）。
「桌面端的 `bash` 也许没有 `output`，所以永远写不出 `meta`」——这个怀疑不成立：同一段代码的注释记着，
**最早给 `bash` 加 `presentationMeta` 时「让每一次 shell 调用都失败了」**，说明 `bash` 确实带 `output`，
否则那时就不会失败。

### 卡片页脚会说「本地视图未运行」

页脚原本无条件显示「在本地视图中打开 ↗」，链接指向 `127.0.0.1:5279`。而那台机器上 5279 **没有服务** ——
读者点进去只看到连接失败，分不清是插件坏了还是没启动。

DockStrip 早就用 `/api/health` 判断过这件事并显示「本地视图未运行」，**页脚却没有问同一个问题**，
同一件事两处说法不同。现在页脚也问，答案是否就把链接换成一行说明：

```
1 处差异 · +1/-1 行 · symbols +1/-1   本地视图未运行 · 需先启动
```

实测：`tag: SPAN, off: true` —— 不再是链接。多卡片场景下两张卡的页脚一致，且**同一 `base` 只探测一次**。

### 实际工作区里最常见的几种文件，逐个验过

`~/WorkBuddy/WorkSpace` 顶层最多的类型是 `.md`(18) / `.py`(10) / `.json`(6) / `.js`(5) / `.html`(5)。
挑没验过的三个测：

| 文件 | 卡片 | 计数 | 语法高亮 |
|---|---|---|---|
| `test.py` | ✅ | `+1 -1` | ✅ 4 处 |
| `test.json` | ✅ | `+1 -1` | ✅ 8 处 |
| `test.html` | ✅ | `+1 -1` | **0** |

HTML 没有着色**不是缺陷**：`highlight.ts` 是**关键字**高亮（227 行，`const`/`class`/`return` 那一套），
HTML 没有关键字可言。卡片本身照常显示 `Hello → Hi`、14 行对照，内容正确。

### 实际使用中的卡片覆盖率（2026-11-30 抽样）

最近 15 个会话逐个解压检查（这台机器上 `v3` 与 `v4` 两种日志格式并存，都要读）：

| 指标 | 数量 |
|---|---|
| 会话 | 15 |
| 有工具调用 | **15** |
| **产出卡片** | **12** |

没产出的 3 个会话里，工具调用都是 `bash`，但 `args.command` 是空的 —— 只读命令（`ls`、`cat`），
**没改文件就不该有卡片**，与「失败的调用不出卡」是同一条规则。

也就是说：**只要真有文件被改，12/12 都出了卡。**

**把时间范围拉开看**（只算 11/27 插件装上之后的会话，抽样 25 个）：25 个都有 `edit`/`write` 调用，
**16 个带卡片**。没带的仍是上面那类只读会话。

这台机器上最大的三个会话（20–24 MB，4758–6810 次工具调用）也看了：有的带 278 张卡、有的 86 张，
而那个 **5629 次调用 0 张卡**的会话是 **11/10–11/13** 的 —— **早于插件存在**，没有卡片才是对的。

**老会话没有卡片、新会话有**，分界线就是插件装上的时间。

### 桌面端确实接管了工具行渲染（最强的一条）

用 `cordis_inspect_query` 读桌面端的 `tool.call.toolview` 占用表，本插件注册了 **7 个 key，全部 `active: true`**：

```
@diffs/dsh-plugin  diff_compare  -1  active
@diffs/dsh-plugin  edit          -1  active
@diffs/dsh-plugin  write         -1  active
@diffs/dsh-plugin  apply_patch   -1  active
@diffs/dsh-plugin  multi_edit    -1  active
@diffs/dsh-plugin  str_replace   -1  active
@diffs/dsh-plugin  bash          -1  active
```

而宿主自带的 `file-mutation-toolview` 对应的 `apply_patch` / `edit` / `write` 三条**都是 `active: false`**——
**说明被本插件成功顶掉了**。

这比"插件被加载"更强：它证明 `apply` 跑完、每个 key 都注册成功、优先级生效。桌面端看到的 `edit` 行，
渲染器就是本插件的卡片。

### 内存里那份 host 半也是完整的

前一轮确认了客户端的热重载。host 半不热重载，所以还差一步：**桌面端进程里实际加载的那份是不是好的**。

从进程自己的 `module._cache` 读出那个模块（不是磁盘文件）：

```
loaded: true
hasApply: true
hasCreateDiffTool: true
exportCount: 11
diffToolName: "diff_compare"
```

导出齐全、`apply` 与 `createDiffTool` 都在。再强制从磁盘旁路加载同一份并实际跑一次比对，返回
`portable@1`（1442 字节）—— **host 半在桌面端能产出载荷**。

### `agent/pre-step` 在 0.2.2 上确实派发

覆盖 agent 的时机是 `agent/pre-step`（`agent/created` 太早，工具包还没注册）。如果 0.2.2 不发这个事件，
**新 agent 就永远不会被覆盖，`meta` 永远写不出来** —— 这会完美解释空白卡片。

直接读 `@deepseek-ai/dsh-agent-loop@0.2.2-rc.5` 的 `lib/index.js`：

```js
const decision = await this.dispatch.waterfall("agent/pre-step", { … })
```

**它派发。** 这个候选也排除了。

桌面端启动日志里也留有插件自己的记录：
`diffs: card coverage installed (0 running agent(s), new agents covered on creation)`
—— 启动时 0 个 agent 是正常的（那时还没有会话），新 agent 靠上面这个事件覆盖。

**仍然没有证明的**：卡片出现在窗口里。工具执行成功是一回事，一轮对话把它的结果交给 turnTail
渲染是另一回事，而后者需要一次真实的编辑对话。

### 桌面端证据链（逐环节实测）

| 环节 | 怎么确认 | 结果 |
|---|---|---|
| 加载的客户端 bundle 是当前构建 | `check-desktop-plugin.mjs` 比构建戳 | `MATCH` |
| bundle 含全部渲染修复 | 在桌面进程里 grep 文件 | `getTurn` / `toDiffs` / `seq:` / `data-ds-dark-theme` / `--dsw-alias-label-primary` 全部存在 |
| 客户端席位已激活且排序正确 | `cordis_inspect_query` → Slots | `diffs-turn-tail` `order: -10`、`active: true`，排在宿主 `ui-deliverables` 之前 |
| host 半是当前构建 | md5 对比 | 与仓库 `lib/index.js` 相同（`6f97be62…`） |
| host 半能执行并产出载荷 | 在桌面进程里调 `createDiffTool().execute()` | 返回 `diffs.work/portable@1`，`2 insertion(s) / 2 deletion(s)` |
| 工具包装逻辑在构建里 | grep | `WATCHED_FILE` / `WATCHED_SHELL` / `agent/pre-step` / `presentationMeta` 全部存在 |

**六个环节全部实测通过。** 唯一没有观测的是第七个：一轮对话真的把载荷交给 turnTail 并画出来。
那需要一次真实的编辑对话，工具调用成功不等于对话渲染成功。

注意 `inject` 读出来是 `["tools","commands"]`，而源码写的是 `['tools','commands','agents','jobs']` ——
这是加载时的投影，**不是版本差异**。差一点据此判断"桌面端是旧版"，靠 md5 对比才排除。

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

## 一条命令改多个文件，画多张卡（已解决）

`cd dv && sed -i … m1.ts && sed -i … m2.ts` 现在画出**两张**卡，各 `+1/-1`。

**改代码又改文档也成立**（2026-11-30 复验）：一条命令同时改 `m1.ts` 和 `w.docx`，画出两张卡，
`w.docx` `+1/-1`、`m1.ts` `+1/-1` —— 文本和二进制两条比对路径可以在同一条结果里并存。

**关键入口**：`turnTail` 里调 `useChat(st => st)`，`locations.getTurn(turn)` 返回的节点中，
工具结果藏在 `tool-call` 节点的 `root` 字段（`root.kind === "tool-result"`）。逐个 `root` 交给
`toDiffs()` 拆分 `meta.files`，每个文件一张卡。

**之前失败的三次**（都实测过，别再走）：

| 尝试 | 为什么不行 |
|---|---|
| 卡片渲染时的 `props.block` | `turnTail` 渲染卡片传的是存好的 record，没有 `block` |
| 在 `EditCard` 的 effect 里记录 | `EditCard` 在折叠区里，默认不挂载 |
| 从 `state.records` 取 | 页面级共享，`parseResult` 只存了第一个文件 |

**为什么早期判断"拿不到"是错的**：按平铺遍历 `getTurn` 只看到 `system-prompt` / `user` /
`turn-process` / `context`，工具结果下移了一层没看见。教训：**判断节点里有没有某样东西，要把节点
的全部键名打出来**，而不是看它像不像。

另外两个必须处理的细节：还没比对完的记录（`pending`）不画，否则多一张 `+0 -0` 的杂卡；
无新增/删除/修改的比对也不画。

## 卡片归属：用 (会话, 轮次)，两个宿主都成立

这张卡属于哪一轮，靠两个东西判断，**不是启发式**：

| 宿主 | `ownerProps` 声明的字段 | `standardProps` | 归属键 |
|---|---|---|---|
| 0.1.6 | `{ turn, seq, sessionId, … }` | 含 `sessionId` | `sessionId` |
| 0.2.2 | `{ turn, seq, openFile }` | **同样含 `sessionId`** | `sessionId`，取不到时回退 `seq` |

**2026-11-30 更正**：之前写「0.2.2 不传 sessionId」是不完整的。用 `cordis_inspect_query` 读桌面端
（0.2.2-rc.5）的 slot 目录，`standardProps` 列表里明确有 `sessionId: SessionId` —— 它与
`ownerProps` 是**两套独立注入的 props**。`ownerProps` 只声明这个 seat 自己关心的 owner 数据
（`turn` / `seq` / `openFile`），不代表组件拿不到 `standardProps`。

所以 `seq` 回退是**保险**，不是必需品；这也解释了为什么删掉它在 Web 端毫无影响。

`seq` 是 `closing.finalNode.seq`，两版都有、每轮唯一。

**这段走了很多弯路，记下来免得重犯**：我一度断言"这个 seat 拿不到会话身份"，并为此试了六种判据
（`turn` 号、时间窗口、`seq`、单调水位、文件名去重、每个 tail 实例独立 key），全部失败。真相是
`sessionId` **一直是标准 prop**，只是我自己的 TS 签名只声明了 `{ turn }`，从没读过它。

**教训**：怀疑某个信息拿不到时，先把实际的 props 打出来；不要用自己的类型声明当事实。

现在的实现还从 `useChat` 直接读本轮工具结果（见上节），所以归属与内容都来自快照，而不是页面级的
共享 store —— store 只作回退。

## 健壮性：契约承诺逐条实测过

代码里有几处「绝不抛」的承诺，是插件装坏了也不该拖垮宿主的底线。逐条验过：

| 承诺 | 怎么验的 | 结果 |
|---|---|---|
| `apply` 永不抛错 | `apply(undefined)` + 每个方法都抛错的 ctx | ✅（曾**违反**，已修 + 有测试） |
| 读不懂的载荷不能拖垮对话行 | 11 种畸形输入（`null`、`meta.files` 非数组、`content` 是数字…）喂给 `toDiff` | ✅ 全部安全返回 |
| 测试失败也不留垃圾 | 故意让测试失败，看 `test/` 下有没有残留 | ✅ 0 个 |

第一条是真的发现过问题：`apply(undefined)` 抛了 `TypeError`，因为可选链只守住了 `ctx.logger`、没守住 `ctx`。

## Word 卡片和官网的真实差距：段落级 vs 行级

官网的 `docx-flow.tsx` 按**内核的修订列表**（`opc_diff` 的 `revisions`）逐段渲染，能区分
insert / delete / modify / move。插件拿到的是**行**，不是段落。

链路是这样的：内核确实返回 `revisions`，但 `packages/diff-tool/src/index.ts` 在构造 `hunks` 时把它压平了 ——

```ts
lines: opc.revisions.map((r) => ({ kind: "update", text: `${r.old} → ${r.new}` }))
```

**修订语义保住了**（每行是「旧 → 新」），但段落结构、move 的方向、同段内的分段都丢了。

实测一张改了一句话的 Word 卡片：`isDocStyle: true`、6 行对照、内容正确（`30 日 → 45 日`）。
**它读得懂，但它不是官网那种修订视图。**

要真的对齐，得让载荷携带 `revisions` 并在卡片里渲染，而不是把它压成 `lines` —— 那是协议和渲染两处都要动的工作。

## 卡片标题：三条路径都验过

`diff_compare` / `edit` / `bash` 三条路径的标题来源并不相同，逐条在真实页面里读过：

| 路径 | 标题从哪来 | 实测 |
|---|---|---|
| `diff_compare` | 载荷的 `newLabel`（**它没有 `path`，也没有 `name`**） | `合同.docx` ✅ |
| `edit` | 宿主给的 `block.args` | `check.ts` ✅ |
| `bash` | host 半写进 `meta` 的 `files[0].path` | `check.ts` ✅ |

**`diff_compare` 那条查了五轮**，原因很简单也很蠢：我一直在找一个不存在的字段。载荷里只有
`oldLabel` / `newLabel`，而每一版回退都在读 `path` 或 `name`。最后是靠**走 React fiber 读组件 props、
把载荷原样打出来**才看到的 —— 四轮改代码不如一次读数据。

## 已知边界（不打算含糊）

- **PDF 只比文本层**：扫描件（没有文字层）报「某页没有文本层」，不会假装比过。
- **`bash` 看见的是命令文本里点名的文件或目录**。`find <dir> -exec …` 里的目录会被**递归**走进
  （跳过 `node_modules` / `.git`，受 20 000 文件上限约束），实测改 30 个文件出 20 张卡
  （`MAX_CARDS_PER_CALL` 上限），子目录里的文件同样出卡。仍然看不见的：文件名由脚本在运行时
  拼出来的情况（比如 `for f in $(cat list.txt); do sed -i … $f; done` 而 `list.txt` 里的路径没有
  出现在命令文本里）。全量 stat 在 82 000 文件的工作区仍然不可接受。
- **工作区过大时降级**：在超过 20 000 个候选文件的目录里，插件不产出卡片，保留原卡片。
- **登录态截图**：Web 版由 `dsh web` 打印带 token 的 URL，用的是一次性 cookie。
- **一个不可读文件不影响其他文件**（2026-11-30 实测）：目录里放一个 `chmod 000` 的文件，索引仍
  收录它（`stat` 不需要读权限），前像只跳过它一个，其余两个正常保留；命令改了这个不可读文件时
  行为相同。刻意做成「跳过它、不要让整条命令失败」，实测成立。
- **失败的调用不出卡，这是对的**：让 agent 改一个不存在的文件（`edit dv/nonexistent.ts`），
  它报错并**没有创建文件**，本轮 0 张卡片 —— 什么都没改就不该画一张「改了什么」的卡。
  卡片只为真实发生的改动而画。

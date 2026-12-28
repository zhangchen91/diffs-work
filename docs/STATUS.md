# 本机实测状态

每一项都写**实测过什么**，以及**什么时候测的**。

日期：2026-11-27（插件一节更新到 11-30）。11/27 的重点是把「装了就有差异卡片」打通；
11/28–11/30 的重点是让它**在两种宿主、两种主题、多文件、多文件族下都成立**，见下面「11/28–11/30」。
2026-12-19 更新：DSH 插件已升级为**完整审阅面板**、与官网同源渲染，进入发布就绪状态，见下节。

## 2026-12-19：DSH 插件发布就绪 ✅

**结论**：`@diffs/dsh-plugin` 与官网/CLI 同期发布。它不再是「对话里一张卡片」，而是移植了
`dsh-diff-approval` 的**完整审阅面板**（待处理列表、逐块/逐文件/批量 保留·退回、Undo/Redo、
评论与 agent 对话、VCS 导入、悬浮/停靠、搜索、分屏、快捷键、设置），删除了重复的自有实现；
唯一保留的自有部分是 `diff_compare` 工具、`/diff-*` 命令，以及多格式对话卡片。

| 实测项 | 结果 |
|---|---|
| `dsh web` 全量 case | `test-cases/` 的 **270 对** before/after 全部在 Pending changes 中渲染，0 报错、0 深色污染 |
| 渲染与官网同源 | code/markdown 走 Rust kernel 的 `sem_diff` + 官网 `DiffPane`；Office/PDF 走官网 family 视图；语法色/语义标签/左右对齐一致 |
| 浅色/深色主题 | 主题桥接 `body[data-ds-dark-theme]` → `html.theme-paper`，两套主题都清晰；18 处浅色覆盖全部限定在 `theme-paper` 下 |
| 四项统计规则 | 列表徽章与详情统一为 `+增 / -删 / ~改 / ↷移`，PDF 用同一 `diffPdf` 计算 |
| 测试 | `pnpm --filter @diffs/dsh-plugin test` **15/15** 通过；构建通过 |

证据截图：`docs/evidence/dsh-pending-scoped.png`、`docs/evidence/dsh-web-word-card.png`；
本机验证页由 `scripts/build-verify-fixture.mjs` 生成。安装与契约见 `plugins/dsh/README.md`
与 docs 站的 `integrate/deepseek-harness` 页。

## 本轮新增：DSH 插件在 Web 版里渲染差异卡片 ✅

**结论**：装好插件后，agent 改文件时对话里直接出现 diffs.work 的差异卡片，不需要调用任何命令。
证据：`docs/evidence/dsh-web-word-card.png` —— agent 用 `bash` + python 改了一份 `.docx`，
卡片并排显示旧版「45 日」→ 新版「30 日」，底部 `1 insertion(s) / 1 deletion(s) across 1 part(s)`。

实现与踩过的坑写在 `docs/dsh-plugin-cards.md`，要点：

| 发现 | 说明 |
|---|---|
| 卡片内容只能来自 `presentationMeta` | 它在注册表构造 `tool/result` 时被调用，外部插件无法事后追加 |
| `get(name, scope)` 的 scope 是 **agent 对象本身** | 不带 scope 的 `get()` 读调用者自己那一层，插件层没有工具 → 永远「0 tools」 |
| 覆盖时机在 `agent/pre-step` | `agent/created` 时工具包还没注册 |
| `presentationMeta` 不能返回 `undefined` | 会让整次工具调用 `INVALID_TOOL_OUTPUT` |
| 文档不走 `edit` | 实测改一句 `.docx` 用了 11 次 `bash`、0 次 `edit`，所以 `bash` 也必须覆盖 |

## 11/28–11/30：插件在真实条件下才暴露的问题

11/27 能出卡片，不代表卡片是对的。这三天补的是「真实使用时会遇到、但之前没测过」的情况，
每一条都在 Web 版里复现过，修完再复现一次确认。

| 问题 | 现象 | 修法 |
|---|---|---|
| 0.2.2 不传 `sessionId` | 桌面端（0.2.2-rc.5）卡片**永不显示**；Web 端（0.1.6）却正常 | 归属回退到 `seq`；有官方类型为证 |
| 多文件只画一个 | `sed … a.ts && sed … b.ts` 只出 `a.ts` | 从 `tool-call` 节点的 `root` 读全部 `meta.files` |
| 空卡片混入 | 同一文件既有 `+0 -0` 又有 `+1 -1`，两张都画 | 无变化的比对不画 |
| 备份文件出卡 | `cp x.docx x.before.docx` 多一张 | 命令创建的副本若与某前像逐字节相同，跳过 |
| `cd dir && sed` 无卡片 | 前像预算被工作区里无关文件吃满 | 命令点名的文件优先入前像 |
| `sed` 表达式当路径 | `s/1\.06/2.01/` 产生 `/1`、`.06/2.01` 等伪路径 | 抓路径前先剥离替换表达式 |
| 正文在浅色主题不可读 | 普通文字 `rgb(230,232,238)` 压在白底上 | 改用宿主的 `--dsw-alias-label-primary` |
| 深色主题语法色不可读 | 关键字深蓝压在深色面板上 | 给语法色加 `body[data-ds-dark-theme]` 覆盖 |

**一个反复出现的方法错误**，写在这里当警告：卡片读的 `--dsw-*` 变量里有 **14 个在宿主中根本不存在**，
所以每次"改名"其实都只是在改回退值。**用宿主变量前先查它存不存在。**

## 本轮重新跑过

| 能力 | 怎么跑 | 结果 |
|---|---|---|
| DSH 插件类型检查 | `tsc --noEmit -p plugins/dsh` | 无错误（本轮修掉 40+ 处隐式 any、`DiffRow`/`DiffPayload` 与实现不一致） |
| DSH 插件单测 | `node --test plugins/dsh/test/*.test.mjs` | **27 例**全绿（11/30） |
| 六族卡片载荷 | `node scripts/inspect-session-cards.mjs <session>` | code / markdown / docx / xlsx / pptx 均产出 `diffs.work/portable@1`；pdf 为降级提示 |

## 本轮逐条核过的对外宣称

| 条目 | 实测结果 |
|---|---|
| git difftool | ✅ 真的拉起：`git difftool --tool=diffs` 输出 pair URL，浏览器打开后显示 `+1/−1`，见 `docs/evidence/A5-git-difftool.png` |
| MCP 往返 | ✅ `initialize → tools/list → tools/call` 全通，返回 portable@1 |
| Claude Code hook | ✅ 实测：改 TS 打印 `+1/-1`；改 `.docx` 打印 `1 insertion(s)/1 deletion(s)` 与改动段落。此前把 `.docx` 当文本比，打印出一堆 zip 字节，已修（快照与临时副本必须保留扩展名） |
| VS Code 扩展 | ❌ 仓库里没有、市场里也没有；config 页已标 `planned` |
| 浏览器扩展 · 右键比对 | ✅ 选中两段文字右键即可比对 |
| PDF（六族之一） | ✅ 本轮实现 CLI/MCP/插件的真比对（`+1 -1 ~1 >1`，与 `expected.json` 一致）。那次 Web 版里 agent 改 `.pdf` 只追加了注释、文本层未变，当时出一张 `+0 -0` 的卡；**11/30 起无变化的比对不再画卡**，所以现在这种改动不会有卡片 |
| 浏览器扩展 · GitHub 页内渲染 | ✅ **本轮实现并实测**：commit / compare / PR-files 页自动标注，不需要点任何东西。真实 commit `4cd3d3a` 上出现 63 处词级标记，见 `docs/evidence/A6-github-inline.png` |
| config 页 MCP 重复 | ✅ 只剩 MCP 专区一条 |
| 「diff_summary」 | ❌ **不存在这个工具**，`tools/list` 只返回 `diff_compare`；中英文文案已删 |
| 「可分享的对比视图」 | ❌ 官网 compare 页不读 `pair` 参数、也不做持久化；文案改成「结果留在本机标签页」 |

## 未完成（代码里没有，或没验证通过）

| 项 | 为什么 |
|---|---|
| ~~`bash` 改 `find -exec` 等未点名路径的文件~~ | **已支持 `find <dir>`**：命令里的目录现在会进前像索引，且该目录下的文件优先占用前像预算。实测 `find dv -name 'f*.ts' -exec perl -pi …` 改 30 个文件 → 20 张卡片（上限 `MAX_CARDS_PER_CALL`）。仍然不支持的：文件名完全由脚本在运行时拼出来的情况 |
| Claude Code 的「mods / 插件」形态 | Claude Code 只提供 hook 这一个扩展点，没有可注册 UI 的 API；能做的是「终端里直接看到差异」，不是「对话卡片」。配置见 `docs/claude-code.md` |
| `movedWithEdit` | 内核 `MoveBlock` 只带一侧 `text` |
| VS Code 扩展 | 不存在，也没在市场里；`config` 页标 `planned` |
| npm 发布 | `diffs` 属于别人（`synder`），无权限；文案已标注 |
| **桌面端（0.2.2-rc.5）的实际渲染** | 六个环节都已实测：加载的 bundle 是当前构建（`check-desktop-plugin.mjs` 报 `MATCH`）、bundle 里含全部渲染修复、`diffs-turn-tail` 席位 `order: -10` 且排在宿主之前、host 半与仓库 md5 相同、host 半能执行并产出 `portable@1`、工具包装逻辑齐全。**缺的是第七环**：一轮对话真的把载荷交给 turnTail 画出来 —— 那需要一次真实编辑，工具执行成功不等于对话渲染成功。逐环证据见 `docs/dsh-plugin-cards.md`「桌面端证据链」 |
| `turnTail` 里多文件/备份规则的单元测试 | 在裸 Node 进程里 `shellPayload` 返回 null（`compare` 单独跑是好的），差异在前像暂存那一段，只有宿主路径会走到。规则本身在应用内实测过 |

## 容易误会的三点

**1. 相对路径**

`diffs diff a.ts b.ts` 的路径按**进程的 cwd** 解析。在 DSH 里 cwd 是会话的工作目录。

**2. Excel 没有并排开关**

一张工作表本来就是一个网格同时承载新旧两侧，没有「第二个文档」可并排。

**3. 文档站说的「未发布到 npm」是真的**

`npm i @diffs/diff-tool` 会 404；`npx diffs` 装到的是别人的包。
# diffs.work Hermes plugin

把 diffs.work 的**终端 diff**接进 Hermes：agent 拿到一个 `diff_compare` 工具，渲染出来的结果和你在终端里跑 `git diff`（装了 `@diffswork/plugin-git`）**逐字节一致**。因为 Hermes 工具本身就是调那个 git CLI 插件的渲染器——没有第二套渲染、没有浏览器、没有本地服务。

## 效果对齐

`diff_compare` 调用 `plugins/git/lib/bin.js difftool`，走的是同一个 `compareFiles` + `formatForTerminal`：

- 语义 hunk（新增/删除/修改/移动），词级高亮，改的是哪几个字
- 四项统计（增/删/改/移）
- 二进制族给指针，不把几十 MB 塞进工具结果
- `format=json` 返回 `diffs.work/portable@1`，给 agent 精确解析

实测（本机 CLI）：Hermes 工具输出与 `diffs-plugin-git difftool` 输出 `diff` 为空。

## 安装

```bash
# 从仓库链接安装（开发/本地）
ln -s "$PWD/plugins/hermes" ~/.hermes/plugins/diffs-work
hermes plugins enable diffs-work
hermes plugins doctor diffs-work     # OK: 1 tool, 2 hooks
hermes tools list | grep diffs_work  # ✓ enabled
```

新会话起生效。也可把本目录复制到 `~/.hermes/plugins/diffs-work`，或发到 Git 仓库后用
`hermes plugins install <owner>/<repo> --enable`。

## 用法

### 工具 `diff_compare`

```text
old       旧文件路径（与 git_ref 二选一）
new       新文件路径；git_ref 模式下是「要对比 revision 的路径」
git_ref   可选的 git revision（如 HEAD~1），取该文件在旧版本的内容
cwd       git_ref 的工作目录
label     显示名
format    text（默认）| json（portable@1）
context   hunk 上下文行数
color     always | never（默认 never，工具结果里不带 ANSI）
bin       覆盖 git 插件 bin.js 路径（默认 DI 仓库 plugins/git/lib/bin.js）
```

例：比较两个文件、或比较某文件在 `HEAD~1` 与工作区的差异。

### 自动 diff（编辑钩子）

`pre_tool_call` 在 `write_file` / `patch` 改文件前存快照（保留扩展名），`post_tool_call` 在改完后
打印 diffs.work 终端 diff。和 Claude Code 插件是同一套逻辑；钩子失败一律静默，绝不挡住一次工具调用。

## 验证

```bash
node --test plugins/hermes/test/*.test.mjs     # 4/4，含「与 git CLI 输出逐字节一致」
hermes plugins doctor plugins/hermes            # 运行时契约校验
# CLI 直调（对齐效果）：
node plugins/git/lib/bin.js difftool a.txt b.txt --no-color
```

## 边界

- 工具默认不带颜色（工具结果进 agent 对话，ANSI 是噪音）；要颜色传 `color=always`。
- 渲染器路径默认指向本仓库的 `plugins/git/lib/bin.js`；用发布版时设 `DIFFS_WORK_GIT_BIN` 或 `bin` 参数。
- 终端做不到 web 的双栏滚动/点击暂存/图片页面级还原——这里只渲染「能渲染到什么程度就什么程度」。

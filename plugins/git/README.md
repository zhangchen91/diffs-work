# @diffs/plugin-git

把 git 的 diff 在**终端**里渲染出接近 diffs.work web 视图的效果——语义色、移动提示、词级高亮。
**不开浏览器、不起本地服务**。做法借鉴 omnidiff 的 headless 渲染：git 给两个文件，跑同一个
`compareFiles`，把 `portable@1` 结果用 ANSI 压进终端文本。

## 安装

```bash
npm i -g @diffswork/plugin-git
node plugins/git/lib/bin.js config     # 先看会写什么
node plugins/git/lib/bin.js install    # 写全局 git 配置
```

`install` 写的是：

```bash
git config --global diff.external '<bin> external'
git config --global difftool.diffs.cmd '<bin> difftool "$LOCAL" "$REMOTE"'
git config --global diff.tool diffs
git config --global difftool.prompt false
```

之后：

```bash
git diff                       # 纯终端语义渲染（diff.external 生效）
git difftool                   # 同样终端渲染（--tool=diffs）
git log -p --stat              # 每个 commit 的 diff 也走终端渲染
```

`uninstall` 撤销。想临时关掉：`git -c diff.external= diff`。

## 终端能渲染到什么程度

**以语义视图为主**（`semantic.hunks`），行级 diff 为辅——这正是 diffs.work 比普通 `git diff`
强的地方。引擎在时（Rust wasm 可用）：

- **一眼看懂**：
  ```
  ▎ts.ts
    +7  −7  ~2 改  ↔1 移动
    重命名 legacyRound → roundHalfUp
    符号 + parsePrice, roundHalfUp   − parsePrice, legacyRound
  ```
- **移动成组标注**：`◆ 移动 L6-10 → L2-6` + `↳ 6-10 → 2-6`，块内每行 `│`；不再把移动画成
  一堆无来由的删+增
- **改动按 hunk 归类**：`◆ 修改 / ◆ 新增 / ◆ 删除`，而不是一整屏 `@@` 加裸 `+/-`
- **重叠去重**：同一行若在"移动 hunk"和"大 hunk 的上下文"里都出现，只打印一次
- **词级高亮**：`segments.ins/del/same` 在行内分别着色（`30 → 45` 只高亮两个数字）
- **语义色**（omnidiff 同款）：增绿、删红、改黄、移灰；`NO_COLOR` 可关；git pager 是管道也能显色
- **真实路径**：显示仓库里的文件名，不是 git 的 `git-blob-XXXX` 临时路径
- **AST 列级**：`--ast` 时才输出（默认关，太密）

终端做不到 web 的：双栏同步滚动、点击/暂存单行、hover 跳转、图片/PDF 页面级还原、语法主题与
背景带并存——这些要么需要 TUI，要么需要浏览器。这里按"能渲染到什么程度就什么程度"处理。

`--json` 输出完整 `portable@1` 给 agent 精确解析；纯文本走 `--no-color` 便于管道/日志。

## 安全性（借鉴 omnidiff）

- git 的 7/9 参数按 hostile input 处理：只读 old(index 1)/new(index 4)，展示名用 `path`，hash/mode 忽略
- 无论有无差异都退出 0：git 把非零退出当成"外部 diff 崩溃"并中止整个多文件 diff
- 单个文件出错降级为一行 `diffs: could not diff PATH`，不中断

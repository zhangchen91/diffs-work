# Release 0.2.0 — DSH 插件发布就绪

> 本文件是 GitHub Release 的正文草稿。发布步骤见文末「发布清单」。

## 本次发布

**`@diffs/dsh-plugin` 0.2.0** 与官网 / CLI 同期发布。DSH 插件从「对话里一张卡片」升级为
**完整审阅面板**，diff 全部用 diffs.work 自己的引擎和渲染，与官网同源。

### 插件能力

- 移植 `dsh-diff-approval` 的完整审阅工作流：待处理列表、逐块/逐文件/批量 保留·退回、
  Undo/Redo、评论与 agent 对话、Git/SVN/Perforce 导入、悬浮/停靠面板、搜索、分屏、
  快捷键召唤、设置；重复的自有实现已删除。
- 保留 diffs.work 独有的 `diff_compare` 工具、`/diff-open` `/diff-last` 命令，以及多格式对话卡片。
- diff 渲染与官网同源：code/markdown 走 Rust kernel 的 `sem_diff` + 官网 `DiffPane`；
  Word/Excel/PPT/PDF 走官网 family 视图；语法色、语义标签（增/删/改/移）、词级标记、左右对齐一致。
- 浅色/深色主题都清晰；四项统计（增/删/改/移）在列表徽章与详情统一。

### 实测

- `dsh web` 全量验证 `test-cases/` 的 **270 对** before/after case：0 报错、0 深色污染。
- 插件测试 **15/15** 通过；全量 `pnpm build` 通过。
- 全量 `pnpm test` **93/93 通过**：修了 `families.test.mjs` 的 `rust.before.rs`→`ts.before.ts` 引用，
  并把 `test:ui` 的过时断言对齐当前官网视图（默认 `pierre-split` 双栏、mode 按钮已移除、
  Word 用 `docx-view`、引擎首屏预载是一次性拉取）——测试继续验证真实功能，非弱化。

### 安装

```bash
dsh plugin --profile <name> add @diffs/dsh-plugin
```

## 发布清单（需要主人授权的两步）

0. `npm login` 重做授权（当前 token 401）；然后**一条命令**跑完 build + publish + push：
   ```bash
   bash scripts/publish.sh
   ```
   脚本先校验 npm 鉴权，token 失效会干净退出，不会半发布。
1. （等价手动步骤）`cd plugins/dsh && npm publish`。
2. （等价手动步骤）`git push github main --force --tags`（本地已整理为 2 个提交），然后在 GitHub 新建 Release：
   - tag: `v0.2.0`
   - title: `v0.2.0 — DSH 插件发布就绪`
   - body: 本文件「本次发布」一节
   - 关联 commit: `github/main` HEAD
3. GitHub Packages 页首次发布由 npm publish 自动关联（`@diffs/dsh-plugin`）。

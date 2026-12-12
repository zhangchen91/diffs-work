# @diffs/dsh-plugin

diffs.work for DeepSeek Harness —— 完整的待修改审阅面板，但 diff 用**我们自己的引擎和渲染**。

**状态：ready**，与官网/CLI 同期发布；已用 `dsh web` 全量验证 270 个 before/after case。

本插件与 `dsh-diff-approval` 功能对齐：待处理列表、逐块/逐文件/批量 保留·退回、Undo/Redo、
评论与 agent 对话、Git/SVN/Perforce 导入、悬浮/停靠面板、搜索、分屏、Markdown 预览、快捷键、设置。
凡是重复的能力，我们原先那一套都已删除。在移植来的审阅面板之上，只剩真正属于我们的部分：

| 我们的部分 | 提供什么 |
|---|---|
| `diff_compare` 工具 + `/diff-open`、`/diff-last` | 用我们的引擎比对文件、在本地查看器打开 |
| 对话里的 diff 卡片 | 多格式渲染：代码、Markdown、Word、Excel、PPT、PDF |
| diff 引擎与配色 | 面板的行、词级差异、语法高亮都来自 `diffText` / `charDiff` / `highlight`，和官网同源 |

## 安装

发布后从 npm 安装（推荐）：

```bash
dsh plugin --profile <你的 profile> add @diffs/dsh-plugin
```

从源码构建（本地开发）：

```bash
pnpm build:plugin   # 先构建出 lib/（需先 pnpm build:website 产出样式）
dsh plugin --profile <你的 profile> add link:/path/to/diffs.work/plugins/dsh
```

bundle patch 会自动挂载插件。可选配置：

```yaml
- insert:
    - id: diffs
      name: '@diffs/dsh-plugin'
      config:
        localUrl: http://127.0.0.1:5279
        tool: true
        commands: true
```

| 字段 | 默认 | 说明 |
|---|---|---|
| `localUrl` | `http://127.0.0.1:5279` | 本地视图地址（`diffs local`） |
| `tool` | `true` | 是否注册 `diff_compare` 工具 |
| `commands` | `true` | 是否注册 `/diff-*` 命令 |

## 构建 / 测试

```bash
node scripts/build-dsh-plugin.mjs          # 生成 lib/index.js + lib/client.js
pnpm --filter @diffs/dsh-plugin test       # bundle 与能力冒烟测试
```

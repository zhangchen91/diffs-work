# @diffs/plugin-claude-code

把 Claude Code 的编辑 diff 接进 diffs.work。`docs/claude-code.md` 有完整背景；这里是可独立
安装的插件源码，复用 `core` 的快照与展示逻辑。

## 两种安装形态

1. **插件包（"mods" 形态，推荐）**——`claude-plugin/` 是一个完整的 Claude Code 插件：
   `.claude-plugin/plugin.json` + `hooks/hooks.json`（Pre/PostToolUse）+ `.mcp.json`（`diff_compare`）
   + `skills/diffs-work/SKILL.md` + 自带的 `lib/bin.js`。仓库根 `.claude-plugin/marketplace.json`
   把它登记为 `diffs-work@diffs-work`。

   ```bash
   claude plugin marketplace add "$PWD"                 # 加本地 marketplace
   claude plugin install diffs-work@diffs-work --scope user
   claude plugin details diffs-work@diffs-work          # 1 skill, 2 hooks, 1 MCP
   ```

   安装后每次 `Edit`/`Write`/`MultiEdit` 自动打印 diffs.work 终端 diff，并可用 `diff_compare` MCP
   工具按需比对。`${CLAUDE_PLUGIN_ROOT}` 让路径随安装位置自动解析；`.mcp.json` 里的 `DIFFS_CLI`
   指向仓库 CLI（换机器时改这一行，或用 `claude mcp` 覆盖）。

2. **手动 hook 配置**——下面的 `config` 片段，适合不想装完整插件、只要两个 hook 的情况。

## 原理

Claude Code 只有一个扩展点：hooks（终端没有可注册卡片的 UI 插槽）。所以这个插件是：

- `hook:claude-pre` — `PreToolUse`：改动前把文件复制到 `$TMPDIR/diffs-claude/`，**保留扩展名**。
- `hook:claude-post` — `PostToolUse`：改动后拿快照和当前文件跑 `compareFiles`，用
  `formatForSurface(result, "hook")` 打印在终端。
- `mcp` — `diff_compare` MCP 工具，委托给 `apps/cli` 里同一个 server，不另起一套。

扩展名是身份的一部分：`.txt` 化的 `.docx` 快照会让每次文档编辑打印出 zip 字节。钩子失败一律
静默退出 0，绝不挡住一次工具调用。

## 安装

先看要合并的配置（**不要整份覆盖** `~/.claude/settings.json`，那里 `hooks` 常被别的工具占用）：

```bash
pnpm --filter @diffs/plugin-claude-code build
node plugins/claude-code/lib/bin.js config
```

把输出里的两段 `PreToolUse` / `PostToolUse` 合并进 `~/.claude/settings.json` 的 `hooks`。
`config` 也会打印 `diff_compare` 的 MCP 注册命令和工具声明。

四个工具会触发：`Edit`、`MultiEdit`、`Write`、`NotebookEdit`。

## 和 DSH 插件的区别

DeepSeek Harness 有对话内卡片和侧栏（见 `plugins/dsh`）；Claude Code 只有终端输出，
这是宿主给的边界，不是 diffs.work 少做了什么。两者的比对结果形状完全一致（portable@1）。

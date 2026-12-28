# diffs.work 插件源码库

这里放的是「把某个宿主（git、Claude Code……）的 diff 接进 diffs.work」的插件源码。

## 设计前提

diffs.work **没有动态插件加载器**，也不需要：所有比对只有一个入口
[`compareFiles()`](../packages/diff-tool/src/index.ts)，结果只有一个契约
`diffs.work/portable@1`。所以这里的「插件」不是一个被宿主热加载的模块，而是
**一段薄的源码 + 一份配置说明**：把宿主的 diff 翻译成对 `compareFiles` 的一次调用，
再用同一个 `formatForSurface` 渲染出来。

新增一个插件不会引入第二套 diff 算法——如果某处看起来需要自己解析 diff 文本，那通常是走错路了。

## 布局

```
plugins/
  core/             共享层：插件清单契约、formatForSurface、打开本地视图、快照工具
  git/              git → diffs.work：difftool + GIT_EXTERNAL_DIFF 两种接法
  claude-code/      Claude Code → diffs.work：Pre/PostToolUse hooks + diff_compare MCP
```

`core` 同时偿还了 [docs/agent-integrations.md](../docs/agent-integrations.md) 记的一笔债：
展示层过去每个平台各写一遍（DSH 卡片、Claude 终端）。现在它在 `formatForSurface(result, surface)`
里只有一份，插件只负责选 surface。

## 构建

```bash
node scripts/build-plugins.mjs          # 构建全部插件
node scripts/build-plugins.mjs git      # 只构建 git
npm i -g @diffswork/plugin-git   # 等价（包内脚本）
```

产物是每个插件的 `lib/bin.js`，一个自带依赖的 ESM 可执行文件（和 `apps/cli` 一样，用 esbuild
打包，`@diffs/*` 从 workspace 解析）。Node >= 22。

## 现在能接哪些 diff

| 宿主 | 插件 | 接法 | 效果 |
|---|---|---|---|
| git | [git/](git/README.md) | `diffs-plugin-git difftool $LOCAL $REMOTE` | 打开本地视图；也能作为 `GIT_EXTERNAL_DIFF` |
| Claude Code | [claude-code/](claude-code/README.md) | Pre/PostToolUse hooks + MCP | 每次编辑后在终端看到同一份比对；agent 可用 `diff_compare` |

## 怎么加一个插件

1. 建 `plugins/<name>/`，`package.json` 里声明 bin 和 `build` 脚本（指向 `build-plugins.mjs <name>`）。
2. `src/index.ts` 用 `definePlugin()` 声明清单，导出宿主专用逻辑；**比对只调用 `compareFiles`**。
3. `src/bin.ts` 把宿主参数翻译成 `compareFiles` 调用；展示用 `formatForSurface(result, surface)`。
4. 在 `scripts/build-plugins.mjs` 的 `ALL` 里登记，在 `pnpm-workspace.yaml` 里加 `plugins/*`。
5. 写 `README.md`，说明宿主侧配置怎么装、失败时是否静默。

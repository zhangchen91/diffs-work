# 差异用例

每一类文件一个目录，每个用例一对输入加一份期望。

```
test-cases/
  ts/     01-add-only.ts / 01-add-only.after.ts / 01-add-only.case.json
  rust/   ...
  md/     ...
  excel/  ...
  word/   ...
  ppt/    ...
  pdf/    ...
  all-ops/      综合验收用例（expected.json）
  symbol-graph/ 符号图用输入
```

对标用的基准数据放在仓库根的 `benchmarks/sem-jiff/`，不混进 run-cases。

文件按族放目录：一个用例是 `NN-名字.<ext>`（前）+ `NN-名字.after.<ext>`（后）+ `NN-名字.case.json`（期望）。
站点样例也来自这里：`pnpm sync:examples` 把这些文件发布到 `/examples/` URL。

用例文件（`*.case.json`）说明输入从哪来、期望看到哪些动作：

```json
{
  "name": "改一个常量并删掉一个函数",
  "kind": "ts",
  "before": "before.ts",
  "after": "after.ts",
  "expect": { "ops": ["add", "del", "mod", "move"] }
}
```

`expect.ops` 列的是**必须出现**的动作，不要求穷举。
`expect.notOps` 列的是**不该出现**的动作。

用 `node scripts/run-cases.mjs` 跑全部，`--only word` 只跑一类。

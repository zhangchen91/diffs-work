async function cleanOutDir(config: Config) {
  const start = performance.now();
  const files = await glob(`${config.outDir}/**`);
  await Promise.all(files.map((f) => fs.rm(f)));
  logger.info(`removed ${files.length} files in ${(performance.now() - start).toFixed(0)}ms`);
}

export async function build(config: Config) {
  await cleanOutDir(config);
  const files = await glob(config.include);
  await Promise.all(files.map((f) => compile(f, config)));
}

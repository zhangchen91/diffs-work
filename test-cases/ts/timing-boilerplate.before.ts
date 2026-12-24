export async function build(config: Config) {
  const start = performance.now();
  const files = await glob(config.include);
  await Promise.all(files.map((f) => compile(f, config)));
  logger.info(`built ${files.length} files in ${(performance.now() - start).toFixed(0)}ms`);
}

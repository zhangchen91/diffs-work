export function applyDefaults(target: Settings, defaults: Partial<Settings>) {
  for (const [key, value] of Object.entries(defaults)) {
    if (target[key as keyof Settings] === undefined) {
      (target as any)[key] = value;
    }
  }
  return target;
}

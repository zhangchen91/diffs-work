function stripNulls(target: Settings) {
  for (const [key, value] of Object.entries(target)) {
    if (value === null) {
      delete (target as any)[key];
    }
  }
}

export function applyDefaults(target: Settings, defaults: Partial<Settings>) {
  stripNulls(target);
  return { ...defaults, ...target };
}

export interface RequestOptions {
  extraHeaders?: Record<string, string>;
}

export function request(url: string, opts: RequestOptions) {
  return fetch(url, { extraHeaders: opts.extraHeaders });
}

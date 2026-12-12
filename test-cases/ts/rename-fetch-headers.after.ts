export interface RequestOptions {
  headers?: Record<string, string>;
}

export function request(url: string, opts: RequestOptions) {
  return fetch(url, { headers: opts.headers });
}

import { gunzipSync } from 'node:zlib';

/** Errors carry the host only: playlist URLs contain the provider login. */
export async function get(url: string, opts: { timeoutMs?: number; userAgent?: string } = {}): Promise<Response> {
  let host = 'invalid URL';
  try {
    const u = new URL(url);
    host = u.host;
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('unsupported');
  } catch { throw new Error(`Not a valid http(s) URL (${host})`); }
  let res: Response;
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(opts.timeoutMs ?? 30_000),
      headers: { 'user-agent': opts.userAgent ?? 'Matchday/0.1' },
    });
  } catch (e) {
    const timedOut = e instanceof Error && e.name === 'TimeoutError';
    throw new Error(`${timedOut ? 'Timed out reaching' : 'Could not reach'} ${host}`);
  }
  if (!res.ok) { await res.body?.cancel(); throw new Error(`HTTP ${res.status} from ${host}`); }
  return res;
}

export async function getText(url: string, opts: { timeoutMs?: number; userAgent?: string } = {}): Promise<string> {
  const res = await get(url, opts);
  let buf: Buffer = Buffer.from(await res.arrayBuffer());
  if (buf[0] === 0x1f && buf[1] === 0x8b) buf = gunzipSync(buf);
  return buf.toString('utf8');
}

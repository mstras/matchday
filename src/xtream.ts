import type { Channel } from './types.ts';
import { getText } from './net.ts';
import { makeIds } from './m3u.ts';
import { quality } from './text.ts';

export type XtreamLogin = { url: string; user: string; pass: string };

export async function loadXtream(x: XtreamLogin, userAgent: string, source = 'xtream'): Promise<{ channels: Channel[]; epgUrl: string }> {
  const base = x.url.replace(/\/+$/, '');
  const q = `username=${encodeURIComponent(x.user)}&password=${encodeURIComponent(x.pass)}`;
  const call = async (action: string) => {
    const text = await getText(`${base}/player_api.php?${q}&action=${action}`, { timeoutMs: 60_000, userAgent });
    let body: unknown;
    try { body = JSON.parse(text); } catch { throw new Error('Xtream server sent an unreadable reply'); }
    if (!Array.isArray(body)) throw new Error('Xtream login was refused or returned no channels');
    return body as Record<string, unknown>[];
  };
  const categories = new Map((await call('get_live_categories')).map((c) => [String(c.category_id), String(c.category_name ?? '')]));
  const id = makeIds();
  const channels: Channel[] = [];
  for (const s of await call('get_live_streams')) {
    if (s.stream_id == null || !s.name) continue;
    const name = String(s.name).trim();
    channels.push({
      id: id(source, String(s.stream_id)), name, group: categories.get(String(s.category_id)) ?? '',
      logo: s.stream_icon ? String(s.stream_icon) : null, epgId: s.epg_channel_id ? String(s.epg_channel_id) : null,
      url: `${base}/live/${encodeURIComponent(x.user)}/${encodeURIComponent(x.pass)}/${encodeURIComponent(String(s.stream_id))}.ts`,
      quality: quality(name),
    });
  }
  return { channels, epgUrl: `${base}/xmltv.php?${q}` };
}

import { createHash } from 'node:crypto';
import type { Channel } from './types.ts';
import { quality } from './text.ts';

export function playable(url: string): boolean {
  return /^https?:\/\/[^\s]+$/i.test(url);
}

/** Ids come from name, guide id and group, so they survive a provider password change. */
export function makeIds() {
  const seen = new Map<string, number>();
  return (source: string, key: string): string => {
    const k = `${source}|${key}`;
    const n = seen.get(k) ?? 0;
    seen.set(k, n + 1);
    return createHash('sha1').update(n ? `${k}|${n}` : k).digest('hex').slice(0, 16);
  };
}

export function parseM3u(text: string, source: string, id = makeIds()): { channels: Channel[]; epgUrls: string[] } {
  const channels: Channel[] = [];
  const epgUrls: string[] = [];
  let info: { attrs: Record<string, string>; name: string } | null = null;
  let extGroup = '';
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('#EXTM3U')) {
      const a = attributes(line);
      for (const u of (a['x-tvg-url'] ?? a['url-tvg'] ?? '').split(',')) if (playable(u.trim())) epgUrls.push(u.trim());
    } else if (line.startsWith('#EXTINF:')) {
      const bare = line.replace(/"[^"]*"/g, (q) => '_'.repeat(q.length));
      const comma = bare.indexOf(',');
      const attrs = attributes(comma < 0 ? line : line.slice(0, comma));
      info = { attrs, name: (comma < 0 ? '' : line.slice(comma + 1).trim()) || attrs['tvg-name'] || '' };
    } else if (line.startsWith('#EXTGRP:')) {
      extGroup = line.slice(8).trim();
    } else if (!line.startsWith('#')) {
      if (info?.name && playable(line)) {
        const group = info.attrs['group-title'] || extGroup;
        const epgId = info.attrs['tvg-id'] || null;
        channels.push({
          id: id(source, `${epgId ?? ''}|${info.name}|${group}`),
          name: info.name, group, logo: info.attrs['tvg-logo'] || null, epgId, url: line, quality: quality(info.name),
        });
      }
      info = null; extGroup = '';
    }
  }
  return { channels, epgUrls };
}

function attributes(s: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of s.matchAll(/([\w-]+)="([^"]*)"/g)) out[m[1]!.toLowerCase()] = m[2]!.trim();
  return out;
}

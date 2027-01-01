import type { Channel, Match } from './types.ts';
import { dateIn, normalize } from './text.ts';

/** Channels named like a single game that matched nothing, grouped by naming style, to show where matching needs work. */
export function missedChannels(channels: Channel[], matches: Map<string, Match[]>, now: number, corrected = new Set<string>()) {
  const matched = new Set([...matches.values()].flat().map((m) => m.channelId));
  const groups = new Map<string, { style: string; count: number; examples: string[] }>();
  let total = 0;
  for (const c of channels) {
    if (matched.has(c.id) || corrected.has(c.id) || !/\p{L}[^|:]* (vs?\.?|@|at|x) +[^|:]*\p{L}/iu.test(c.name)) continue;
    const date = dateIn(c.name, now);
    if (date !== null && Math.abs(date - now) > 36 * 3_600_000) continue; // an old or far-off game
    const style = normalize(/^[^:|]*[:|]/.exec(c.name)?.[0] ?? c.group).replace(/\d+/g, '#') || 'no label';
    const g = groups.get(style) ?? { style, count: 0, examples: [] };
    g.count++; total++;
    if (g.examples.length < 4) g.examples.push(c.name);
    groups.set(style, g);
  }
  return { total, groups: [...groups.values()].sort((a, b) => b.count - a.count).slice(0, 80) };
}

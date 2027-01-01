import type { Channel, Confidence, Correction, Game, Match, Programme, Team, TeamGame } from './types.ts';
import { LEAGUES, TEAM_SPORTS } from './espn.ts';
import { EventMatcher } from './events.ts';
import { channelNetwork, networkById, networkByName } from './networks.ts';
import { dateIn, normalize } from './text.ts';

const MIN = 60_000;
const HOUR = 60 * MIN;
const RANK: Record<Confidence, number> = { pinned: 0, confirmed: 1, likely: 2, possible: 3 };
const QUALITY = { '4K': 0, FHD: 1, HD: 2, SD: 4 } as const;
const GENERIC = new Set(['united', 'city', 'real', 'sporting', 'inter', 'athletic', 'tbd', 'fc', 'state', 'national', 'american', 'all stars']);
const LONGER_AFTER = new Set(['state', 'st', 'tech', 'southern', 'am', 'international', 'atlantic', 'gulf']);
const LONGER_BEFORE = new Set(['north', 'south', 'east', 'west', 'central', 'northern', 'southern', 'eastern', 'western', 'new', 'middle']);
const NOT_LIVE = /\b(replay|re ?air|encore|(?:nfl|nba|mlb|nhl|espn|sports?) classics?|classic (?:game|match)(?:es|s)?|highlights?|rewind|condensed|pre ?game|post ?game|preview|recap|countdown|press conference|r)\b/;

type Entry = { game: number; side: 'home' | 'away'; strength: number; place: boolean };
type Hit = { game: TeamGame; strength: number };
export type TeamIndex = { games: TeamGame[]; aliases: Map<string, Entry[]>; longest: number; abbreviations: Map<string, number[]> };

export function indexTeams(games: TeamGame[]): TeamIndex {
  const aliases = new Map<string, Entry[]>();
  const abbreviations = new Map<string, number[]>();
  let longest = 1;
  games.forEach((g, game) => {
    const placeIsName = !!LEAGUES[g.league]?.college || g.sport === 'soccer';
    const add = (raw: string, side: 'home' | 'away', strength: number, place: boolean) => {
      const key = normalize(raw).replace(/^(fc|afc|cf) | (fc|afc|cf|sc)$/g, '');
      if (key.length < 3 || GENERIC.has(key)) return;
      const list = aliases.get(key) ?? [];
      const old = list.find((x) => x.game === game && x.side === side);
      if (old) { old.strength = Math.max(old.strength, strength); return; }
      list.push({ game, side, strength, place });
      aliases.set(key, list);
      longest = Math.max(longest, key.split(' ').length);
    };
    for (const side of ['home', 'away'] as const) {
      const t: Team = g[side];
      add(t.name, side, 3, placeIsName);
      add(t.location, side, placeIsName ? 2 : 1, true);
      add(t.shortName, side, 2, placeIsName);
      add(t.nickname, side, 2, false);
    }
    const a = g.away.abbreviation.toUpperCase(), h = g.home.abbreviation.toUpperCase();
    if (a.length > 1 && h.length > 1) for (const k of [`${a} ${h}`, `${h} ${a}`]) abbreviations.set(k, [...(abbreviations.get(k) ?? []), game]);
  });
  return { games, aliases, longest, abbreviations };
}

function leagueHints(text: string): Set<string> {
  const n = ` ${normalize(text)} `;
  const out = new Set<string>();
  for (const [id, l] of Object.entries(LEAGUES)) if ((id === 'tennis' || TEAM_SPORTS.has(l.path.split('/')[0]!)) && l.hints.some((h) => n.includes(` ${h} `))) out.add(id);
  if (/ (women|womens|ncaaw|wbb|ladies) /.test(n)) {
    if (!out.size || out.has('ncaam')) for (const [id, l] of Object.entries(LEAGUES)) if (l.women) out.add(id);
    out.delete('ncaam');
  }
  return out;
}

/** Games where both teams are named in the text. */
export function findGames(text: string, ix: TeamIndex): Hit[] {
  const words = normalize(text).split(' ');
  const found = new Map<number, { home: number; away: number }>();
  for (let i = 0; i < words.length;) {
    let used = 0;
    for (let n = Math.min(ix.longest, words.length - i); n > 0 && !used; n--) {
      const entries = ix.aliases.get(words.slice(i, i + n).join(' '));
      if (!entries) continue;
      used = n;
      const next = words[i + n] ?? '', prev = words[i - 1] ?? '';
      const partOfLonger = LONGER_AFTER.has(next) || (next === 'a' && words[i + n + 1] === 'm') || LONGER_BEFORE.has(prev);
      for (const e of entries) {
        if (e.place && partOfLonger) continue; // "Michigan" inside "Michigan State"
        const f = found.get(e.game) ?? { home: 0, away: 0 };
        f[e.side] = Math.max(f[e.side], e.strength);
        found.set(e.game, f);
      }
    }
    i += used || 1;
  }
  let hits: Hit[] = [];
  for (const [g, f] of found) if (f.home && f.away) hits.push({ game: ix.games[g]!, strength: Math.min(f.home, f.away) });
  if (!hits.length) {
    for (const m of text.matchAll(/\b([A-Z]{2,4})\s*(?:vs?\.?|VS?\.?|@|at|AT|x|-)\s*([A-Z]{2,4})\b/g))
      for (const g of ix.abbreviations.get(`${m[1]} ${m[2]}`) ?? []) hits.push({ game: ix.games[g]!, strength: 1 });
  }
  const hints = leagueHints(text);
  if (hints.size) hits = hits.filter((h) => hints.has(h.game.league));
  const best = Math.max(0, ...hits.map((h) => h.strength));
  return hits.filter((h) => h.strength === best);
}

const pair = (g: TeamGame) => [g.home.id, g.away.id].sort().join('|');

/** From several dates of the same matchup, the one a stream name most likely means. */
function pickDate(hits: Hit[], name: string, now: number): Hit[] {
  const date = dateIn(name, now);
  const byPair = new Map<string, Hit>();
  const distance = (g: TeamGame) => {
    if (date !== null) return Math.abs(g.start - date);
    if (g.state === 'live') return 0;
    if (g.state === 'final' || g.state === 'postponed') return Math.abs(now - g.start) + 48 * HOUR;
    return Math.abs(g.start - now) + 1;
  };
  for (const h of hits) {
    if (date !== null && distance(h.game) > 20 * HOUR) continue;
    const old = byPair.get(pair(h.game));
    if (!old || distance(h.game) < distance(old.game)) byPair.set(pair(h.game), h);
  }
  return [...byPair.values()];
}

export type MatchInput = {
  channels: Channel[]; games: Game[]; now: number; corrections?: Correction[];
  programmesFor: (c: Channel) => Programme[];
};

export function matchAll(input: MatchInput): Map<string, Match[]> {
  const { channels, games, now, corrections = [] } = input;
  const ix = indexTeams(games.filter((g) => g.kind === 'match'));
  const events = new EventMatcher(games, now);
  const out = new Map<string, Map<string, Match>>(games.map((g) => [g.id, new Map()]));
  const put = (gameId: string, channelId: string, confidence: Confidence, reason: string, airs: Match['airs'] = null) => {
    const m = out.get(gameId);
    if (!m) return;
    const old = m.get(channelId);
    if (!old) m.set(channelId, { channelId, confidence, reasons: [reason], airs });
    else {
      if (RANK[confidence] < RANK[old.confidence]) old.confidence = confidence;
      if (!old.reasons.includes(reason)) old.reasons.push(reason);
      if (airs && (!old.airs || (old.airs.stop <= now && airs.start > old.airs.start))) old.airs = airs;
    }
  };
  const networkFix = new Map<string, string | null>();
  for (const c of corrections) if (c.kind === 'network') networkFix.set(c.channelId, c.network);

  const networkGames = new Map<string, Game[]>();
  for (const g of games) for (const id of new Set(g.broadcasts.map((b) => networkByName(b)?.id))) {
    if (id) networkGames.set(id, [...(networkGames.get(id) ?? []), g]);
  }

  const guideCache = new Map<Programme[], { game: Game; confidence: Confidence; airs: Match['airs'] }[]>();
  const fromGuide = (programmes: Programme[]) => {
    let r = guideCache.get(programmes);
    if (r) return r;
    r = [];
    for (const p of programmes) {
      if (p.replay || NOT_LIVE.test(normalize(`${p.title} ${p.subtitle}`))) continue;
      const airs = { start: p.start, stop: p.stop };
      for (const h of events.fromProgramme(p)) r.push({ ...h, airs });
      const near = (h: Hit) => p.start >= h.game.start - HOUR && p.start <= h.game.start + 90 * MIN && p.stop > h.game.start;
      const titled = findGames(`${p.title} ${p.subtitle}`, ix).filter(near);
      for (const h of titled) r.push({ game: h.game, confidence: titled.length > 1 ? 'possible' : h.strength > 1 ? 'confirmed' : 'likely', airs });
      if (!titled.length && p.desc) {
        // Descriptions mention other games too, so they never confirm on their own.
        const described = findGames(`${p.title} ${p.desc}`, ix).filter((h) => h.strength > 1 && near(h));
        for (const h of described) r.push({ game: h.game, confidence: described.length > 1 ? 'possible' : 'likely', airs });
      }
    }
    guideCache.set(programmes, r);
    return r;
  };

  for (const c of channels) {
    const programmes = input.programmesFor(c);
    const guide = fromGuide(programmes);
    const live = !NOT_LIVE.test(normalize(c.name));
    if (live) for (const h of events.fromName(c.name)) {
      // A guide that covers this time without mentioning the event makes the name alone doubtful.
      const silent = programmes.some((p) => p.start < h.game.end && p.stop > h.game.start) && !guide.some((x) => x.game.id === h.game.id);
      put(h.game.id, c.id, silent && h.confidence !== 'confirmed' ? 'possible' : h.confidence, 'The channel name fits this event');
    }
    if (live) {
      let hits = pickDate(findGames(c.name, ix), c.name, now);
      if (hits.length > 1) {
        const hints = leagueHints(c.group);
        const narrowed = hits.filter((h) => hints.has(h.game.league));
        if (narrowed.length) hits = narrowed;
      }
      for (const h of hits) put(h.game.id, c.id, hits.length > 1 ? 'possible' : h.strength > 1 ? 'confirmed' : 'likely', 'Both sides are in the channel name');
    }
    for (const h of guide) put(h.game.id, c.id, h.confidence, 'Listed in the TV guide', h.airs);

    const fix = networkFix.get(c.id);
    const network = fix === null ? null : fix ? networkById(fix) : channelNetwork(c.name);
    for (const g of network ? networkGames.get(network.id) ?? [] : []) {
      const showsAnother = guide.some((h) => h.game.id !== g.id && Math.abs(h.game.start - g.start) < 2 * HOUR);
      if (showsAnother && !guide.some((h) => h.game.id === g.id)) continue;
      const listed = guide.some((h) => h.game.id === g.id);
      if (g.kind === 'event' && !listed && programmes.some((p) => p.start < g.end && p.stop > g.start)) continue;
      // Local stations carry different football games by region.
      const regional = network!.local && (g.sport === 'football' || g.kind === 'event');
      put(g.id, c.id, regional || g.allDay ? 'possible' : 'likely', `${network!.id} is a listed broadcaster`);
    }
  }
  const known = new Map(channels.map((c) => [c.id, c]));
  for (const c of corrections) {
    if (c.kind === 'pin' && known.has(c.channelId)) put(c.gameId, c.channelId, 'pinned', 'Chosen by you');
    if (c.kind === 'block') out.get(c.gameId)?.delete(c.channelId);
  }
  const q = (m: Match) => { const v = known.get(m.channelId)!.quality; return v ? QUALITY[v] : 3; };
  const later = (m: Match) => Number(!!m.airs && m.airs.start > now + 15 * MIN);
  const dayLong = new Set(games.filter((g) => g.allDay).map((g) => g.id));
  return new Map([...out].map(([id, m]) => [id, [...m.values()].sort((a, b) => (dayLong.has(id) ? later(a) - later(b) : 0) || RANK[a.confidence] - RANK[b.confidence] || q(a) - q(b))]));
}

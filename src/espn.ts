import type { Game, GameState, Session, SoloEvent, Team, TeamGame } from './types.ts';
import { getText } from './net.ts';

/** path: ESPN's sport/league slug. hints: words in a stream name that identify the league. */
export const LEAGUES: Record<string, { name: string; path: string; query?: string; hints: string[]; college?: boolean; women?: boolean; also?: string }> = {
  nfl: { name: 'NFL', path: 'football/nfl', hints: ['nfl'] },
  ncaaf: { name: 'College Football', path: 'football/college-football', query: '&groups=80', hints: ['ncaaf', 'ncaa football', 'college football', 'cfb'], college: true },
  nba: { name: 'NBA', path: 'basketball/nba', hints: ['nba'] },
  wnba: { name: 'WNBA', path: 'basketball/wnba', hints: ['wnba'], women: true },
  ncaam: { name: "Men's College Basketball", path: 'basketball/mens-college-basketball', query: '&groups=50', hints: ['ncaab', 'ncaam', 'ncaa basketball', 'college basketball', 'cbb'], college: true },
  ncaaw: { name: "Women's College Basketball", path: 'basketball/womens-college-basketball', query: '&groups=50', hints: ['ncaaw', 'womens college basketball'], college: true, women: true },
  mlb: { name: 'MLB', path: 'baseball/mlb', hints: ['mlb'] },
  nhl: { name: 'NHL', path: 'hockey/nhl', hints: ['nhl'] },
  epl: { name: 'Premier League', path: 'soccer/eng.1', hints: ['epl', 'premier league'] },
  ucl: { name: 'Champions League', path: 'soccer/uefa.champions', hints: ['ucl', 'champions league'] },
  mls: { name: 'MLS', path: 'soccer/usa.1', hints: ['mls'] },
  laliga: { name: 'La Liga', path: 'soccer/esp.1', hints: ['la liga', 'laliga'] },
  f1: { name: 'Formula 1', path: 'racing/f1', hints: ['f1', 'formula 1', 'formula one'] },
  ufc: { name: 'UFC', path: 'mma/ufc', hints: ['ufc'] },
  pga: { name: 'PGA Tour', path: 'golf/pga', hints: ['pga'] },
  lpga: { name: 'LPGA Tour', path: 'golf/lpga', hints: ['lpga'] },
  tennis: { name: 'Tennis', path: 'tennis/atp', also: 'tennis/wta', hints: ['tennis', 'atp', 'wta'] },
};

export const TEAM_SPORTS = new Set(['football', 'basketball', 'baseball', 'hockey', 'soccer']);
const HOUR = 3_600_000, DAY = 24 * HOUR;
const ymd = (t: number) => new Date(t).toISOString().slice(0, 10).replaceAll('-', '');

export async function fetchLeague(league: string, now: number, base = 'https://site.api.espn.com'): Promise<Game[]> {
  const l = LEAGUES[league];
  if (!l) throw new Error(`Unknown league ${league}`);
  if (!TEAM_SPORTS.has(l.path.split('/')[0]!)) return fetchSolo(league, now, base);
  const url = `${base}/apis/site/v2/sports/${l.path}/scoreboard`;
  // Fresh days last, so a game listed twice keeps its newest score.
  const days = await eachDay([2, 1, -1, 0], now, async (day, fresh) =>
    loadDay(`${url}?dates=${day}&limit=500${l.query ?? ''}`, fresh, now, (body) => parseScoreboard(body, league)));
  return [...new Map(days.flat().map((g) => [g.id, g])).values()];
}

/** ESPN refuses date ranges (HTTP 400), so each day is its own request. One failed day doesn't lose the others. */
async function eachDay<T>(offsets: number[], now: number, load: (day: string, fresh: boolean) => Promise<T[]>): Promise<T[][]> {
  const results = await Promise.allSettled(offsets.map((o) => load(ymd(now + o * DAY), o <= 0)));
  const ok = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (!ok.length) throw (results[0] as PromiseRejectedResult).reason;
  return ok;
}

const dayCache = new Map<string, { at: number; value: unknown }>();
/** Yesterday and today are always fetched, for scores. Later days are reused for 25 minutes, and any day is reused if ESPN fails. */
async function loadDay<T>(url: string, fresh: boolean, now: number, read: (body: any) => T): Promise<T> {
  const old = dayCache.get(url);
  if (old && !fresh && now - old.at < 25 * 60_000) return old.value as T;
  for (const [k, v] of dayCache) if (now - v.at > 2 * DAY) dayCache.delete(k);
  try {
    const body = JSON.parse(await getText(url, { timeoutMs: 20_000 }));
    if (!Array.isArray(body?.events)) throw new Error('Unexpected scoreboard format');
    const value = read(body); // replies run to megabytes, so only what's needed is kept
    dayCache.set(url, { at: now, value });
    return value;
  } catch (e) {
    if (old && now - old.at < 6 * HOUR) return old.value as T;
    throw e;
  }
}

export function parseScoreboard(body: any, league: string): TeamGame[] {
  if (!Array.isArray(body?.events)) throw new Error('Unexpected scoreboard format');
  const sport = LEAGUES[league]!.path.split('/')[0]!;
  const games: TeamGame[] = [];
  for (const e of body.events) {
    const c = e?.competitions?.[0];
    const home = c?.competitors?.find((t: any) => t.homeAway === 'home');
    const away = c?.competitors?.find((t: any) => t.homeAway === 'away');
    const start = Date.parse(c?.date ?? e?.date);
    if (!home?.team || !away?.team || Number.isNaN(start)) continue;
    const type = (c.status ?? e.status)?.type ?? {};
    const state = stateOf(type);
    games.push({
      id: `${league}-${e.id}`, kind: 'match', league, sport, title: String(e.name ?? ''), subtitle: '', start, end: start + 4 * HOUR,
      allDay: false, quiet: false, state,
      detail: String(type.shortDetail ?? type.description ?? ''),
      home: team(home, state, league), away: team(away, state, league), broadcasts: broadcastsOf([c]),
    });
  }
  return games;
}

function team(c: any, state: GameState, league: string): Team {
  const t = c.team;
  const name = String(t.displayName ?? t.name ?? '');
  return {
    id: `${league}:${t.id}`, name, shortName: String(t.shortDisplayName ?? name), nickname: String(t.name ?? ''),
    location: String(t.location ?? ''), abbreviation: String(t.abbreviation ?? ''), logo: t.logo ? String(t.logo) : null,
    score: (state === 'live' || state === 'final') && c.score != null ? String(c.score) : null,
  };
}

function stateOf(type: any): GameState {
  return /POSTPONED|CANCEL/.test(type?.name ?? '') ? 'postponed' : type?.state === 'in' ? 'live' : type?.state === 'post' ? 'final' : 'upcoming';
}
function broadcastsOf(competitions: any[]): string[] {
  const out = new Set<string>();
  for (const c of competitions) {
    for (const b of c.broadcasts ?? []) for (const n of b.names ?? []) out.add(String(n));
    for (const b of c.geoBroadcasts ?? []) if (b.media?.shortName) out.add(String(b.media.shortName));
  }
  return [...out];
}

/** The default reply is ESPN's current event; single days add anything else coming up. Any one of them is enough. */
async function fetchSolo(league: string, now: number, base: string): Promise<Game[]> {
  const l = LEAGUES[league]!;
  const load = async (path: string): Promise<any[]> => {
    const url = `${base}/apis/site/v2/sports/${path}/scoreboard`;
    const current = loadDay(url, true, now, (b) => b.events as any[]);
    const days = eachDay([1, 3], now, async (day) => loadDay(`${url}?dates=${day}&limit=500`, false, now, (b) => b.events as any[]));
    const [c, d] = await Promise.allSettled([current, days]);
    if (c.status === 'rejected' && d.status === 'rejected') throw c.reason;
    // Current last: it has the newest scores when an event appears more than once.
    return [...(d.status === 'fulfilled' ? d.value.flat() : []), ...(c.status === 'fulfilled' ? c.value : [])];
  };
  const events = (await Promise.all([l.path, ...(l.also ? [l.also] : [])].map(load))).flat();
  return parseSolo(events, league, now);
}

export function parseSolo(events: any[], league: string, now: number): Game[] {
  const sport = LEAGUES[league]!.path.split('/')[0]!;
  const out = new Map<string, Game>();
  for (const e of mergeEvents(events)) {
    const items = sport === 'racing' ? racing(e, league) : sport === 'mma' ? card(e, league) : tournament(e, league, sport, now);
    for (const g of items) if (g.end > now - 2 * DAY && g.start < now + 4 * DAY) out.set(g.id, g);
  }
  return [...out.values()];
}

/** Men's and women's tennis feeds both list a shared tournament, so the same event can arrive several times. */
function mergeEvents(events: any[]): any[] {
  const byId = new Map<string, any>();
  for (const e of events) {
    if (!e?.id || !e.name || Number.isNaN(Date.parse(e.date))) continue;
    const old = byId.get(String(e.id));
    byId.set(String(e.id), old ? { ...old, ...e, groupings: [...(old.groupings ?? []), ...(e.groupings ?? [])] } : e);
  }
  return [...byId.values()];
}

const solo = (o: Partial<SoloEvent> & Pick<SoloEvent, 'id' | 'league' | 'sport' | 'title' | 'start' | 'end' | 'state'>): SoloEvent => ({
  kind: 'event', home: null, away: null, subtitle: '', allDay: false, quiet: false, detail: '', broadcasts: [],
  session: null, places: [], bouts: [], round: null, lastRound: null, ...o,
});

const SESSIONS: [RegExp, Session, string, number][] = [
  [/^fp ?1/i, 'practice1', 'Practice 1', 1], [/^fp ?2/i, 'practice2', 'Practice 2', 1], [/^fp ?3/i, 'practice3', 'Practice 3', 1],
  [/^(fp|practice)/i, 'practice', 'Practice', 1],
  // ESPN's short code for sprint sessions isn't documented, so every usual spelling is accepted.
  [/^(sq|ss|sprint ?(q|s(h|$)))/i, 'sprintQualifying', 'Sprint Qualifying', 1], [/^(s$|sr|spr)/i, 'sprint', 'Sprint', 1],
  [/^q/i, 'qualifying', 'Qualifying', 1.25], [/^r/i, 'race', 'Race', 2.5],
];

function racing(e: any, league: string): Game[] {
  const a = e.circuit?.address ?? {};
  return (e.competitions ?? []).flatMap((c: any) => {
    const start = Date.parse(c.date);
    if (Number.isNaN(start)) return [];
    const code = String(c.type?.abbreviation ?? c.type?.text ?? '');
    const s = SESSIONS.find(([re]) => re.test(code));
    return [solo({
      id: `${league}-${c.id}`, league, sport: 'racing', title: String(e.name), subtitle: s?.[2] ?? code, start, end: start + (s?.[3] ?? 2) * HOUR,
      state: stateOf(c.status?.type), detail: detailOf(c.status?.type), broadcasts: broadcastsOf([c]), session: s?.[1] ?? null,
      places: [a.city, a.country].filter(Boolean).map(String),
    })];
  });
}

function card(e: any, league: string): Game[] {
  const fights = (e.competitions ?? []) as any[];
  const times = fights.map((c) => Date.parse(c.date)).filter((t) => !Number.isNaN(t));
  const start = Math.min(Date.parse(e.date), ...times), main = Math.max(start, ...times);
  const states = fights.map((c) => stateOf(c.status?.type));
  // Between two fights nothing is "in", but the card is still going.
  const begun = states.some((s) => s === 'live' || s === 'final'), done = states.length > 0 && states.every((s) => s === 'final' || s === 'postponed');
  const own = stateOf(e.status?.type);
  const [name, ...rest] = String(e.name).split(/:\s*/);
  return [solo({
    id: `${league}-${e.id}`, league, sport: 'mma', title: name!, subtitle: rest.join(': '), start, end: main + 3.5 * HOUR,
    state: own === 'postponed' ? own : done ? 'final' : begun ? 'live' : own, detail: detailOf(e.status?.type), broadcasts: broadcastsOf(fights),
    bouts: fights.flatMap((c) => { const n = (c.competitors ?? []).map(personOf); return n.length === 2 && n[0] && n[1] ? [[n[0], n[1]] as [string, string]] : []; }),
  })];
}

function tournament(e: any, league: string, sport: string, now: number): Game[] {
  const first = Date.parse(e.date), last = Date.parse(e.endDate ?? e.date);
  const title = String(e.name), own = stateOf(e.status?.type ?? e.competitions?.[0]?.status?.type);
  const matches = sport === 'tennis' ? tennisMatches(e, league, title) : [];
  const days = Math.min(21, Math.floor((Math.max(last, first) - first) / DAY) + 1);
  const out: Game[] = [...matches];
  for (let i = 0; i < days; i++) {
    const start = first + i * DAY, end = start + DAY;
    let state: GameState = own === 'postponed' ? own : now >= end ? 'final' : 'upcoming';
    if (now >= start && now < end && own !== 'postponed') {
      if (sport === 'tennis') {
        const today = matches.filter((m) => m.start >= start && m.start < end);
        if (matches.some((m) => m.state === 'live')) state = 'live';
        else if (today.length && today.every((m) => m.state === 'final')) state = 'final';
      } else if (own === 'final') state = 'final';
      else if (own === 'live') { // the feed says "in progress" overnight too
        const sinceMidnight = now - start;
        state = sinceMidnight < 7 * HOUR ? 'upcoming' : sinceMidnight < 23 * HOUR ? 'live' : 'final';
      }
    }
    out.push(solo({
      id: `${league}-${e.id}-d${i + 1}`, league, sport, title, subtitle: sport === 'golf' ? (i === days - 1 && days > 1 ? 'Final Round' : `Round ${i + 1}`) : `Day ${i + 1}`,
      start, end, allDay: true, state, detail: state === 'live' ? 'In progress' : '', round: sport === 'golf' ? i + 1 : null, lastRound: sport === 'golf' ? days : null,
      broadcasts: broadcastsOf(e.competitions ?? []),
    }));
  }
  return out;
}

function tennisMatches(e: any, league: string, title: string): TeamGame[] {
  const out: TeamGame[] = [];
  for (const group of e.groupings ?? []) for (const c of group.competitions ?? []) {
    const start = Date.parse(c.date);
    const sides = ['home', 'away'].map((s, i) => c.competitors?.find((x: any) => x.homeAway === s) ?? c.competitors?.[i]);
    const names = sides.map(personOf);
    if (Number.isNaN(start) || !names[0] || !names[1] || names.some((n) => /^(tbd|bye|qualifier)$/i.test(n))) continue;
    const state = stateOf(c.status?.type);
    const player = (i: number): Team => ({
      id: `${league}:${sides[i].id}`, name: names[i]!, shortName: String(sides[i].athlete?.shortName ?? names[i]), nickname: names[i]!.split(' ').slice(1).join(' '),
      location: '', abbreviation: '', logo: sides[i].athlete?.flag?.href ?? null,
      score: state === 'live' || state === 'final' ? String((sides[i].linescores ?? []).filter((s: any) => s.winner).length) : null,
    });
    out.push({
      id: `${league}-${c.id}`, kind: 'match', league, sport: 'tennis', title: `${names[1]} vs ${names[0]}`, subtitle: [title, c.round?.displayName].filter(Boolean).join(', '),
      start, end: start + 4 * HOUR, allDay: false, quiet: true, state, detail: detailOf(c.status?.type), home: player(0), away: player(1), broadcasts: broadcastsOf([c]),
    });
  }
  return out;
}
const personOf = (c: any): string => String(c?.athlete?.displayName ?? c?.athlete?.fullName ?? '');
const detailOf = (t: any): string => String(t?.shortDetail ?? t?.description ?? '');

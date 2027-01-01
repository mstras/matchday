import type { Game, GameState, Team } from './types.ts';
import { getText } from './net.ts';

/** path: ESPN's sport/league slug. hints: words in a stream name that identify the league. */
export const LEAGUES: Record<string, { name: string; path: string; query?: string; hints: string[]; college?: boolean; women?: boolean }> = {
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
};

const ymd = (t: number) => new Date(t).toISOString().slice(0, 10).replaceAll('-', '');

export async function fetchLeague(league: string, now: number, base = 'https://site.api.espn.com'): Promise<Game[]> {
  const l = LEAGUES[league];
  if (!l) throw new Error(`Unknown league ${league}`);
  const range = `${ymd(now - 86_400_000)}-${ymd(now + 2 * 86_400_000)}`;
  const text = await getText(`${base}/apis/site/v2/sports/${l.path}/scoreboard?dates=${range}&limit=500${l.query ?? ''}`, { timeoutMs: 20_000 });
  return parseScoreboard(JSON.parse(text), league);
}

export function parseScoreboard(body: any, league: string): Game[] {
  if (!Array.isArray(body?.events)) throw new Error('Unexpected scoreboard format');
  const sport = LEAGUES[league]!.path.split('/')[0]!;
  const games: Game[] = [];
  for (const e of body.events) {
    const c = e?.competitions?.[0];
    const home = c?.competitors?.find((t: any) => t.homeAway === 'home');
    const away = c?.competitors?.find((t: any) => t.homeAway === 'away');
    const start = Date.parse(c?.date ?? e?.date);
    if (!home?.team || !away?.team || Number.isNaN(start)) continue;
    const type = (c.status ?? e.status)?.type ?? {};
    const state: GameState = /POSTPONED|CANCEL/.test(type.name ?? '') ? 'postponed'
      : type.state === 'in' ? 'live' : type.state === 'post' ? 'final' : 'upcoming';
    const broadcasts = new Set<string>();
    for (const b of c.broadcasts ?? []) for (const n of b.names ?? []) broadcasts.add(String(n));
    for (const b of c.geoBroadcasts ?? []) if (b.media?.shortName) broadcasts.add(String(b.media.shortName));
    games.push({
      id: `${league}-${e.id}`, league, sport, name: String(e.name ?? ''), start, state,
      detail: String(type.shortDetail ?? type.description ?? ''),
      home: team(home, state, league), away: team(away, state, league), broadcasts: [...broadcasts],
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

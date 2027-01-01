import type { Channel, Game, Programme } from '../src/types.ts';
import { quality } from '../src/text.ts';
export const H = 3_600_000;
export const NOW = Date.UTC(2026, 11, 31, 20, 0);
export const ch = (name: string, group = '', epgId: string | null = null): Channel =>
  ({ id: name, name, group, logo: null, epgId, url: 'http://x.test/1.ts', quality: quality(name) });
const team = (league: string, s: string) => {
  const [location, nickname, abbreviation] = s.split('/') as [string, string, string];
  const college = league.startsWith('ncaa'), soccer = ['epl', 'mls'].includes(league);
  const name = soccer ? location : `${location} ${nickname}`;
  return { id: `${league}:${abbreviation}`, name, shortName: college || soccer ? location : nickname, nickname, location, abbreviation, logo: null, score: null };
};
export const game = (league: string, away: string, home: string, start = NOW + H, extra: Partial<Game> = {}): Game => ({
  id: `${league}-${away.split('/')[2]}-${home.split('/')[2]}-${start}`, league,
  sport: league === 'nfl' || league === 'ncaaf' ? 'football' : league === 'epl' ? 'soccer' : 'other', name: '', start,
  state: 'upcoming', detail: '', away: team(league, away), home: team(league, home), broadcasts: [], ...extra });
export const prog = (title: string, start: number, o: Partial<Programme> = {}): Programme =>
  ({ title, subtitle: '', desc: '', replay: false, start, stop: start + 3 * H, ...o });
export const LV = 'Las Vegas/Raiders/LV', KC = 'Kansas City/Chiefs/KC';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fetchLeague, parseSolo } from '../src/espn.ts';
import { matchAll } from '../src/matcher.ts';
import type { Game, Programme } from '../src/types.ts';
import { ch, game, prog, H } from './helpers.ts';

const T = (s: string) => Date.parse(s);
const st = (state: string, name = '') => ({ type: { state, name, shortDetail: state } });
const person = (id: string, displayName: string, extra = {}) => ({ id, type: 'athlete', athlete: { displayName, shortName: displayName }, ...extra });
// Trimmed from ESPN's real replies, Dec 2026.
const f1 = (abbr = ['FP1', 'FP2', 'FP3', 'Qual', 'Race']) => ({
  id: '600057451', name: 'Etihad Airways Abu Dhabi Grand Prix', date: '2026-12-04T09:30Z', endDate: '2026-12-06T13:00Z',
  circuit: { fullName: 'Yas Marina Circuit', address: { city: 'Abu Dhabi', country: 'United Arab Emirates' } },
  competitions: ['2026-12-04T09:30Z', '2026-12-04T13:00Z', '2026-12-05T10:30Z', '2026-12-05T14:00Z', '2026-12-06T13:00Z'].map((date, i) => ({
    id: String(401839143 + i), date, type: { id: '1', abbreviation: abbr[i] }, status: st('pre'), broadcasts: [{ market: 'national', names: ['Apple TV'] }] })) });
const ufc = (name: string, state = 'pre') => ({
  id: '9', name, shortName: 'UFC', date: '2027-01-16T22:00Z', status: st(state),
  competitions: [['2027-01-16T22:00Z', 'Ann Lee', 'Bo Diaz'], ['2027-01-17T01:00Z', 'Carlos Rodriguez', 'Rafael Garcia']].map(([date, a, b], i) => ({
    id: String(i), date, status: st(state === 'in' ? (i ? 'pre' : 'post') : state), broadcasts: [{ names: ['Paramount+'] }], competitors: [person('1', a!), person('2', b!)] })) });
const golf = (name: string, state = 'in') => ({ id: '77', name, date: '2026-12-10T05:00Z', endDate: '2026-12-13T05:00Z', competitions: [{ id: '77', status: st(state), competitors: [] }] });
const match = (id: string, date: string, a: string, b: string, state: string) => ({ id, date, status: st(state), round: { displayName: 'Semifinal' }, broadcasts: [],
  competitors: [person(`${id}a`, a, { homeAway: 'away', linescores: [{ value: 6, winner: true }] }), person(`${id}b`, b, { homeAway: 'home', linescores: [{ value: 3, winner: false }] })] });
const tennis = (ms: object[], name = 'Adelaide International') => ({ id: '865-2026', name, date: '2026-12-09T05:00Z', endDate: '2026-12-14T04:59Z', status: st('in'), groupings: [{ grouping: { slug: 'x' }, competitions: ms }] });

/** Event label -> { channel: confidence } */
const run = (games: Game[], now: number, names: string[], guide: Record<string, Programme[]> = {}) => {
  const m = matchAll({ games, now, channels: [...names.map((n) => ch(n)), ...Object.keys(guide).map((id) => ch(id, '', id))], programmesFor: (c) => guide[c.epgId ?? ''] ?? [] });
  return Object.fromEntries(games.map((g) => [g.subtitle || g.title, Object.fromEntries(m.get(g.id)!.map((x) => [x.channelId, x.confidence]))]).filter(([, v]) => Object.keys(v as object).length));
};

test('F1: each session is its own event', () => {
  const g = parseSolo([f1()], 'f1', T('2026-12-04T08:00Z'));
  assert.deepEqual(g.map((x) => x.subtitle), ['Practice 1', 'Practice 2', 'Practice 3', 'Qualifying', 'Race']);
  const s = parseSolo([f1(['FP1', 'SQ', 'Sprint', 'Qual', 'Race'])], 'f1', T('2026-12-04T08:00Z'));
  assert.deepEqual(s.map((x) => x.subtitle), ['Practice 1', 'Sprint Qualifying', 'Sprint', 'Qualifying', 'Race']);
});
test('F1: channel names', () => {
  const now = T('2026-12-05T12:00Z'), g = parseSolo([f1()], 'f1', now);
  const r = run(g, now, ['F1 | Abu Dhabi GP: Qualifying', 'Formula 1: Race (4K)', 'F1: FP3', 'Formula 1 Abu Dhabi Grand Prix Practice',
    'MotoGP: Abu Dhabi Grand Prix Race', 'F2 Abu Dhabi Race', 'F1 Monaco Grand Prix Race', 'F1 Academy Race', 'FORMULA E: Race', 'Grand Prix Dressage']);
  assert.deepEqual(r, { 'Practice 3': { 'F1: FP3': 'confirmed', 'Formula 1 Abu Dhabi Grand Prix Practice': 'confirmed' },
    'Practice 1': { 'Formula 1 Abu Dhabi Grand Prix Practice': 'confirmed' }, 'Practice 2': { 'Formula 1 Abu Dhabi Grand Prix Practice': 'confirmed' },
    Qualifying: { 'F1 | Abu Dhabi GP: Qualifying': 'confirmed' }, Race: { 'Formula 1: Race (4K)': 'confirmed' } });
  assert.equal(run(g, now, ['UK: Sky Sports F1 HD']).Race!['UK: Sky Sports F1 HD'], 'likely');
});
test('F1: guide picks the right session and skips replays', () => {
  const now = T('2026-12-05T12:00Z'), g = parseSolo([f1()], 'f1', now), race = T('2026-12-06T13:00Z'), quali = T('2026-12-05T14:00Z');
  const r = run(g, now, [], {
    sky: [prog('Live Abu Dhabi GP: Qualifying', quali - H, { stop: quali + 1.5 * H }), prog('Live Formula 1', race - 1.5 * H, { stop: race + 2 * H })],
    rerun: [prog('F1 Replay: Abu Dhabi GP Race', race)], wrong: [prog('F1: Qualifying', race)], later: [prog('Formula 1: Race', race + 4 * H)] });
  assert.deepEqual(r, { Qualifying: { sky: 'confirmed' }, Race: { sky: 'confirmed' } });
});
test('UFC: numbered cards, fighters, and things that only look like the card', () => {
  const now = T('2027-01-16T12:00Z');
  const names = ['PPV: UFC 324 Main Card', 'UFC 300: Pereira vs Hill', 'UFC: Rodriguez vs. Garcia', 'UFC Fight Night Prelims', 'UFC Fight Pass', 'UFC Countdown', 'UFC Unleashed', 'PPV 1'];
  const g = parseSolo([ufc('UFC 324: Rodriguez vs. Garcia')], 'ufc', now);
  assert.equal(g[0]!.title, 'UFC 324');
  assert.deepEqual(run(g, now, names)['Rodriguez vs. Garcia'], { 'PPV: UFC 324 Main Card': 'confirmed', 'UFC: Rodriguez vs. Garcia': 'confirmed', 'UFC Fight Night Prelims': 'likely', 'UFC Fight Pass': 'possible' });
  const n = parseSolo([ufc('UFC Fight Night: Rodriguez vs. Garcia')], 'ufc', now);
  assert.equal(run(n, now, ['UFC 324'])['Rodriguez vs. Garcia'], undefined);
});
test('UFC: a card stays live between fights', () => {
  const g = parseSolo([ufc('UFC 324: A vs. B', 'in')], 'ufc', T('2027-01-17T00:30Z'));
  assert.equal(g[0]!.state, 'live');
});
test('golf: one event per day, matched by tournament and round', () => {
  const now = T('2026-12-11T18:00Z'), g = parseSolo([golf('Sony Open in Hawaii')], 'pga', now);
  assert.deepEqual(g.map((x) => [x.subtitle, x.state]), [['Round 1', 'final'], ['Round 2', 'live'], ['Round 3', 'upcoming'], ['Final Round', 'upcoming']]);
  const r = run(g, now, ['PGA: Sony Open', 'ESPN+ PGA Tour Featured Groups', 'LPGA Tour', 'LIV Golf 1'], {
    tv: [prog('PGA Tour Golf', now + 2 * H, { subtitle: 'Sony Open in Hawaii, Second Round' })],
    old: [prog('PGA Tour Golf: Sony Open in Hawaii, First Round', now)], central: [prog('Golf Central', now)], over: [prog('Sony Open in Hawaii', now - 4 * H, { stop: now - H })],
    sunday: [prog('Sony Open in Hawaii, Final Round', T('2026-12-13T20:00Z'))] });
  assert.deepEqual(r['Round 2'], { 'PGA: Sony Open': 'confirmed', 'ESPN+ PGA Tour Featured Groups': 'possible', tv: 'confirmed' });
  assert.deepEqual(r['Final Round'], { sunday: 'confirmed' });
});
test('golf: overnight is not live, and a channel already on comes before one that starts later', () => {
  assert.equal(parseSolo([golf('Sony Open')], 'pga', T('2026-12-11T07:00Z')).find((x) => x.subtitle === 'Round 2')!.state, 'upcoming');
  const now = T('2026-12-11T18:00Z'), g = parseSolo([golf('Sony Open')], 'pga', now);
  const r = run(g, now, [], { later: [prog('PGA Tour: Sony Open', now + 3 * H)], on: [prog('PGA Tour Golf', now - H)] });
  assert.deepEqual(Object.keys(r['Round 2']!), ['on', 'later']);
});
test('tennis: tournament days, plus single matches when both players are named', () => {
  const now = T('2026-12-11T18:00Z');
  const g = parseSolo([tennis([match('1', '2026-12-11T17:00Z', 'Carlos Alcaraz', 'Alex de Minaur', 'in'), match('2', '2026-12-11T20:00Z', 'TBD', 'Jannik Sinner', 'pre')])], 'tennis', now);
  const m = g.find((x) => x.kind === 'match')!;
  assert.deepEqual([m.title, m.state, m.away!.score, m.home!.score, m.quiet], ['Carlos Alcaraz vs Alex de Minaur', 'live', '1', '0', true]);
  assert.equal(g.filter((x) => x.kind === 'match').length, 1);
  const r = run(g, now, ['Tennis: Alcaraz vs De Minaur', 'ATP Adelaide Court 1', 'Tennis Channel', 'Table Tennis: WTT Adelaide', 'Alcaraz 24/7']);
  assert.deepEqual(r[m.subtitle], { 'Tennis: Alcaraz vs De Minaur': 'confirmed' });
  assert.deepEqual(r['Day 3'], { 'ATP Adelaide Court 1': 'confirmed', 'Tennis: Alcaraz vs De Minaur': 'possible', 'Tennis Channel': 'possible' });
});
test('US Open: golf and tennis are kept apart', () => {
  const now = T('2026-12-11T18:00Z');
  const a = parseSolo([golf('U.S. Open')], 'pga', now), b = parseSolo([tennis([], 'US Open')], 'tennis', now);
  const r = run([...a, ...b], now, ['US Open Tennis: Ashe', 'US Open Golf', 'US Open Cup Final']);
  assert.deepEqual([r['Round 2'], r['Day 3']], [{ 'US Open Golf': 'confirmed' }, { 'US Open Tennis: Ashe': 'confirmed' }]);
});
test('team games are not disturbed by the new sports', () => {
  const now = T('2026-12-11T18:00Z'), nfl = game('nfl', 'Las Vegas/Raiders/LV', 'Kansas City/Chiefs/KC', now + H);
  const all = [nfl, ...parseSolo([golf('Sony Open')], 'pga', now), ...parseSolo([f1()], 'f1', now)];
  assert.deepEqual(run(all, now, ['NFL: Raiders vs Chiefs']), { [nfl.title]: { 'NFL: Raiders vs Chiefs': 'confirmed' } });
});
test('fetching: shared tournaments merge, and one failed request is not fatal', async () => {
  const now = T('2026-12-11T18:00Z');
  const srv = createServer((q, r) => {
    if (q.url!.includes('dates=')) { r.writeHead(400).end(); return; }
    const wta = q.url!.includes('/wta/');
    r.end(JSON.stringify({ events: [tennis([wta ? match('2', '2026-12-11T17:00Z', 'Iga Swiatek', 'Coco Gauff', 'pre') : match('1', '2026-12-11T17:00Z', 'Carlos Alcaraz', 'Jannik Sinner', 'pre')])] }));
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const g = await fetchLeague('tennis', now, `http://127.0.0.1:${(srv.address() as AddressInfo).port}`);
  srv.close();
  assert.equal(g.filter((x) => x.kind === 'match').length, 2);
  assert.equal(g.filter((x) => x.kind === 'event').length, 5);
});
test('large playlists stay quick with every sport loaded', () => {
  const now = T('2026-12-11T18:00Z');
  const ms = Array.from({ length: 200 }, (_, i) => match(String(i), '2026-12-11T17:00Z', `Pat Alpha${i}`, `Sam Beta${i}`, 'pre'));
  const games = [...parseSolo([golf('Sony Open')], 'pga', now), ...parseSolo([f1()], 'f1', now), ...parseSolo([tennis(ms)], 'tennis', now)];
  const channels = Array.from({ length: 30_000 }, (_, i) => ch(`US: Golf and Tennis number ${i} HD`, '', `e${i % 3000}`));
  const guide = new Map(Array.from({ length: 3000 }, (_, i) => [`e${i}`, Array.from({ length: 40 }, (_, k) => prog(`Golf show ${i} ${k}`, now + k * H))]));
  const t = performance.now();
  matchAll({ games, now, channels, programmesFor: (c) => guide.get(c.epgId!)! });
  const took = performance.now() - t;
  console.log(`30,000 channels, 120,000 programmes: ${Math.round(took)} ms`);
  assert.ok(took < 8000, `${took} ms`);
});

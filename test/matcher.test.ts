import { test } from 'node:test';
import assert from 'node:assert/strict';
import { matchAll } from '../src/matcher.ts';
import { channelNetwork } from '../src/networks.ts';
import { missedChannels } from '../src/missed.ts';
import type { Channel, Correction, Game, Programme } from '../src/types.ts';
import { ch, game, prog, H, NOW, KC, LV } from './helpers.ts';

const run = (games: Game[], channels: Channel[], guide: Record<string, Programme[]> = {}, corrections: Correction[] = []) => {
  const m = matchAll({ games, channels, now: NOW, corrections, programmesFor: (c) => guide[c.epgId ?? ''] ?? [] });
  return (g: Game) => Object.fromEntries(m.get(g.id)!.map((x) => [x.channelId, x.confidence]));
};
const nfl = game('nfl', LV, KC, NOW + H, { broadcasts: ['CBS'] });

test('common stream name styles', () => {
  const names = ['NFL | 03: Raiders vs Chiefs @ 4:25 PM ET', 'US (NFL 05) Las Vegas Raiders x Kansas City Chiefs (2026-12-31 16:00:00)', 'NFL: LAS VEGAS RAIDERS AT KANSAS CITY CHIEFS'];
  const r = run([nfl], names.map((n) => ch(n)))(nfl);
  for (const n of names) assert.equal(r[n], 'confirmed', n);
});
test('abbreviations and bare cities are only likely', () => {
  const r = run([nfl], [ch('NFL 1: LV @ KC'), ch('NFL: Las Vegas vs Kansas City')])(nfl);
  assert.deepEqual(Object.values(r), ['likely', 'likely']);
});
test('no match from a numbered slot or a single team', () => {
  assert.deepEqual(run([nfl], [ch('NFL 1'), ch('Kansas City Chiefs 24/7'), ch('')])(nfl), {});
});
test('same nicknames in two leagues are not confirmed without a league', () => {
  const a = game('nfl', 'New York/Giants/NYG', 'Arizona/Cardinals/ARI'), b = game('mlb', 'San Francisco/Giants/SF', 'St. Louis/Cardinals/STL');
  const r = run([a, b], [ch('Giants vs Cardinals'), ch('MLB: Giants vs Cardinals'), ch('Giants v Cardinals', 'NFL Games')]);
  assert.deepEqual(r(a), { 'Giants v Cardinals': 'confirmed', 'Giants vs Cardinals': 'possible' });
  assert.deepEqual(r(b), { 'MLB: Giants vs Cardinals': 'confirmed', 'Giants vs Cardinals': 'possible' });
});
test('longer school names do not match shorter ones', () => {
  const m = game('ncaaf', 'Michigan/Wolverines/MICH', 'Ohio State/Buckeyes/OSU');
  const t = game('ncaaf', 'Texas/Longhorns/TEX', 'LSU/Tigers/LSU');
  const r = run([m, t], [ch('Michigan State vs Ohio State'), ch('Michigan vs Ohio State'), ch('Texas A&M vs LSU'), ch('Texas Tech vs LSU'), ch('North Texas vs LSU')]);
  assert.deepEqual(r(m), { 'Michigan vs Ohio State': 'confirmed' });
  assert.deepEqual(r(t), {});
});
test("men's and women's games with the same schools", () => {
  const a = game('ncaam', 'Duke/Blue Devils/DUKE', 'Virginia/Cavaliers/UVA'), b = game('ncaaw', 'Duke/Blue Devils/DUKE', 'Virginia/Cavaliers/UVA');
  const r = run([a, b], [ch('Duke vs Virginia'), ch('NCAAW: Duke vs Virginia'), ch("Women's: Duke vs Virginia")]);
  assert.deepEqual(r(a), { 'Duke vs Virginia': 'possible' });
  assert.deepEqual(r(b), { 'NCAAW: Duke vs Virginia': 'confirmed', "Women's: Duke vs Virginia": 'confirmed', 'Duke vs Virginia': 'possible' });
});
test('a series uses the date in the name, or the next game', () => {
  const y = 'New York/Yankees/NYY', s = 'Boston/Red Sox/BOS';
  const d1 = game('mlb', y, s, NOW - 21 * H, { state: 'final' }), d2 = game('mlb', y, s, NOW + 3 * H), d3 = game('mlb', y, s, NOW + 27 * H);
  const r = run([d1, d2, d3], [ch('Yankees vs Red Sox'), ch('Yankees vs Red Sox 1/1')]);
  assert.deepEqual([r(d1), r(d2), r(d3)], [{}, { 'Yankees vs Red Sox': 'confirmed' }, { 'Yankees vs Red Sox 1/1': 'confirmed' }]);
});
test('guide listings', () => {
  const at = (id: string) => ch(id, '', id);
  const r = run([nfl], ['live', 'split', 'replay', 'flag', 'pre', 'desc', 'late'].map(at), {
    live: [prog('NFL Football: Raiders at Chiefs', nfl.start)],
    split: [prog('NFL Football', nfl.start - 0.5 * H, { subtitle: 'Las Vegas Raiders at Kansas City Chiefs' })],
    replay: [prog('NFL Replay: Raiders at Chiefs', nfl.start)],
    flag: [prog('Raiders at Chiefs', nfl.start, { replay: true })],
    pre: [prog('Raiders at Chiefs Pregame', nfl.start - 0.5 * H)],
    desc: [prog('NFL Football', nfl.start, { desc: 'The Raiders visit the Chiefs.' })],
    late: [prog('Raiders at Chiefs', nfl.start + 5 * H)],
  })(nfl);
  assert.deepEqual(r, { live: 'confirmed', split: 'confirmed', desc: 'likely' });
});
test('Winter Classic is a live game, not a replay', () => {
  const g = game('nhl', 'Boston/Bruins/BOS', 'New York/Rangers/NYR');
  assert.deepEqual(run([g], [ch('NHL Winter Classic: Bruins vs Rangers')])(g), { 'NHL Winter Classic: Bruins vs Rangers': 'confirmed' });
});
test('broadcaster matches: regional, and dropped when the guide shows another game', () => {
  const other = game('nfl', 'Buffalo/Bills/BUF', 'Miami/Dolphins/MIA', nfl.start, { broadcasts: ['CBS'] });
  const nba = game('nba', 'Boston/Celtics/BOS', 'Miami/Heat/MIA', NOW + H, { broadcasts: ['ESPN'] });
  const r = run([nfl, other, nba], [ch('US: CBS 2 New York', '', 'cbs'), ch('CBS HD'), ch('US | ESPN FHD'), ch('BR: ESPN')],
    { cbs: [prog('Bills at Dolphins', nfl.start)] });
  assert.deepEqual(r(nfl), { 'CBS HD': 'possible' });
  assert.equal(r(other)['US: CBS 2 New York'], 'confirmed');
  assert.deepEqual(r(nba), { 'US | ESPN FHD': 'likely' });
});
test('network names', () => {
  const id = (n: string) => channelNetwork(n)?.id ?? null;
  assert.deepEqual(['USA Network', 'USA', 'US: USA Network HD', 'USA | FOX Sports 1 4K', 'FOX News', 'ABC (WABC) New York', '[UK] TNT Sports 1', 'US| TNT HD', 'ESPN 2', 'NBA TV', 'CA: TSN 1 HD', 'SNY'].map(id),
    ['USA Network', 'USA Network', 'USA Network', 'FS1', null, 'ABC', 'TNT Sports 1', 'TNT', 'ESPN2', 'NBA TV', 'TSN1', 'SNY']);
});
test('corrections', () => {
  const c = [ch('Raiders vs Chiefs'), ch('Mystery 7'), ch('Ch 44')];
  const g = { ...nfl, broadcasts: ['ESPN'] };
  const r = run([g], c, {}, [
    { id: '1', kind: 'block', gameId: g.id, channelId: 'Raiders vs Chiefs' }, { id: '2', kind: 'pin', gameId: g.id, channelId: 'Mystery 7' },
    { id: '3', kind: 'network', channelId: 'Ch 44', network: 'ESPN' }, { id: '4', kind: 'pin', gameId: g.id, channelId: 'gone' }])(g);
  assert.deepEqual(r, { 'Mystery 7': 'pinned', 'Ch 44': 'likely' });
});
test('best quality first, and large playlists stay quick', () => {
  const many = Array.from({ length: 30_000 }, (_, i) => ch(`US: Channel number ${i} HD`, 'General'));
  const games = Array.from({ length: 200 }, (_, i) => game('ncaam', `School${i}/Foo${i}/A${i}`, `College${i}/Bar${i}/B${i}`));
  const t = performance.now();
  const m = matchAll({ games: [nfl, ...games], channels: [...many, ch('Raiders vs Chiefs SD'), ch('Raiders vs Chiefs 4K')], now: NOW, programmesFor: () => [] });
  const ms = performance.now() - t;
  assert.equal(m.get(nfl.id)![0]!.channelId, 'Raiders vs Chiefs 4K');
  assert.ok(ms < 5000, `${ms} ms`);
  console.log(`30,000 channels x 201 games: ${Math.round(ms)} ms`);
});

test('missed list holds only unmatched channels named like a current game', () => {
  const c = ['NFL 01: Raiders vs Chiefs', 'AHL 01: Bears vs Hounds', 'AHL 02: Wolves @ Moose 31 Dec', 'AHL 03: Old vs Older 12/01', 'US: ESPN', 'Movies at Home'].map((n) => ch(n));
  const m = matchAll({ games: [nfl], channels: c, now: NOW, programmesFor: () => [] });
  const r = missedChannels(c, m, NOW);
  assert.deepEqual(r.groups.find((g) => g.style === 'ahl #')!.examples, ['AHL 01: Bears vs Hounds', 'AHL 02: Wolves @ Moose 31 Dec']);
  assert.ok(!JSON.stringify(r).includes('Raiders') && !JSON.stringify(r).includes('http'));
});

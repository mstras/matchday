import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { parseM3u } from '../src/m3u.ts';
import { parseXmltv, xmltvTime } from '../src/xmltv.ts';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fetchLeague, parseScoreboard } from '../src/espn.ts';
import { dateIn } from '../src/text.ts';
import { loadConfig } from '../src/config.ts';
import { NOW, H } from './helpers.ts';

test('playlist parsing', () => {
  const m3u = (pw: string) => `\uFEFF#EXTM3U x-tvg-url="http://e.test/g.xml"\r\n#EXTINF:-1 tvg-id="espn.us" tvg-logo="http://l/a,b.png" group-title="Sports, US",US: ESPN HD\r\n#EXTVLCOPT:x=y\r\nhttp://p.test/u/${pw}/1.ts\r\n#EXTINF:-1,Same\nhttp://p.test/2\n#EXTINF:-1,Same\nhttp://p.test/3\n#EXTINF:-1,Bad\nfile:///etc/passwd\n`;
  const a = parseM3u(m3u('one'), 's'), b = parseM3u(m3u('two'), 's');
  assert.deepEqual(a.epgUrls, ['http://e.test/g.xml']);
  assert.deepEqual(a.channels.map((c) => c.name), ['US: ESPN HD', 'Same', 'Same']);
  assert.equal(a.channels[0]!.group, 'Sports, US');
  assert.equal(new Set(a.channels.map((c) => c.id)).size, 3);
  assert.deepEqual(a.channels.map((c) => c.id), b.channels.map((c) => c.id), 'ids survive a password change');
});
test('guide parsing: time zones, entities, gzip split into chunks, cut-off file', async () => {
  assert.equal(xmltvTime('20261231190000 -0500'), Date.UTC(2027, 0, 1, 0));
  assert.equal(xmltvTime('20261231190000'), Date.UTC(2026, 11, 31, 19));
  const xml = `<?xml version="1.0"?><tv><channel id="a"><display-name>Éspn</display-name></channel>
  <programme channel="a" start="20261231200000 +0000" stop="20261231230000 +0000"><title>Texas A&amp;M at LSU</title><sub-title>x</sub-title><previously-shown/></programme>
  <programme channel="a" start="20200101000000 +0000" stop="20200101010000 +0000"><title>Old</title></programme></tv>`;
  async function* chunks(b: Uint8Array) { for (let i = 0; i < b.length; i += 7) yield b.subarray(i, i + 7); }
  for (const bytes of [Buffer.from(xml), gzipSync(xml), Buffer.from(xml.slice(0, -20))]) {
    const g = await parseXmltv(chunks(bytes), NOW - 6 * H, NOW + 48 * H);
    const p = g.programmes.get('a')!;
    assert.equal(p.length, 1);
    assert.equal(p[0]!.title, 'Texas A&M at LSU');
    assert.equal(p[0]!.replay, true);
    assert.equal(g.names.get('espn'), 'a');
  }
  await assert.rejects(parseXmltv(chunks(Buffer.from('<html><p>Login</html>')), 0, NOW));
});
test('dates without a year work across New Year', () => {
  assert.equal(new Date(dateIn('Game 1/1', NOW)!).getUTCFullYear(), 2027);
  assert.equal(new Date(dateIn('Game Dec 31', Date.UTC(2027, 0, 1))!).getUTCFullYear(), 2026);
  assert.equal(dateIn('Raiders vs Chiefs 4:25', NOW), null);
});
test('scoreboard parsing', () => {
  const t = (homeAway: string, id: string) => ({ homeAway, score: '7', team: { id, displayName: `T ${id}`, location: 'T', name: id, abbreviation: id } });
  const ev = (id: string, type: object) => ({ id, date: '2026-12-31T20:25Z', name: 'x', competitions: [{ competitors: [t('home', 'H'), t('away', 'A')], status: { type },
    broadcasts: [{ market: 'national', names: ['CBS'] }], geoBroadcasts: [{ media: { shortName: 'CBS' } }, { media: { shortName: 'NFL+' } }] }] });
  const g = parseScoreboard({ events: [ev('1', { state: 'in', shortDetail: 'Q3' }), ev('2', { state: 'pre' }), ev('3', { state: 'post', name: 'STATUS_POSTPONED' }), { id: '4' }] }, 'nfl');
  assert.deepEqual(g.map((x) => [x.state, x.home.score]), [['live', '7'], ['upcoming', null], ['postponed', null]]);
  assert.deepEqual(g[0]!.broadcasts, ['CBS', 'NFL+']);
  assert.throws(() => parseScoreboard({ code: 404 }, 'nfl'));
});
test('settings are checked', () => {
  const ok = { API_TOKEN: 'x'.repeat(16), M3U_URLS: 'http://a, http://b' };
  assert.equal(loadConfig(ok).m3uUrls.length, 2);
  for (const bad of [{ API_TOKEN: 'short' }, { PASSWORD: 'short' }, { M3U_URLS: '' }, { LEAGUES: 'nlf' }, { MAX_STREAMS: 'two' }, { XTREAM_URL: 'http://a' }]) assert.throws(() => loadConfig({ ...ok, ...bad }));
});

test('games are requested one day at a time, and later days are not fetched again every poll', async () => {
  const seen: string[] = []; let down = false;
  const t = (homeAway: string, id: string) => ({ homeAway, team: { id, displayName: id } });
  const srv = createServer((q, r) => {
    const d = new URL(q.url!, 'http://x').searchParams.get('dates')!;
    seen.push(d);
    if (!/^\d{8}$/.test(d)) { r.writeHead(400).end(); return; } // what ESPN does with a range
    if (down && d === '20261231') { r.writeHead(500).end(); return; }
    r.end(JSON.stringify({ events: [{ id: d, date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}T20:00Z`, competitions: [{ competitors: [t('home', 'H'), t('away', 'A')] }] }] }));
  });
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  assert.equal((await fetchLeague('nfl', NOW, base)).length, 4);
  assert.deepEqual(seen.splice(0).sort(), ['20261230', '20261231', '20270101', '20270102']);
  down = true;
  assert.equal((await fetchLeague('nfl', NOW + 30_000, base)).length, 4, 'a failed day keeps its last good copy');
  assert.deepEqual(seen.sort(), ['20261230', '20261231']);
  srv.close();
});

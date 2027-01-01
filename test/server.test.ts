import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createReadStream, mkdtempSync, rmSync } from 'node:fs';
import { createServer, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { Library } from '../src/library.ts';
import { Player } from '../src/player.ts';
import { Store } from '../src/store.ts';
import { game, KC, LV } from './helpers.ts';

const dir = mkdtempSync(join(tmpdir(), 'matchday-'));
const token = 'test-token-1234567890';
const auth = { authorization: `Bearer ${token}` };
let broken = false, open = 0, peak = 0;
const live = new Set<ServerResponse>();

// A pretend IPTV provider: an Xtream login with live streams that arrive in real time.
const provider = createServer((req, res) => {
  const u = new URL(req.url!, 'http://x');
  if (broken) { res.writeHead(503).end(); return; }
  if (u.pathname === '/player_api.php') {
    const a = u.searchParams.get('action');
    res.end(JSON.stringify(a === 'get_live_categories' ? [{ category_id: '1', category_name: 'NFL' }]
      : [[1, 'Raiders vs Chiefs HD', 'g1'], [2, 'HEVC', null], [3, 'Dead', null], [4, 'Mystery', null]].map(([stream_id, name, epg_channel_id]) => ({ stream_id, name, epg_channel_id, category_id: 1 }))));
  } else if (u.pathname === '/xmltv.php') {
    res.end('<tv><channel id="g1"><display-name>x</display-name></channel></tv>');
  } else {
    const n = /(\d)\.ts$/.exec(u.pathname)?.[1];
    if (n === '3') { res.writeHead(404).end(); return; }
    open++; peak = Math.max(peak, open); live.add(res);
    res.on('close', () => { open--; live.delete(res); });
    const file = createReadStream(join(dir, n === '2' ? 'hevc.ts' : 'h264.ts'));
    file.on('data', (d) => res.write(d)); // then stay open, like a live channel
  }
});
let app: ReturnType<typeof buildApp>, library: Library, player: Player;
const g = game('nfl', LV, KC, Date.now() + 1_800_000);

before(async () => {
  const make = (out: string, ...v: string[]) => execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x180:r=25', '-f', 'lavfi', '-i', 'sine', '-t', '14', ...v, '-g', '25', '-f', 'mpegts', join(dir, out)]);
  make('h264.ts', '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'mp2');
  make('hevc.ts', '-c:v', 'libx265', '-preset', 'ultrafast', '-x265-params', 'log-level=none', '-pix_fmt', 'yuv420p', '-c:a', 'aac');
  await new Promise<void>((r) => provider.listen(0, '127.0.0.1', r));
  const config = loadConfig({ API_TOKEN: token, XTREAM_URL: `http://127.0.0.1:${(provider.address() as AddressInfo).port}`, XTREAM_USER: 'secretuser', XTREAM_PASS: 'secretpass', LEAGUES: 'nfl', DATA_DIR: join(dir, 'data') });
  const store = new Store(config.dataDir);
  library = new Library(config, store, { league: async () => { if (broken) throw new Error('down'); return [g]; } });
  player = new Player({ dir: join(dir, 'hls'), maxStreams: 1, userAgent: 'test', idleMs: 3_000, startMs: 15_000 });
  app = buildApp({ token, library, store, player });
  await library.refreshSources(); await library.refreshGames(true);
});
after(async () => { await player.close(); await app.close(); for (const r of live) r.destroy(); provider.close(); rmSync(dir, { recursive: true, force: true }); });

const call = (method: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, payload?: object) => app.inject({ method, url, headers: auth, ...(payload ? { payload } : {}) });
const idOf = (name: string) => library.channels.find((c) => c.name === name)!.id;
const probe = async (path: string) => {
  const base = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}`;
  const { execFile } = await import('node:child_process');
  return new Promise<string>((ok, no) => execFile('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_name,codec_tag_string', '-of', 'csv=p=0', base + path], (e, out) => e ? no(e) : ok(out)));
};

test('signing in is required everywhere except health, page and stream files', async () => {
  for (const url of ['/api/games', '/api/status', '/api/channels', '/nope']) assert.equal((await app.inject({ url })).statusCode, 401, url);
  assert.equal((await app.inject({ url: '/api/games', headers: { authorization: 'Bearer wrong' } })).statusCode, 401);
  assert.equal((await app.inject('/api/health')).statusCode, 200);
  assert.equal((await app.inject('/')).statusCode, 200);
});
test('games list the matched channel and never the provider login', async () => {
  const r = await call('GET', '/api/games');
  assert.equal(r.json().games[0].channels[0].name, 'Raiders vs Chiefs HD');
  for (const url of ['/api/games', '/api/channels', '/api/status']) assert.doesNotMatch((await call('GET', url)).body, /secret|127\.0\.0\.1/);
});
test('corrections apply at once and survive a restart', async () => {
  const c = await call('POST', '/api/corrections', { kind: 'pin', gameId: g.id, channelId: idOf('Mystery') });
  assert.equal(c.statusCode, 201);
  assert.equal((await call('GET', `/api/games/${g.id}`)).json().channels[0].confidence, 'pinned');
  assert.equal(new Store(join(dir, 'data')).corrections.length, 1);
  assert.equal((await call('DELETE', `/api/corrections/${c.json().id}`)).statusCode, 204);
  assert.equal((await call('POST', '/api/corrections', { kind: 'network', channelId: idOf('Mystery'), network: 'Nope' })).statusCode, 400);
});
test('an outage keeps the last good channels and games, and hides the login', async () => {
  broken = true;
  await library.refreshSources(); await library.refreshGames(true);
  broken = false;
  const s = await call('GET', '/api/status');
  assert.equal(s.json().channels, 4); assert.equal(s.json().games, 1);
  assert.ok(s.json().sources.some((x: { ok: boolean }) => !x.ok));
  assert.doesNotMatch(s.body, /secret/);
});
test('plays H.264 and HEVC, changing channel on a single provider connection', async () => {
  await app.listen({ port: 0, host: '127.0.0.1' });
  const a = await call('POST', '/api/play', { channelId: idOf('Raiders vs Chiefs HD'), clientId: 'tv' });
  assert.equal(a.statusCode, 200, a.body);
  assert.match(await probe(a.json().hlsPath), /h264[\s\S]*aac/); // mp2 sound was converted
  const busy = await call('POST', '/api/play', { channelId: idOf('HEVC'), clientId: 'phone' });
  assert.equal(busy.statusCode, 409);
  const b = await call('POST', '/api/play', { channelId: idOf('HEVC'), clientId: 'tv' });
  assert.equal(b.statusCode, 200, b.body);
  assert.match(await probe(b.json().hlsPath), /hevc,hvc1/);
  assert.equal((await app.inject(a.json().hlsPath)).statusCode, 404);
  assert.equal((await app.inject(b.json().hlsPath.replace('index.m3u8', '..%2f..%2fdata%2fstate.json'))).statusCode, 404);
  assert.equal(peak, 1, 'never two provider connections at once');
});
test('two screens share one stream; leaving and idling close it', async () => {
  const x = await call('POST', '/api/play', { channelId: idOf('HEVC'), clientId: 'phone' });
  assert.equal(x.statusCode, 200);
  await call('DELETE', '/api/play/tv');
  assert.equal(player.active.length, 1);
  await call('DELETE', '/api/play/phone');
  assert.equal(player.active.length, 0);
  await call('POST', '/api/play', { channelId: idOf('Mystery'), clientId: 'tv' });
  await new Promise((r) => setTimeout(r, 7_000));
  assert.equal(player.active.length, 0);
});
test('a dead channel gives a clear error and frees the connection', async () => {
  const r = await call('POST', '/api/play', { channelId: idOf('Dead'), clientId: 'tv' });
  assert.equal(r.statusCode, 502);
  assert.equal(player.active.length, 0);
});
test('fast channel surfing ends on the last channel', async () => {
  const r = await Promise.all(['Raiders vs Chiefs HD', 'HEVC', 'Mystery'].map((n) => call('POST', '/api/play', { channelId: idOf(n), clientId: 'tv' })));
  assert.equal(r[2]!.statusCode, 200, r[2]!.body);
  assert.deepEqual(player.active, [{ channelId: idOf('Mystery'), viewers: 1 }]);
  assert.equal(peak, 1);
});
test('a new channel waits for a stream the idle timer is still closing', async () => {
  for (let i = 0; i < 3; i++) {
    await call('POST', '/api/play', { channelId: idOf('Mystery'), clientId: 'tv' });
    while (player.active.length) await new Promise((r) => setTimeout(r, 5)); // idle timer has just let go
    assert.equal((await call('POST', '/api/play', { channelId: idOf('HEVC'), clientId: 'phone' })).statusCode, 200);
    await call('DELETE', '/api/play/phone');
  }
  assert.equal(peak, 1);
});
test('dashboard files are served with a strict policy, and nothing else is', async () => {
  const page = await app.inject('/');
  assert.match(String(page.headers['content-security-policy']), /script-src 'self'/);
  for (const m of page.body.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) assert.equal((await app.inject(m[1]!)).statusCode, 200, m[1]);
  const css = (await app.inject('/assets/app.css')).body;
  for (const m of css.matchAll(/url\((\/assets\/[^)]+)\)/g)) assert.equal((await app.inject(m[1]!)).statusCode, 200, m[1]);
  const etag = String((await app.inject('/assets/app.js')).headers.etag);
  assert.equal((await app.inject({ url: '/assets/app.js', headers: { 'if-none-match': etag } })).statusCode, 304);
  for (const url of ['/assets/..%2fpackage.json', '/assets/state.json']) assert.equal((await app.inject(url)).statusCode, 404);
});
test('guide, starred channels and corrections carry names', async () => {
  const id = idOf('Mystery');
  assert.equal((await call('GET', '/api/guide?hours=3')).json().total, 0);
  assert.equal((await call('GET', '/api/guide?from=nonsense')).statusCode, 400);
  await call('PUT', '/api/favorites', { teamIds: [`channel:${id}`] });
  assert.deepEqual((await call('GET', '/api/channels?starred=true')).json().channels.map((c: { name: string }) => c.name), ['Mystery']);
  const c = await call('POST', '/api/corrections', { kind: 'network', channelId: id, network: 'ESPN' });
  assert.equal((await call('GET', '/api/corrections')).json().corrections[0].channelName, 'Mystery');
  await call('DELETE', `/api/corrections/${c.json().id}`);
});
test('a device without HEVC gets H.264 instead', async () => {
  const r = await call('POST', '/api/play', { channelId: idOf('HEVC'), clientId: 'web', hevc: false, ac3: false });
  assert.equal(r.statusCode, 200, r.body);
  assert.match(await probe(r.json().hlsPath), /h264[\s\S]*aac/);
  await call('DELETE', '/api/play/web');
  assert.equal(peak, 1);
});

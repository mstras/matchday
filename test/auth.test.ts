import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/app.ts';
import { applyFixedPassword } from '../src/auth.ts';
import { loadConfig } from '../src/config.ts';
import { Library } from '../src/library.ts';
import { Player } from '../src/player.ts';
import { Store } from '../src/store.ts';

async function server(opts: { dir?: string; token?: string; fixed?: string } = {}) {
  const dir = opts.dir ?? mkdtempSync(join(tmpdir(), 'matchday-auth-'));
  const store = new Store(dir);
  await applyFixedPassword(store, opts.fixed ?? '');
  const library = new Library(loadConfig({ M3U_URLS: 'http://x.test/a' }), store);
  const player = new Player({ dir: join(dir, 'hls'), maxStreams: 1, userAgent: 'x' });
  const app = buildApp({ token: opts.token ?? '', fixedPassword: !!opts.fixed, library, store, player });
  const post = (url: string, payload: object, headers = {}) => app.inject({ method: 'POST', url, payload, headers });
  const get = (url: string, headers = {}) => app.inject({ url, headers });
  return { dir, app, post, get };
}
const cookieOf = (r: { headers: Record<string, unknown> }) => String(r.headers['set-cookie']).split(';')[0]!;
const PW = 'correct horse';

test('first visit creates the password, and it keeps working after a restart', async () => {
  const s = await server();
  assert.deepEqual((await s.get('/api/session')).json(), { signedIn: false, setup: 'ready' });
  assert.equal((await s.post('/api/login', { password: PW })).statusCode, 409);
  assert.equal((await s.post('/api/setup', { password: 'short' })).statusCode, 400);
  const made = await s.post('/api/setup', { password: PW });
  assert.match(String(made.headers['set-cookie']), /HttpOnly; SameSite=Strict/);
  assert.ok(!made.body.includes('token'), 'browsers never see the key');
  assert.equal((await s.post('/api/setup', { password: 'someone else' })).statusCode, 409);
  const again = await server({ dir: s.dir });
  assert.equal((await again.get('/api/games', { cookie: cookieOf(made) })).statusCode, 200);
  assert.equal((await again.post('/api/login', { password: PW })).statusCode, 200);
  const file = readFileSync(join(s.dir, 'state.json'), 'utf8');
  assert.ok(!file.includes(PW) && !file.includes(cookieOf(made).split('=')[1]!));
  assert.equal(statSync(join(s.dir, 'state.json')).mode & 0o077, 0);
});
test('setup is refused through a proxy or from the internet', async () => {
  const s = await server();
  for (const h of ['x-forwarded-for', 'cf-connecting-ip', 'x-real-ip']) assert.equal((await s.post('/api/setup', { password: PW }, { [h]: '192.168.1.5' })).statusCode, 403, h);
  const far = await s.app.inject({ method: 'POST', url: '/api/setup', payload: { password: PW }, remoteAddress: '8.8.8.8' });
  assert.equal(far.statusCode, 403);
  assert.equal((await s.get('/api/session', { 'x-forwarded-for': '1.2.3.4' })).json().setup, 'home-only');
  assert.equal((await s.app.inject({ method: 'POST', url: '/api/setup', payload: { password: PW }, remoteAddress: '::ffff:172.18.0.1' })).statusCode, 200);
});
test('apps sign in with the same password, and can be signed out', async () => {
  const s = await server();
  const cookie = cookieOf(await s.post('/api/setup', { password: PW }));
  const token = (await s.post('/api/login', { password: PW, device: 'Living room Apple TV' })).json().token;
  const app = { authorization: `Bearer ${token}` };
  assert.equal((await s.get('/api/games', app)).statusCode, 200);
  const d = (await s.get('/api/devices', { cookie })).json().devices;
  const tv = d.find((x: { name: string }) => x.name === 'Living room Apple TV');
  assert.equal(d.filter((x: { current: boolean }) => x.current).length, 1);
  await s.app.inject({ method: 'DELETE', url: `/api/devices/${tv.id}`, headers: { cookie } });
  assert.equal((await s.get('/api/games', app)).statusCode, 401);
  await s.post('/api/logout', {}, { cookie });
  assert.equal((await s.get('/api/games', { cookie })).statusCode, 401);
});
test('changing the password signs out other devices only', async () => {
  const s = await server();
  const a = cookieOf(await s.post('/api/setup', { password: PW })), b = cookieOf(await s.post('/api/login', { password: PW }));
  const change = (current: string) => s.app.inject({ method: 'PUT', url: '/api/password', headers: { cookie: a }, payload: { current, password: 'brand new one' } });
  assert.equal((await change('wrong')).statusCode, 403);
  assert.equal((await change(PW)).statusCode, 204);
  assert.deepEqual([(await s.get('/api/games', { cookie: a })).statusCode, (await s.get('/api/games', { cookie: b })).statusCode], [200, 401]);
  assert.equal((await s.post('/api/login', { password: PW })).statusCode, 403);
});
test('guessing is slowed, even in a burst, and signed-in devices are unaffected', async () => {
  const s = await server();
  const cookie = cookieOf(await s.post('/api/setup', { password: PW }));
  const codes = (await Promise.all(Array.from({ length: 30 }, () => s.post('/api/login', { password: 'guess' })))).map((r) => r.statusCode);
  assert.ok(codes.filter((c) => c === 403).length <= 9 && codes.includes(429), codes.join());
  assert.equal((await s.post('/api/login', { password: PW })).statusCode, 429);
  assert.equal((await s.get('/api/games', { cookie })).statusCode, 200);
});
test("another site can't use the browser's sign-in to change things", async () => {
  const s = await server();
  const cookie = cookieOf(await s.post('/api/setup', { password: PW }));
  const code = async (site: string) => (await s.app.inject({ method: 'PUT', url: '/api/favorites', payload: { teamIds: [] }, headers: { cookie, 'sec-fetch-site': site } })).statusCode;
  assert.deepEqual([await code('same-origin'), await code('same-site'), await code('cross-site')], [200, 401, 401]);
});
test('a password in the settings replaces a forgotten one; the old API token still works', async () => {
  const s = await server();
  const old = cookieOf(await s.post('/api/setup', { password: PW }));
  const t = await server({ dir: s.dir, fixed: 'from settings', token: 'script-token-123456' });
  assert.equal((await t.get('/api/games', { cookie: old })).statusCode, 401);
  const c = cookieOf(await t.post('/api/login', { password: 'from settings' }));
  assert.equal((await t.app.inject({ method: 'PUT', url: '/api/password', headers: { cookie: c }, payload: { current: 'from settings', password: 'another one' } })).statusCode, 409);
  assert.equal((await t.get('/api/games', { authorization: 'Bearer script-token-123456' })).statusCode, 200);
  const u = await server({ dir: s.dir, fixed: 'from settings' });
  assert.equal((await u.get('/api/games', { cookie: c })).statusCode, 200, 'a restart keeps devices signed in');
  assert.equal((await u.get('/api/games', { authorization: 'Bearer script-token-123456' })).statusCode, 401);
});

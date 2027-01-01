import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Session, Store } from './store.ts';

const derive = promisify(scrypt) as (password: string, salt: string, length: number) => Promise<Buffer>;
const digest = (s: string) => createHash('sha256').update(s).digest('hex');
const COOKIE = 'matchday_session';
const YEAR = 365 * 24 * 3600;
const DAY = 86_400_000;
const field = { type: 'string', minLength: 1, maxLength: 200 } as const;

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  return { salt, hash: (await derive(password, salt, 32)).toString('hex') };
}
async function matches(password: string, saved: { salt: string; hash: string } | null) {
  if (!saved) return false;
  return timingSafeEqual(await derive(password, saved.salt, 32), Buffer.from(saved.hash, 'hex'));
}

/** A password in the server settings wins. Changing it there signs every device out. */
export async function applyFixedPassword(store: Store, password: string) {
  if (password && !(await matches(password, store.password))) store.setPassword(await hashPassword(password), null);
}

/** True for a request straight from the home network, not one passed on by a proxy or tunnel. */
function fromHome(req: FastifyRequest) {
  if (['x-forwarded-for', 'x-real-ip', 'forwarded', 'cf-connecting-ip', 'x-forwarded-host'].some((h) => req.headers[h])) return false;
  const ip = req.ip.replace(/^::ffff:/, '');
  return /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|100\.(6[4-9]|[789]\d|1[01]\d|12[0-7])\.)/.test(ip) || ip === '::1' || /^f[cd]|^fe80:/i.test(ip);
}
function deviceName(req: FastifyRequest) {
  const ua = String(req.headers['user-agent'] ?? '');
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X/.test(ua) ? 'Mac' : /CrOS/.test(ua) ? 'ChromeOS' : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox\/|FxiOS/.test(ua) ? 'Firefox' : /Chrome\/|CriOS/.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return [browser, os].filter(Boolean).join(' on ') || 'Unknown device';
}

export function addAuth(app: FastifyInstance, store: Store, opts: { token: string; fixedPassword: boolean }) {
  const apiToken = opts.token ? digest(opts.token) : null;
  let failures = 0, blockedUntil = 0;

  const given = (req: FastifyRequest): { key: string; cookie: boolean } | null => {
    const bearer = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1];
    if (bearer) return { key: bearer, cookie: false };
    const c = new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(req.headers.cookie ?? '')?.[1];
    return c ? { key: c, cookie: true } : null;
  };
  /** Looked up by hash, so neither the saved file nor response timing gives a session away. */
  const sessionOf = (req: FastifyRequest): Session | null => {
    const g = given(req), hash = g && digest(g.key);
    return store.sessions.find((s) => s.hash === hash) ?? null;
  };
  const allowed = (req: FastifyRequest) => {
    const g = given(req);
    if (!g) return false;
    if (!g.cookie && apiToken && digest(g.key) === apiToken) return true;
    const s = sessionOf(req);
    if (!s) return false;
    // A page on another site can't use this browser's sign-in to change things.
    const site = req.headers['sec-fetch-site'];
    if (g.cookie && req.method !== 'GET' && site && site !== 'same-origin' && site !== 'none') return false;
    if (Date.now() - s.lastUsed > DAY) store.touchSession(s.id);
    return true;
  };
  const cookie = (req: FastifyRequest, value: string, age: number) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}`;
  const signIn = (req: FastifyRequest, reply: FastifyReply, device?: string) => {
    const key = randomBytes(32).toString('base64url');
    store.addSession({ id: randomUUID(), hash: digest(key), name: device?.trim() || deviceName(req), created: Date.now(), lastUsed: Date.now() });
    if (device) return { token: key }; // apps keep their own token; browsers get a cookie that page scripts can't read
    reply.header('set-cookie', cookie(req, key, YEAR));
    return { ok: true };
  };
  /** Slows guessing: after 8 wrong passwords in a row, everyone waits a minute between tries. */
  const check = async (password: string, reply: FastifyReply) => {
    if (Date.now() < blockedUntil) { void reply.code(429).send({ error: 'Too many wrong passwords. Wait a minute and try again.' }); return false; }
    if (failures >= 8) blockedUntil = Date.now() + 60_000;
    failures++; // counted before checking, so a burst of guesses can't slip through together
    if (await matches(password, store.password)) { failures = 0; blockedUntil = 0; return true; }
    void reply.code(403).send({ error: "That password isn't right." });
    return false;
  };

  const OPEN = new Set(['/', '/api/health', '/api/session', '/api/login', '/api/setup']);
  app.addHook('onRequest', async (req, reply) => {
    const path = req.routeOptions.url ?? '';
    if (OPEN.has(path) || path.startsWith('/hls/') || path.startsWith('/assets/')) return;
    if (!allowed(req)) return reply.code(401).send({ error: 'Sign in to continue' });
  });

  app.get('/api/session', (req) => ({ signedIn: allowed(req), setup: store.password ? null : fromHome(req) ? 'ready' : 'home-only' }));
  app.post<{ Body: { password: string; device?: string } }>('/api/setup', {
    schema: { body: { type: 'object', required: ['password'], properties: { password: { ...field, minLength: 8 }, device: field } } },
  }, async (req, reply) => {
    if (!fromHome(req)) return reply.code(403).send({ error: 'Create the password from your home network, using the server\'s local address.' });
    const made = await hashPassword(req.body.password);
    if (store.password) return reply.code(409).send({ error: 'A password is already set. Sign in with it.' });
    store.setPassword(made, null);
    return signIn(req, reply, req.body.device);
  });
  app.post<{ Body: { password: string; device?: string } }>('/api/login', {
    schema: { body: { type: 'object', required: ['password'], properties: { password: field, device: field } } },
  }, async (req, reply) => {
    if (!store.password) return reply.code(409).send({ error: 'No password has been created yet. Open the dashboard at home to create one.' });
    return (await check(req.body.password, reply)) ? signIn(req, reply, req.body.device) : reply;
  });
  app.post('/api/logout', (req, reply) => {
    const s = sessionOf(req);
    if (s) store.removeSession(s.id);
    return reply.header('set-cookie', cookie(req, '', 0)).code(204).send();
  });
  app.put<{ Body: { current: string; password: string } }>('/api/password', {
    schema: { body: { type: 'object', required: ['current', 'password'], properties: { current: field, password: { ...field, minLength: 8 } } } },
  }, async (req, reply) => {
    if (opts.fixedPassword) return reply.code(409).send({ error: "The password is set in the server's settings (PASSWORD). Change it there." });
    if (!(await check(req.body.current, reply))) return reply;
    store.setPassword(await hashPassword(req.body.password), sessionOf(req)?.id ?? null);
    return reply.code(204).send();
  });
  app.get('/api/devices', (req) => {
    const mine = sessionOf(req)?.id;
    return { passwordFixed: opts.fixedPassword, devices: [...store.sessions].sort((a, b) => b.lastUsed - a.lastUsed)
      .map((s) => ({ id: s.id, name: s.name, signedIn: new Date(s.created).toISOString(), lastUsed: new Date(s.lastUsed).toISOString(), current: s.id === mine })) };
  });
  app.delete<{ Params: { id: string } }>('/api/devices/:id', (req, reply) =>
    (store.removeSession(req.params.id) ? reply.code(204).send() : reply.code(404).send({ error: 'That device is already signed out' })));
}

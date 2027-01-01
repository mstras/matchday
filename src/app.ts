import { createHash, timingSafeEqual } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import Fastify, { type FastifyReply, type FastifyRequest } from 'fastify';
import type { Game } from './types.ts';
import type { Library } from './library.ts';
import type { Store } from './store.ts';
import { PlayError, type Player } from './player.ts';
import { LEAGUES } from './espn.ts';
import { NETWORKS, networkById } from './networks.ts';
import { normalize } from './text.ts';
import { missedChannels } from './missed.ts';

const TYPES: Record<string, string> = { html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8', woff2: 'font/woff2', svg: 'image/svg+xml' };
const asset = (path: string) => {
  const data = readFileSync(new URL(`../${path}`, import.meta.url));
  return { data, type: TYPES[path.split('.').at(-1)!]!, etag: `"${createHash('sha1').update(data).digest('hex').slice(0, 16)}"` };
};
const ASSETS = new Map([
  ['', asset('public/index.html')], ['app.css', asset('public/app.css')], ['app.js', asset('public/app.js')], ['icon.svg', asset('public/icon.svg')],
  ['hls.js', asset('node_modules/hls.js/dist/hls.min.js')],
  ...['geist', 'sofia-sans-condensed'].flatMap((f) => ['latin', 'latin-ext'].map((s) => [`${f}-${s}.woff2`, asset(`public/fonts/${f}-${s}-wght-normal.woff2`)] as const)),
]);
export const VERSION: string = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version;
const digest = (s: string) => createHash('sha256').update(s).digest();
const HOUR = 3_600_000;
const ORDER = { live: 0, upcoming: 1, final: 2, postponed: 3 };
const text = { type: 'string', minLength: 1, maxLength: 200 } as const;
const body = (properties: Record<string, unknown>) => ({ schema: { body: { type: 'object', required: Object.keys(properties), properties } } });

export function buildApp(d: { token: string; library: Library; store: Store; player: Player }) {
  const { library, store, player } = d;
  const app = Fastify({ bodyLimit: 100_000 });
  const want = digest(d.token);
  const iso = (t: number) => new Date(t).toISOString();

  app.addHook('onRequest', async (req, reply) => {
    const path = req.routeOptions.url ?? '';
    if (path === '/' || path === '/api/health' || path.startsWith('/hls/') || path.startsWith('/assets/')) return;
    const given = /^Bearer (.+)$/i.exec(req.headers.authorization ?? '')?.[1] ?? '';
    if (!timingSafeEqual(digest(given), want)) return reply.code(401).send({ error: 'Wrong or missing API token' });
  });
  app.setErrorHandler((e: Error & { statusCode?: number }, _req, reply) => {
    if (e instanceof PlayError) return reply.code(e.status).send({ error: e.message });
    if (e.statusCode && e.statusCode < 500) return reply.code(e.statusCode).send({ error: e.message });
    console.error(e.stack);
    return reply.code(500).send({ error: 'Something went wrong on the server' });
  });
  app.setNotFoundHandler((_q, reply) => reply.code(404).send({ error: 'Not found' }));

  const sendAsset = (req: FastifyRequest, reply: FastifyReply, name: string) => {
    const a = ASSETS.get(name);
    if (!a) return reply.code(404).send({ error: 'Not found' });
    reply.header('cache-control', 'no-cache').header('etag', a.etag).header('x-content-type-options', 'nosniff').header('referrer-policy', 'no-referrer');
    if (!name) reply.header('content-security-policy', "default-src 'none'; style-src 'self'; script-src 'self'; connect-src 'self'; font-src 'self'; img-src * data:; media-src 'self' blob:; worker-src blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    if (req.headers['if-none-match'] === a.etag) return reply.code(304).send();
    return reply.type(a.type).send(a.data);
  };

  const game = (g: Game) => ({
    id: g.id, kind: g.kind, league: g.league, sport: g.sport, title: g.title, subtitle: g.subtitle, start: iso(g.start), end: iso(g.end), allDay: g.allDay,
    state: g.state, detail: g.detail, home: g.home, away: g.away, bouts: g.kind === 'event' ? g.bouts : [], broadcasts: g.broadcasts, leagueName: LEAGUES[g.league]!.name,
    favorite: store.favorites.includes(`league:${g.league}`) || [g.home, g.away].some((t) => t && store.favorites.includes(t.id)),
    channels: (library.matches.get(g.id) ?? []).flatMap((m) => {
      const c = library.channel(m.channelId);
      return c ? [{ id: c.id, name: c.name, group: c.group, logo: c.logo, quality: c.quality, confidence: m.confidence, reasons: m.reasons, airs: m.airs && { start: iso(m.airs.start), stop: iso(m.airs.stop) } }] : [];
    }),
  });

  app.get<{ Params: { name?: string } }>('/assets/:name', (req, reply) => sendAsset(req, reply, req.params.name!));
  app.get('/', (req, reply) => sendAsset(req, reply, ''));
  app.get('/api/health', () => ({ ok: true, apiVersion: 1, version: VERSION }));
  app.get('/api/status', () => ({
    version: VERSION,
    channels: library.channels.length, games: library.games.filter((g) => !g.quiet).length,
    gamesWithChannels: library.games.filter((g) => !g.quiet && library.matches.get(g.id)?.length).length,
    sources: [...library.status.values()].map((s) => ({ ...s, lastSuccess: s.lastSuccess && iso(s.lastSuccess) })), playing: player.active.map((p) => ({ ...p, channelName: library.channel(p.channelId)?.name ?? null })),
  }));
  app.get('/api/leagues', () => ({ leagues: Object.entries(LEAGUES).map(([id, l]) => ({ id, name: l.name, sport: l.path.split('/')[0] })) }));
  app.get('/api/networks', () => ({ networks: NETWORKS.map((n) => n.id) }));

  app.get<{ Querystring: { league?: string; hours?: number } }>('/api/games', {
    schema: { querystring: { type: 'object', properties: { league: text, hours: { type: 'number', minimum: 1, maximum: 72, default: 24 } } } },
  }, (req) => {
    const now = Date.now();
    const games = library.games
      .filter((g) => (!req.query.league || g.league === req.query.league)
        && (!g.quiet || !!library.matches.get(g.id)?.length)
        && (g.state === 'live' || (g.end > now - 8 * HOUR && g.start < now + req.query.hours! * HOUR)))
      .map(game)
      .sort((a, b) => ORDER[a.state] - ORDER[b.state] || Number(b.favorite) - Number(a.favorite) || Number(a.allDay) - Number(b.allDay) || a.start.localeCompare(b.start) || a.id.localeCompare(b.id));
    return { generatedAt: iso(now), games };
  });
  app.get<{ Params: { id: string } }>('/api/games/:id', (req, reply) => {
    const g = library.games.find((x) => x.id === req.params.id);
    return g ? game(g) : reply.code(404).send({ error: 'That game is no longer listed' });
  });

  app.get<{ Querystring: { q?: string; group?: string; offset?: number; limit?: number; starred?: boolean } }>('/api/channels', {
    schema: { querystring: { type: 'object', properties: {
      q: { type: 'string', maxLength: 100 }, group: { type: 'string', maxLength: 200 },
      offset: { type: 'integer', minimum: 0, default: 0 }, limit: { type: 'integer', minimum: 1, maximum: 500, default: 100 }, starred: { type: 'boolean' } } } },
  }, (req) => {
    const { q, group, offset, limit } = req.query;
    const words = normalize(q ?? '').split(' ').filter(Boolean);
    const now = Date.now();
    const found = library.channels.filter((c) => (!group || c.group === group) && (!req.query.starred || store.favorites.includes(`channel:${c.id}`)) && words.every((w) => normalize(c.name).includes(w)));
    return { total: found.length, channels: found.slice(offset, offset! + limit!).map((c) => {
      const [current, next] = library.programmesFor(c).filter((p) => p.stop > now);
      const show = (p?: typeof current) => p ? { title: p.title, subtitle: p.subtitle, start: iso(p.start), stop: iso(p.stop) } : null;
      const onNow = current && current.start <= now;
      return { id: c.id, name: c.name, group: c.group, logo: c.logo, quality: c.quality, now: show(onNow ? current : undefined), next: show(onNow ? next : current) };
    }) };
  });
  app.get<{ Querystring: { from?: string; hours?: number; q?: string; group?: string; offset?: number; limit?: number } }>('/api/guide', {
    schema: { querystring: { type: 'object', properties: {
      from: { type: 'string', maxLength: 40 }, hours: { type: 'number', minimum: 1, maximum: 24, default: 3 }, q: { type: 'string', maxLength: 100 },
      group: { type: 'string', maxLength: 200 }, offset: { type: 'integer', minimum: 0, default: 0 }, limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 } } } },
  }, (req, reply) => {
    const { q, group, offset, limit, hours } = req.query;
    const from = req.query.from ? Date.parse(req.query.from) : Date.now();
    if (Number.isNaN(from)) return reply.code(400).send({ error: 'from must be a date and time' });
    const to = from + hours! * HOUR;
    const words = normalize(q ?? '').split(' ').filter(Boolean);
    const found = library.channels.filter((c) => (!group || c.group === group)
      && library.programmesFor(c).some((p) => p.stop > from && p.start < to && (!words.length || words.every((w) => normalize(`${c.name} ${p.title} ${p.subtitle}`).includes(w)))));
    return { from: iso(from), to: iso(to), total: found.length, channels: found.slice(offset, offset! + limit!).map((c) => ({
      id: c.id, name: c.name, group: c.group, logo: c.logo, quality: c.quality,
      programmes: library.programmesFor(c).filter((p) => p.stop > from && p.start < to).map((p) => ({ title: p.title, subtitle: p.subtitle, start: iso(p.start), stop: iso(p.stop) })),
    })) };
  });
  app.get('/api/missed', () => missedChannels(library.channels, library.matches, Date.now(), new Set(store.corrections.map((c) => c.channelId))));
  app.get('/api/groups', () => ({ groups: [...new Set(library.channels.map((c) => c.group).filter(Boolean))] }));

  app.post<{ Body: { channelId: string; clientId: string; hevc?: boolean; ac3?: boolean } }>('/api/play', {
    schema: { body: { type: 'object', required: ['channelId', 'clientId'], properties: { channelId: text, clientId: text, hevc: { type: 'boolean' }, ac3: { type: 'boolean' } } } },
  }, async (req, reply) => {
    const c = library.channel(req.body.channelId);
    if (!c) return reply.code(404).send({ error: 'That channel is no longer in your playlist' });
    return { hlsPath: `/hls/${await player.play(c, req.body.clientId, { hevc: req.body.hevc ?? true, ac3: req.body.ac3 ?? true })}/index.m3u8` };
  });
  app.delete<{ Params: { clientId: string } }>('/api/play/:clientId', async (req, reply) => {
    await player.leave(req.params.clientId);
    return reply.code(204).send();
  });
  app.get<{ Params: { session: string; file: string } }>('/hls/:session/:file', (req, reply) => {
    const { session, file } = req.params;
    const path = player.file(session, file);
    if (!path) return reply.code(404).send({ error: 'This stream has ended' });
    return reply.header('cache-control', file.endsWith('.m3u8') ? 'no-store' : 'private, max-age=60')
      .type(file.endsWith('.m3u8') ? 'application/vnd.apple.mpegurl' : file.endsWith('.ts') ? 'video/mp2t' : 'video/mp4')
      .send(createReadStream(path));
  });

  app.get('/api/favorites', () => ({ teamIds: store.favorites }));
  app.put<{ Body: { teamIds: string[] } }>('/api/favorites', body({ teamIds: { type: 'array', maxItems: 500, items: text } }), (req) => {
    store.setFavorites(req.body.teamIds);
    return { teamIds: store.favorites };
  });
  app.get('/api/corrections', () => ({ corrections: store.corrections.map((c) => ({
    ...c, channelName: library.channel(c.channelId)?.name ?? null,
    gameTitle: c.kind === 'network' ? null : library.games.find((g) => g.id === c.gameId)?.title ?? null,
  })) }));
  app.post<{ Body: { kind: 'pin' | 'block' | 'network'; channelId: string; gameId?: string; network?: string | null } }>('/api/corrections', {
    schema: { body: { type: 'object', required: ['kind', 'channelId'], properties: {
      kind: { enum: ['pin', 'block', 'network'] }, channelId: text, gameId: text, network: { type: ['string', 'null'] } } } },
  }, (req, reply) => {
    const { kind, channelId, gameId, network } = req.body;
    if (!library.channel(channelId)) return reply.code(404).send({ error: 'Unknown channel' });
    let added;
    if (kind === 'network') {
      if (network === undefined || (network !== null && !networkById(network))) return reply.code(400).send({ error: 'network must be a name from /api/networks, or null' });
      added = store.addCorrection({ kind, channelId, network });
    } else {
      if (!gameId || !library.games.some((g) => g.id === gameId)) return reply.code(404).send({ error: 'Unknown game' });
      added = store.addCorrection({ kind, channelId, gameId });
    }
    library.rematch();
    return reply.code(201).send(added);
  });
  app.delete<{ Params: { id: string } }>('/api/corrections/:id', (req, reply) => {
    if (!store.removeCorrection(req.params.id)) return reply.code(404).send({ error: 'Unknown correction' });
    library.rematch();
    return reply.code(204).send();
  });
  app.post('/api/refresh', async () => { await Promise.all([library.refreshSources(), library.refreshGames(true)]); return { ok: true }; });
  return app;
}

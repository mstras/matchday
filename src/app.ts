import { createHash, timingSafeEqual } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import Fastify from 'fastify';
import type { Game } from './types.ts';
import type { Library } from './library.ts';
import type { Store } from './store.ts';
import { PlayError, type Player } from './player.ts';
import { LEAGUES } from './espn.ts';
import { NETWORKS, networkById } from './networks.ts';
import { normalize } from './text.ts';
import { missedChannels } from './missed.ts';

const page = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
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
    if (path === '/' || path === '/api/health' || path.startsWith('/hls/')) return;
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

  const game = (g: Game) => ({
    id: g.id, kind: g.kind, league: g.league, sport: g.sport, title: g.title, subtitle: g.subtitle, start: iso(g.start), end: iso(g.end), allDay: g.allDay,
    state: g.state, detail: g.detail, home: g.home, away: g.away, bouts: g.kind === 'event' ? g.bouts : [], broadcasts: g.broadcasts, leagueName: LEAGUES[g.league]!.name,
    favorite: store.favorites.includes(`league:${g.league}`) || [g.home, g.away].some((t) => t && store.favorites.includes(t.id)),
    channels: (library.matches.get(g.id) ?? []).flatMap((m) => {
      const c = library.channel(m.channelId);
      return c ? [{ id: c.id, name: c.name, group: c.group, logo: c.logo, quality: c.quality, confidence: m.confidence, reasons: m.reasons, airs: m.airs && { start: iso(m.airs.start), stop: iso(m.airs.stop) } }] : [];
    }),
  });

  app.get('/', (_q, reply) => reply
    .header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
    .type('text/html; charset=utf-8').send(page));
  app.get('/api/health', () => ({ ok: true, apiVersion: 1 }));
  app.get('/api/status', () => ({
    channels: library.channels.length, games: library.games.filter((g) => !g.quiet).length,
    gamesWithChannels: library.games.filter((g) => !g.quiet && library.matches.get(g.id)?.length).length,
    sources: [...library.status.values()].map((s) => ({ ...s, lastSuccess: s.lastSuccess && iso(s.lastSuccess) })), playing: player.active,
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

  app.get<{ Querystring: { q?: string; group?: string; offset?: number; limit?: number } }>('/api/channels', {
    schema: { querystring: { type: 'object', properties: {
      q: { type: 'string', maxLength: 100 }, group: { type: 'string', maxLength: 200 },
      offset: { type: 'integer', minimum: 0, default: 0 }, limit: { type: 'integer', minimum: 1, maximum: 500, default: 100 } } } },
  }, (req) => {
    const { q, group, offset, limit } = req.query;
    const words = normalize(q ?? '').split(' ').filter(Boolean);
    const now = Date.now();
    const found = library.channels.filter((c) => (!group || c.group === group) && words.every((w) => normalize(c.name).includes(w)));
    return { total: found.length, channels: found.slice(offset, offset! + limit!).map((c) => {
      const [current, next] = library.programmesFor(c).filter((p) => p.stop > now);
      const show = (p?: typeof current) => p ? { title: p.title, subtitle: p.subtitle, start: iso(p.start), stop: iso(p.stop) } : null;
      const onNow = current && current.start <= now;
      return { id: c.id, name: c.name, group: c.group, logo: c.logo, quality: c.quality, now: show(onNow ? current : undefined), next: show(onNow ? next : current) };
    }) };
  });
  app.get('/api/missed', () => missedChannels(library.channels, library.matches, Date.now()));
  app.get('/api/groups', () => ({ groups: [...new Set(library.channels.map((c) => c.group).filter(Boolean))] }));

  app.post<{ Body: { channelId: string; clientId: string } }>('/api/play', body({ channelId: text, clientId: text }), async (req, reply) => {
    const c = library.channel(req.body.channelId);
    if (!c) return reply.code(404).send({ error: 'That channel is no longer in your playlist' });
    return { hlsPath: `/hls/${await player.play(c, req.body.clientId)}/index.m3u8` };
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
  app.get('/api/corrections', () => ({ corrections: store.corrections }));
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

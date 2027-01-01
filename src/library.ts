import type { Channel, Game, Match, Programme } from './types.ts';
import type { Config } from './config.ts';
import type { Store } from './store.ts';
import { get, getText } from './net.ts';
import { makeIds, parseM3u } from './m3u.ts';
import { loadXtream } from './xtream.ts';
import { emptyGuide, parseXmltv, type Guide } from './xmltv.ts';
import { fetchLeague, LEAGUES, TEAM_SPORTS } from './espn.ts';
import { matchAll } from './matcher.ts';
import { normalize } from './text.ts';

const MIN = 60_000, HOUR = 60 * MIN;
export type SourceStatus = { name: string; ok: boolean; lastSuccess: number | null; error: string | null; count: number };
type Loaders = { league: (id: string, now: number) => Promise<Game[]> };

/** Holds channels, guide and games in memory. A failed refresh keeps the last good copy. */
export class Library {
  channels: Channel[] = [];
  games: Game[] = [];
  matches = new Map<string, Match[]>();
  status = new Map<string, SourceStatus>();
  private byId = new Map<string, Channel>();
  private guide: Guide = emptyGuide();
  private parts = new Map<string, Channel[]>();
  private foundEpg = new Map<string, string[]>();
  private leagueGames = new Map<string, Game[]>();
  private leagueChecked = new Map<string, number>();
  private timers: NodeJS.Timeout[] = [];
  private sourcesBusy: Promise<void> | null = null;
  private config: Config;
  private store: Store;
  private loaders: Loaders;

  constructor(config: Config, store: Store, loaders: Loaders = { league: fetchLeague }) {
    this.config = config; this.store = store; this.loaders = loaders;
  }

  channel(id: string) { return this.byId.get(id) ?? null; }
  programmesFor = (c: Channel): Programme[] => {
    const direct = c.epgId ? this.guide.programmes.get(c.epgId) : undefined;
    if (direct) return direct;
    const id = this.guide.names.get(normalize(c.name));
    return (id ? this.guide.programmes.get(id) : undefined) ?? NONE;
  };

  refreshSources(): Promise<void> {
    return (this.sourcesBusy ??= this.loadSources().finally(() => { this.sourcesBusy = null; }));
  }

  private async loadSources() {
    const { m3uUrls, xtream, userAgent } = this.config;
    const jobs = m3uUrls.map((url, i) => this.track(`Playlist ${i + 1}`, async (name) => {
      const r = parseM3u(await getText(url, { timeoutMs: 90_000, userAgent }), name, makeIds());
      if (!r.channels.length) throw new Error('No channels found in this playlist');
      this.parts.set(name, r.channels); this.foundEpg.set(name, r.epgUrls);
      return r.channels.length;
    }));
    if (xtream) jobs.push(this.track('Xtream', async (name) => {
      const r = await loadXtream(xtream, userAgent);
      if (!r.channels.length) throw new Error('No channels returned');
      this.parts.set(name, r.channels); this.foundEpg.set(name, [r.epgUrl]);
      return r.channels.length;
    }));
    await Promise.all(jobs);
    this.channels = [...this.parts.values()].flat();
    this.byId = new Map(this.channels.map((c) => [c.id, c]));
    this.rematch();

    const now = Date.now();
    const next = emptyGuide();
    let allOk = true;
    const urls = [...new Set([...this.config.epgUrls, ...[...this.foundEpg.values()].flat()])];
    for (const [i, url] of urls.entries()) {
      const before = next.programmes.size;
      allOk = (await this.track(`Guide ${i + 1}`, async () => {
        const res = await get(url, { timeoutMs: 300_000, userAgent });
        if (!res.body) throw new Error('The guide was empty');
        await parseXmltv(res.body, now - 6 * HOUR, now + 48 * HOUR, next);
        return next.programmes.size - before;
      })) && allOk;
    }
    if (!allOk) { // fill gaps from the previous guide
      for (const [k, v] of this.guide.programmes) if (!next.programmes.has(k)) next.programmes.set(k, v);
      for (const [k, v] of this.guide.names) if (!next.names.has(k)) next.names.set(k, v);
    }
    this.guide = next;
    this.rematch();
  }

  /** Live leagues are checked every call; quiet ones every 30 minutes. */
  async refreshGames(force = false) {
    const now = Date.now();
    const due = this.config.leagues.filter((l) => {
      const age = now - (this.leagueChecked.get(l) ?? 0);
      const active = (this.leagueGames.get(l) ?? []).some((g) => g.state === 'live' || (g.state === 'upcoming' && Math.abs(g.start - now) < 3 * HOUR && g.start < now + 10 * MIN));
      // Golf and tennis replies run to megabytes, so those are checked less often.
      const pace = TEAM_SPORTS.has(LEAGUES[l]!.path.split('/')[0]!) ? 0 : 110_000;
      return force || (active && age > pace) || age > 30 * MIN || (!this.status.get(`Scores: ${l}`)?.ok && age > 5 * MIN);
    });
    if (!due.length) return;
    await Promise.all(due.map((l) => this.track(`Scores: ${l}`, async () => {
      this.leagueChecked.set(l, now);
      const games = await this.loaders.league(l, now);
      this.leagueGames.set(l, games);
      return games.length;
    })));
    this.games = [...this.leagueGames.values()].flat();
    this.rematch();
  }

  rematch() {
    this.matches = matchAll({
      channels: this.channels, games: this.games, now: Date.now(),
      corrections: this.store.corrections, programmesFor: this.programmesFor,
    });
  }

  start(log: (msg: string) => void) {
    const safe = (p: Promise<void>) => void p.catch((e) => log(`Refresh failed: ${e instanceof Error ? e.message : 'unknown error'}`));
    safe(this.refreshGames(true)); safe(this.refreshSources());
    this.timers.push(setInterval(() => safe(this.refreshGames()), 30_000));
    this.timers.push(setInterval(() => safe(this.refreshSources()), this.config.sourceRefreshHours * HOUR));
  }
  stop() { this.timers.forEach(clearInterval); }

  private async track(name: string, job: (name: string) => Promise<number>): Promise<boolean> {
    const old = this.status.get(name);
    try {
      const count = await job(name);
      this.status.set(name, { name, ok: true, lastSuccess: Date.now(), error: null, count });
      return true;
    } catch (e) {
      // Only our own messages are shown, and those never contain a full URL.
      const msg = e instanceof Error ? e.message.replace(/https?:\/\/\S+/g, '[address hidden]') : 'Unknown error';
      this.status.set(name, { name, ok: false, lastSuccess: old?.lastSuccess ?? null, error: msg, count: old?.count ?? 0 });
      return false;
    }
  }
}
const NONE: Programme[] = [];

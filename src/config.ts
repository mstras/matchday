import type { XtreamLogin } from './xtream.ts';
import { LEAGUES } from './espn.ts';

export type Config = {
  port: number; token: string; password: string; dataDir: string; m3uUrls: string[]; epgUrls: string[]; xtream: XtreamLogin | null;
  leagues: string[]; maxStreams: number; userAgent: string; sourceRefreshHours: number;
};

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const list = (v?: string) => (v ?? '').split(/[\s,]+/).filter(Boolean);
  const number = (key: string, fallback: number, min: number) => {
    const n = env[key] ? Number(env[key]) : fallback;
    if (!Number.isFinite(n) || n < min) throw new Error(`${key} must be a number of at least ${min}`);
    return n;
  };
  const token = env.API_TOKEN ?? '';
  if (token && token.length < 16) throw new Error('API_TOKEN is optional, but needs at least 16 characters if you set it');
  const password = env.PASSWORD ?? '';
  if (password && password.length < 8) throw new Error('PASSWORD needs at least 8 characters');
  const x = [env.XTREAM_URL, env.XTREAM_USER, env.XTREAM_PASS];
  if (x.some(Boolean) && !x.every(Boolean)) throw new Error('Set all of XTREAM_URL, XTREAM_USER and XTREAM_PASS, or none of them');
  const m3uUrls = list(env.M3U_URLS);
  if (!m3uUrls.length && !x[0]) throw new Error('Set M3U_URLS or the XTREAM_ settings so there are channels to load');
  const leagues = list(env.LEAGUES);
  for (const l of leagues) if (!LEAGUES[l]) throw new Error(`Unknown league "${l}". Choose from: ${Object.keys(LEAGUES).join(', ')}`);
  return {
    port: number('PORT', 8780, 1), token, password, dataDir: env.DATA_DIR || './data', m3uUrls, epgUrls: list(env.EPG_URLS),
    xtream: x[0] ? { url: x[0], user: x[1]!, pass: x[2]! } : null,
    leagues: leagues.length ? leagues : Object.keys(LEAGUES),
    maxStreams: number('MAX_STREAMS', 1, 1), userAgent: env.USER_AGENT || 'Matchday/0.1',
    sourceRefreshHours: number('SOURCE_REFRESH_HOURS', 6, 0.25),
  };
}

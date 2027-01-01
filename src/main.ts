import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadConfig, type Config } from './config.ts';
import { Store } from './store.ts';
import { Library } from './library.ts';
import { Player } from './player.ts';
import { buildApp } from './app.ts';
import { applyFixedPassword } from './auth.ts';

let config: Config;
try { config = loadConfig(process.env); } catch (e) { console.error((e as Error).message); process.exit(1); }
const store = new Store(config.dataDir);
const library = new Library(config, store);
const player = new Player({ dir: join(tmpdir(), 'matchday-hls'), maxStreams: config.maxStreams, userAgent: config.userAgent });
await applyFixedPassword(store, config.password);
const app = buildApp({ token: config.token, fixedPassword: !!config.password, library, store, player });
await app.listen({ port: config.port, host: '0.0.0.0' });
console.log(`Matchday is listening on port ${config.port}`);
library.start(console.error);
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.once(sig, async () => {
  library.stop(); await player.close(); await app.close(); process.exit(0);
});

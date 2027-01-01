import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { Channel } from './types.ts';

export class PlayError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}
/** What the viewer's device can decode beyond H.264 and AAC. */
export type Device = { hevc: boolean; ac3: boolean };
const APPLE: Device = { hevc: true, ac3: true };
type Codecs = { video: string | null; audio: string | null };
type Session = {
  id: string; channelId: string; dir: string; viewers: Set<string>; lastUsed: number;
  device: Device; needs: Device;
  proc: ChildProcess | null; stopped: boolean; ready: Promise<void>; finished: Promise<void>;
};
const PROTOCOLS = ['-protocol_whitelist', 'http,https,tcp,tls,crypto,hls,data'];

/** Repackages a channel as HLS. Video is only re-encoded when the viewer's device can't decode it. One provider connection per channel, shared by viewers. */
export class Player {
  private sessions = new Map<string, Session>();
  private closing = new Set<Promise<void>>();
  private codecs = new Map<string, Codecs>();
  private lock: Promise<unknown> = Promise.resolve();
  private timer: NodeJS.Timeout;
  private opts: { dir: string; maxStreams: number; userAgent: string; idleMs: number; startMs: number };

  constructor(opts: { dir: string; maxStreams: number; userAgent: string; idleMs?: number; startMs?: number }) {
    this.opts = { idleMs: 45_000, startMs: 25_000, ...opts };
    rmSync(opts.dir, { recursive: true, force: true });
    mkdirSync(opts.dir, { recursive: true });
    this.timer = setInterval(() => {
      for (const s of this.sessions.values()) if (Date.now() - s.lastUsed > this.opts.idleMs) void this.stop(s);
    }, Math.min(5_000, this.opts.idleMs));
    this.timer.unref();
  }

  get active() { return [...this.sessions.values()].map((s) => ({ channelId: s.channelId, viewers: s.viewers.size })); }

  async play(channel: Channel, clientId: string, device: Device = APPLE): Promise<string> {
    const session = await this.exclusive(async () => {
      await this.release(clientId, channel.id); // close the old stream before opening another
      const s0 = [...this.sessions.values()].filter((x) => x.channelId === channel.id);
      if (!device.hevc || !device.ac3) await Promise.allSettled(s0.map((x) => x.ready)); // formats are known once it has started
      let s = s0.find((x) => this.sessions.has(x.id) && (device.hevc || !x.needs.hevc) && (device.ac3 || !x.needs.ac3));
      if (!s) {
        if (this.sessions.size >= this.opts.maxStreams) {
          const idle = [...this.sessions.values()].filter((x) => Date.now() - x.lastUsed > 15_000).sort((a, b) => a.lastUsed - b.lastUsed)[0];
          if (!idle) throw new PlayError(409, `All ${this.opts.maxStreams} provider connection(s) are in use on another screen`);
          await this.stop(idle);
        }
        await Promise.all(this.closing); // includes streams being closed by the idle timer
        s = this.open(channel, device);
      }
      s.viewers.add(clientId); s.lastUsed = Date.now();
      return s;
    });
    await session.ready;
    session.lastUsed = Date.now();
    return session.id;
  }

  leave(clientId: string) { return this.exclusive(() => this.release(clientId)); }

  file(id: string, name: string): string | null {
    const s = this.sessions.get(id);
    if (!s || !/^(index\.m3u8|init\.mp4|seg\d+\.(ts|m4s))$/.test(name)) return null;
    s.lastUsed = Date.now();
    const path = join(s.dir, name);
    return existsSync(path) ? path : null;
  }

  async close() { clearInterval(this.timer); await Promise.all([...this.sessions.values()].map((s) => this.stop(s))); }

  private exclusive<T>(job: () => Promise<T>): Promise<T> {
    const run = this.lock.then(job, job);
    this.lock = run.catch(() => {});
    return run;
  }
  private async release(clientId: string, keepChannel?: string) {
    for (const s of [...this.sessions.values()]) {
      if (s.channelId !== keepChannel && s.viewers.delete(clientId) && !s.viewers.size) await this.stop(s);
    }
  }

  private open(channel: Channel, device: Device): Session {
    const id = randomBytes(18).toString('base64url');
    const s: Session = {
      id, channelId: channel.id, dir: join(this.opts.dir, id), viewers: new Set(), lastUsed: Date.now(),
      device, needs: device, proc: null, stopped: false, ready: Promise.resolve(), finished: Promise.resolve(),
    };
    mkdirSync(s.dir, { recursive: true });
    this.sessions.set(id, s);
    s.ready = this.start(s, channel).catch(async (e) => { await this.stop(s); throw e; });
    s.ready.catch(() => {});
    return s;
  }

  private async start(s: Session, channel: Channel) {
    let codecs = this.codecs.get(channel.id);
    if (!codecs) {
      codecs = await this.probe(s, channel.url);
      this.codecs.set(channel.id, codecs);
    }
    if (s.stopped) throw new PlayError(409, 'Playback was stopped');
    const hevc = codecs.video === 'hevc' && s.device.hevc; // plays only from fMP4 segments
    const ac3 = (codecs.audio === 'ac3' || codecs.audio === 'eac3') && s.device.ac3;
    const copyVideo = hevc || codecs.video === 'h264' || codecs.video === null;
    const copyAudio = ac3 || codecs.audio === 'aac';
    s.needs = { hevc, ac3 };
    const video = copyVideo ? ['-c:v', 'copy', ...(hevc ? ['-tag:v', 'hvc1'] : [])] : [
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-maxrate', '6M', '-bufsize', '12M',
      '-vf', "yadif=deint=interlaced,scale=-2:'min(1080,ih)',format=yuv420p", '-force_key_frames', 'expr:gte(t,n_forced*2)'];
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', ...PROTOCOLS, '-user_agent', this.opts.userAgent,
      '-rw_timeout', '15000000', '-fflags', '+genpts+discardcorrupt', '-analyzeduration', '1500000', '-i', channel.url,
      '-map', '0:v:0?', '-map', '0:a:0?', ...video,
      ...(copyAudio ? ['-c:a', 'copy', ...(hevc && codecs.audio === 'aac' ? ['-bsf:a', 'aac_adtstoasc'] : [])] : ['-c:a', 'aac', '-b:a', '192k', '-ac', '2']),
      '-f', 'hls', '-hls_time', '2', '-hls_list_size', '30', '-hls_flags', 'delete_segments+independent_segments+temp_file',
      ...(hevc ? ['-hls_segment_type', 'fmp4', '-hls_fmp4_init_filename', 'init.mp4'] : []),
      '-hls_segment_filename', join(s.dir, hevc ? 'seg%d.m4s' : 'seg%d.ts'), join(s.dir, 'index.m3u8')];
    const proc = this.run(s, 'ffmpeg', args);
    let ended = false;
    void s.finished.then(() => { ended = true; if (!s.stopped) { this.codecs.delete(channel.id); void this.stop(s); } });
    proc.stdout?.resume();
    const deadline = Date.now() + this.opts.startMs;
    while (!existsSync(join(s.dir, 'index.m3u8'))) {
      if (s.stopped || ended) throw new PlayError(502, 'The channel stopped before it started playing');
      if (Date.now() > deadline) throw new PlayError(504, 'The channel took too long to start');
      await new Promise((r) => setTimeout(r, 100));
    }
  }

  private async probe(s: Session, url: string): Promise<Codecs> {
    const proc = this.run(s, 'ffprobe', ['-v', 'error', ...PROTOCOLS, '-user_agent', this.opts.userAgent, '-rw_timeout', '10000000',
      '-analyzeduration', '1500000', '-probesize', '2000000', '-show_entries', 'stream=codec_type,codec_name', '-of', 'json', url]);
    let out = '';
    proc.stdout?.on('data', (d) => { out += d; });
    const limit = setTimeout(() => proc.kill('SIGKILL'), 15_000);
    await s.finished;
    clearTimeout(limit);
    if (s.stopped) throw new PlayError(409, 'Playback was stopped');
    let streams: { codec_type?: string; codec_name?: string }[] = [];
    try { streams = JSON.parse(out).streams ?? []; } catch { /* handled below */ }
    if (!streams.length) throw new PlayError(502, 'The provider is not sending this channel right now');
    const codec = (t: string) => streams.find((x) => x.codec_type === t)?.codec_name ?? null;
    return { video: codec('video'), audio: codec('audio') };
  }

  private run(s: Session, cmd: string, args: string[]): ChildProcess {
    const proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'ignore'] });
    s.proc = proc;
    s.finished = new Promise((done) => { proc.once('close', () => done()); proc.once('error', () => done()); });
    return proc;
  }

  /** Nothing needs saving, so the process is killed outright: that frees the provider connection at once. */
  private stop(s: Session): Promise<void> {
    this.sessions.delete(s.id);
    s.stopped = true;
    if (s.proc && s.proc.exitCode === null && s.proc.signalCode === null) s.proc.kill('SIGKILL');
    const done = s.finished.then(() => { rmSync(s.dir, { recursive: true, force: true }); }).finally(() => this.closing.delete(done));
    this.closing.add(done);
    return done;
  }
}

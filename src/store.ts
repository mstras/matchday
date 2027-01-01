import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Correction } from './types.ts';

export type Session = { id: string; hash: string; name: string; created: number; lastUsed: number };
type Password = { salt: string; hash: string };
type State = { corrections: Correction[]; favorites: string[]; password: Password | null; sessions: Session[] };
type NewCorrection = Correction extends infer C ? (C extends Correction ? Omit<C, 'id'> : never) : never;

export class Store {
  private state: State = { corrections: [], favorites: [], password: null, sessions: [] };
  private file: string;
  constructor(dir: string) {
    mkdirSync(dir, { recursive: true });
    this.file = join(dir, 'state.json');
    let text: string | null = null;
    try { text = readFileSync(this.file, 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e; }
    // A damaged file stops startup on purpose: carrying on would overwrite saved corrections.
    if (text !== null) this.state = { ...this.state, ...JSON.parse(text) };
  }
  get corrections() { return this.state.corrections; }
  get favorites() { return this.state.favorites; }

  addCorrection(c: NewCorrection): Correction {
    const same = (o: Correction) => o.channelId === c.channelId && (c.kind === 'network' ? o.kind === 'network' : o.kind !== 'network' && o.gameId === c.gameId);
    const added = { ...c, id: randomUUID() } as Correction;
    this.save({ ...this.state, corrections: [...this.state.corrections.filter((o) => !same(o)), added] });
    return added;
  }
  removeCorrection(id: string): boolean {
    const left = this.state.corrections.filter((c) => c.id !== id);
    if (left.length === this.state.corrections.length) return false;
    this.save({ ...this.state, corrections: left });
    return true;
  }
  get password() { return this.state.password; }
  get sessions(): readonly Session[] { return this.state.sessions; }
  /** A new password signs out every device except the one that changed it. */
  setPassword(password: Password, keepSession: string | null) { this.save({ ...this.state, password, sessions: this.state.sessions.filter((s) => s.id === keepSession) }); }
  addSession(s: Session) { this.save({ ...this.state, sessions: [...this.state.sessions, s].sort((a, b) => b.lastUsed - a.lastUsed).slice(0, 100) }); }
  touchSession(id: string) { this.save({ ...this.state, sessions: this.state.sessions.map((s) => (s.id === id ? { ...s, lastUsed: Date.now() } : s)) }); }
  removeSession(id: string): boolean {
    const sessions = this.state.sessions.filter((s) => s.id !== id);
    if (sessions.length === this.state.sessions.length) return false;
    this.save({ ...this.state, sessions });
    return true;
  }
  setFavorites(ids: string[]) { this.save({ ...this.state, favorites: [...new Set(ids)] }); }

  private save(next: State) {
    writeFileSync(`${this.file}.tmp`, JSON.stringify(next, null, 2), { mode: 0o600 });
    renameSync(`${this.file}.tmp`, this.file);
    this.state = next;
  }
}

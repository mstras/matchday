import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { Correction } from './types.ts';

type State = { corrections: Correction[]; favorites: string[] };
type NewCorrection = Correction extends infer C ? (C extends Correction ? Omit<C, 'id'> : never) : never;

export class Store {
  private state: State = { corrections: [], favorites: [] };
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
  setFavorites(ids: string[]) { this.save({ ...this.state, favorites: [...new Set(ids)] }); }

  private save(next: State) {
    writeFileSync(`${this.file}.tmp`, JSON.stringify(next, null, 2));
    renameSync(`${this.file}.tmp`, this.file);
    this.state = next;
  }
}

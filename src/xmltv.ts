import { createGunzip } from 'node:zlib';
import { Readable } from 'node:stream';
import { SaxesParser } from 'saxes';
import type { Programme } from './types.ts';
import { normalize } from './text.ts';

export type Guide = { programmes: Map<string, Programme[]>; names: Map<string, string> };
export const emptyGuide = (): Guide => ({ programmes: new Map(), names: new Map() });

export function xmltvTime(s: string | undefined): number | null {
  const m = /^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)(\d\d)?\s*(?:([+-])(\d\d):?(\d\d))?/.exec(s?.trim() ?? '');
  if (!m) return null;
  const offset = m[7] ? (m[7] === '-' ? -1 : 1) * (+m[8]! * 60 + +m[9]!) * 60_000 : 0;
  return Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!, +(m[6] ?? 0)) - offset;
}

/** Reads a guide as a stream (they can be hundreds of MB), keeping only the wanted time range. */
export async function parseXmltv(input: AsyncIterable<Uint8Array>, from: number, to: number, into = emptyGuide()): Promise<Guide> {
  const parser = new SaxesParser();
  let failure: Error | null = null;
  let prog: (Programme & { channel: string }) | null = null;
  let channelId: string | null = null;
  let field: 'title' | 'subtitle' | 'desc' | 'name' | null = null;
  let text = '';
  const fresh = new Map<string, Programme[]>();
  parser.on('error', (e) => { failure ??= e; });
  parser.on('opentag', (t) => {
    const a = t.attributes as Record<string, string>;
    text = '';
    if (t.name === 'channel') channelId = a.id ?? null;
    else if (t.name === 'programme') {
      const start = xmltvTime(a.start);
      if (start === null || !a.channel) return;
      const stop = xmltvTime(a.stop) ?? start + 7_200_000;
      if (stop > from && start < to) prog = { channel: a.channel, start, stop, title: '', subtitle: '', desc: '', replay: false };
    } else if (prog && t.name === 'previously-shown') prog.replay = true;
    else if (prog && t.name === 'title') field = 'title';
    else if (prog && t.name === 'sub-title') field = 'subtitle';
    else if (prog && t.name === 'desc') field = 'desc';
    else if (channelId && t.name === 'display-name') field = 'name';
  });
  const onText = (s: string) => { if (field) text += s; };
  parser.on('text', onText);
  parser.on('cdata', onText);
  parser.on('closetag', (t) => {
    if (field === 'name') {
      const key = normalize(text);
      if (key && channelId && !into.names.has(key)) into.names.set(key, channelId);
    } else if (field && prog && !prog[field]) prog[field] = text.trim();
    field = null;
    if (t.name === 'channel') channelId = null;
    if (t.name === 'programme' && prog) {
      const { channel, ...p } = prog;
      const list = fresh.get(channel);
      if (list) list.push(p); else fresh.set(channel, [p]);
      prog = null;
    }
  });
  const decoder = new TextDecoder();
  for await (const chunk of maybeGunzip(input)) {
    parser.write(decoder.decode(chunk, { stream: true }));
    if (failure) break;
  }
  // A guide cut off or broken part-way still gives everything read up to that point.
  if (failure && fresh.size === 0) throw new Error('Guide is not valid XMLTV');
  for (const [id, list] of fresh) {
    if (into.programmes.has(id)) continue; // earlier guide sources win
    into.programmes.set(id, list.sort((a, b) => a.start - b.start));
  }
  return into;
}

async function* maybeGunzip(input: AsyncIterable<Uint8Array>): AsyncIterable<Uint8Array> {
  const it = input[Symbol.asyncIterator]();
  const first = await it.next();
  if (first.done) return;
  async function* all() {
    yield first.value as Uint8Array;
    for (;;) { const n = await it.next(); if (n.done) return; yield n.value; }
  }
  if (first.value[0] === 0x1f && first.value[1] === 0x8b) {
    const source = Readable.from(all());
    const gz = createGunzip();
    source.on('error', (e) => gz.destroy(e));
    yield* source.pipe(gz);
  } else yield* all();
}

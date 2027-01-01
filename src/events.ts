import type { Confidence, Game, Programme, Session, SoloEvent } from './types.ts';
import { dateIn, normalize } from './text.ts';

const HOUR = 3_600_000, MIN = 60_000;
export type EventHit = { game: SoloEvent; confidence: Confidence };

const HINT: Record<string, RegExp> = {
  racing: /\b(f1|formula 1|formula one)\b/, mma: /\bufc\b/, golf: /\b(golf|pga|lpga)\b/, tennis: /\b(tennis|atp|wta)\b/,
};
/** Things that share words with these sports but aren't them, and shows that aren't the event itself. */
const NOT_THIS: Record<string, RegExp> = {
  racing: /\b(moto ?gp|moto ?[23e]|motocross|supercross|superbikes?|wsbk|f[234]|formula [234e]|formula (two|three|four|regional)|indycar|nascar|f1 academy|esports?)\b/,
  mma: /\b(ufc (unleashed|embedded|reloaded|archives?|connected|classics?|greatest|flashback|now|live chat|tonight|news|hall)|road to ufc|ultimate fighter|weigh ?ins?|best of|top \d+|bellator|pfl)\b/,
  golf: /\b(liv|dp world|european tour|korn ferry|champions tour|disc golf|mini golf|golf central|golf academy|school of golf|tennis|cup of)\b/,
  tennis: /\b(table tennis|padel|squash|badminton|pickleball|golf|pga|lpga)\b/,
};
const GENERIC = /\b(open|international|championships?|masters|cup|classic|invitational|tournament|tour|finals?|atp|wta|pga|lpga|the|golf|tennis|\d+)\b/g;

const SESSION_WORDS: [RegExp, Session][] = [
  [/\b(sprint (qualifying|quali|shootout)|sq)\b/, 'sprintQualifying'], [/\bsprint\b/, 'sprint'],
  [/\b(practice|fp|p) ?(1|one)\b|\b(first|1st) (free )?practice\b/, 'practice1'], [/\b(practice|fp|p) ?(2|two)\b|\b(second|2nd) (free )?practice\b/, 'practice2'],
  [/\b(practice|fp|p) ?(3|three)\b|\b(third|3rd|final) (free )?practice\b/, 'practice3'], [/\bpractice\b/, 'practice'],
  [/\b(qualifying|quali|qualification)\b/, 'qualifying'], [/\brace\b/, 'race'],
];
const ROUND: [RegExp, number][] = [[/\b(first|1st|opening) round\b/, 1], [/\b(second|2nd) round\b/, 2], [/\b(third|3rd) round\b/, 3], [/\b(fourth|4th) round\b/, 4]];

type Prepared = { ev: SoloEvent; strong: string[]; weak: string[]; gp: Set<string>; number: string | null };

function prepare(ev: SoloEvent): Prepared {
  const p: Prepared = { ev, strong: [], weak: [], gp: new Set(), number: null };
  const title = normalize(ev.title);
  if (ev.sport === 'racing') {
    const before = /(\S+) (?:grand prix|gp)\b/.exec(title)?.[1];
    for (const s of [before, ...ev.places.map(normalize).filter((x) => !/^(usa?|united states)/.test(x))]) if (s) p.gp.add(s.split(' ').at(-1)!);
    if (p.gp.has('states')) p.gp.add('us').add('usa');
    if (p.gp.has('british')) p.gp.add('britain').add('uk');
  } else if (ev.sport === 'mma') p.number = /\bufc (\d{2,4})\b/.exec(title)?.[1] ?? null;
  else {
    const plain = title.replace(/ (presented|powered) by .*$/, '').replace(/^the /, '');
    for (const v of new Set([plain, plain.replace(/ (in|at) .*$/, '')])) {
      const core = v.replace(GENERIC, ' ').replace(/\s+/g, ' ').trim();
      // "US Open" is played in both sports, and a lone word like "Sentry" is too loose without the sport named.
      (v.includes(' ') && core && v !== 'us open' ? p.strong : p.weak).push(v);
      if (core.length > 3 && core !== v) p.weak.push(core);
    }
    if (/^masters( tournament)?$/.test(plain)) p.weak.push('masters');
  }
  return p;
}

const fights = (text: string, ev: SoloEvent) => ev.bouts.some((b) => b.every((n) => {
  const name = normalize(n);
  return new RegExp(`\\b(${[name, name.split(' ').slice(1).join(' '), name.split(' ').at(-1)!].filter((x) => x.length > 2).map((x) => x.replace(/[+]/g, '\\+')).join('|')})\\b`).test(text);
}));
const sessionIn = (text: string) => SESSION_WORDS.find(([re]) => re.test(text))?.[1] ?? null;
const sameSession = (said: Session, is: Session | null) => said === is || (said === 'practice' && !!is?.startsWith('practice')) || (is === 'practice' && said.startsWith('practice'));

export class EventMatcher {
  private items: Prepared[];
  private quick: RegExp;
  private now: number;
  constructor(games: Game[], now: number) {
    this.now = now;
    this.items = games.filter((g) => g.kind === 'event').map(prepare);
    const words = new Set(['ufc', 'f1', 'formula', 'grand prix', 'gp', 'golf', 'pga', 'lpga', 'tennis', 'atp', 'wta']);
    for (const p of this.items) {
      for (const s of [...p.strong, ...p.weak]) words.add(s);
      for (const b of p.ev.bouts) for (const n of b) words.add(normalize(n).split(' ').at(-1)!);
    }
    this.quick = new RegExp(`(^| )(${[...words].filter(Boolean).map((w) => w.replace(/[+]/g, '\\+')).join('|')})( |$)`);
  }

  /** How surely this text names each event, ignoring time. */
  private named(text: string): { p: Prepared; level: 'confirmed' | 'likely' | 'possible'; session: Session | null }[] {
    if (!this.items.length || !this.quick.test(text)) return [];
    const out: ReturnType<EventMatcher['named']> = [];
    for (const p of this.items) {
      const { ev } = p;
      if (NOT_THIS[ev.sport]?.test(text) && !p.strong.some((s) => has(text, s))) continue;
      const hint = HINT[ev.sport]!.test(text);
      if (ev.sport === 'racing') {
        const gp = /(\S+) (?:grand prix|gp)\b/.exec(text)?.[1];
        const named = !!gp && p.gp.has(gp);
        if (gp && !named && !/^(1|one|f1|the|live)$/.test(gp)) continue; // another Grand Prix, so a replay
        if (!hint && !named) continue;
        const session = sessionIn(text);
        if (session && !sameSession(session, ev.session)) continue;
        out.push({ p, level: session ? 'confirmed' : 'likely', session });
      } else if (ev.sport === 'mma') {
        const number = /\bufc (?:ppv )?(\d{2,4})\b/.exec(text)?.[1] ?? null;
        if (number && number !== p.number) continue;
        if (number || fights(text, ev)) out.push({ p, level: 'confirmed', session: null });
        else if (hint) out.push({ p, level: /\b(live|fight night|prelims?|main card|ppv)\b/.test(text) ? 'likely' : 'possible', session: null });
      } else {
        const strong = p.strong.some((s) => has(text, s)), weak = p.weak.some((s) => has(text, s));
        if (!strong && !(hint && weak) && !hint && !p.weak.some((s) => s === 'us open' && has(text, s))) continue;
        // "PGA" in the text rules out the LPGA event and the other way round.
        if (ev.sport === 'golf' && /\bl?pga\b/.test(text) && !new RegExp(`\\b${ev.league}\\b`).test(text) && !strong) continue;
        const round = ev.sport === 'golf' ? roundIn(text, ev) : null;
        if (round && round !== ev.round) continue;
        out.push({ p, level: strong || (hint && weak) ? 'confirmed' : weak ? 'likely' : 'possible', session: null });
      }
    }
    // A tournament named outright beats others matched only by the word "golf" or "tennis".
    return out.some((o) => o.p.ev.allDay && o.level !== 'possible') ? out.filter((o) => !o.p.ev.allDay || o.level !== 'possible') : out;
  }

  fromName(raw: string): EventHit[] {
    const date = dateIn(raw, this.now);
    let hits = this.named(normalize(raw)).filter(({ p: { ev } }) => ev.state !== 'final' && ev.state !== 'postponed');
    if (date !== null) hits = hits.filter(({ p: { ev } }) => (ev.allDay ? date >= ev.start && date < ev.end : Math.abs(ev.start - date) < 20 * HOUR));
    // Without a date, a channel named after a tournament or card means the current or next day of it.
    const soonest = new Map<string, number>();
    const key = (ev: SoloEvent) => (ev.sport === 'racing' ? ev.id : `${ev.league}|${ev.title}`);
    for (const { p: { ev } } of hits) soonest.set(key(ev), Math.min(soonest.get(key(ev)) ?? Infinity, ev.start));
    hits = hits.filter(({ p: { ev } }) => ev.start === soonest.get(key(ev)));
    return hits.map((h) => ({ game: h.p.ev, confidence: h.level }));
  }

  fromProgramme(p: Programme): EventHit[] {
    const text = normalize(`${p.title} ${p.subtitle}`);
    const near = (ev: SoloEvent) => ev.allDay ? p.start >= ev.start && p.start < ev.end && p.stop > this.now
      : ev.sport === 'mma' ? p.start >= ev.start - HOUR && p.start < ev.end - HOUR
      : p.start >= ev.start - 2 * HOUR && p.start <= ev.start + 20 * MIN && p.stop > ev.start + 15 * MIN;
    const pick = (t: string) => this.named(t).filter((h) => near(h.p.ev));
    let hits = pick(text);
    // The right title at the right time is enough, unless one long show spans several sessions.
    const raise = (c: EventHit['confidence']) => (c === 'likely' ? 'confirmed' : c === 'possible' ? 'likely' : c);
    if (hits.length) return hits.map((h) => ({ game: h.p.ev, confidence: hits.length > 1 && h.level !== 'confirmed' ? 'likely' : raise(h.level) }));
    hits = p.desc ? pick(normalize(`${p.title} ${p.desc}`)).filter((h) => h.level === 'confirmed') : [];
    return hits.map((h) => ({ game: h.p.ev, confidence: hits.length > 1 ? 'possible' : 'likely' }));
  }
}

const has = (text: string, phrase: string) => ` ${text} `.includes(` ${phrase} `) && !(phrase === 'us open' && text.includes('us open cup'));
function roundIn(text: string, ev: SoloEvent): number | null {
  if (/\bfinal round\b/.test(text)) return ev.lastRound;
  return ROUND.find(([re]) => re.test(text))?.[1] ?? (Number(/\b(?:round|rd) ?(\d)\b/.exec(text)?.[1] ?? 0) || null);
}

import type { Channel } from './types.ts';

/** Lower-case words with accents and punctuation removed. Keeps non-Latin letters. */
export function normalize(s: string): string {
  return s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    .replace(/['’.]/g, '').replace(/[^\p{L}\p{N}+]+/gu, ' ').trim();
}

export function quality(name: string): Channel['quality'] {
  const n = ` ${normalize(name)} `;
  if (/ (4k|uhd|2160p?) /.test(n)) return '4K';
  if (/ (fhd|1080p?) /.test(n)) return 'FHD';
  if (/ (hd|720p?) /.test(n)) return 'HD';
  if (/ (sd|480p?) /.test(n)) return 'SD';
  return null;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY = 86_400_000;

/** A calendar date written in a stream name, as midday US Eastern, or null. */
export function dateIn(text: string, now: number): number | null {
  let y: number | null = null, m = 0, d = 0;
  let r = /\b(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})\b/.exec(text);
  if (r) { y = +r[1]!; m = +r[2]!; d = +r[3]!; }
  else if ((r = /\b(\d{1,2})\/(\d{1,2})(?:\/(20)?(\d\d))?\b/.exec(text))) {
    m = +r[1]!; d = +r[2]!; if (r[4]) y = 2000 + +r[4];
    if (m > 12) [m, d] = [d, m];
  } else if ((r = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? (\d{1,2})\b/i.exec(text))) {
    m = MONTHS.indexOf(r[1]!.toLowerCase()) + 1; d = +r[2]!;
  } else if ((r = /\b(\d{1,2}) (jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b/i.exec(text))) {
    d = +r[1]!; m = MONTHS.indexOf(r[2]!.toLowerCase()) + 1;
  } else return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  if (y !== null) return Date.UTC(y, m - 1, d, 17);
  // No year written: use whichever year lands closest to now (matters around New Year).
  const year = new Date(now).getUTCFullYear();
  const options = [year - 1, year, year + 1].map((v) => Date.UTC(v, m - 1, d, 17));
  return options.reduce((a, b) => (Math.abs(a - now) < Math.abs(b - now) ? a : b));
}
export { DAY };

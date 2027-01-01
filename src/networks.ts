import { normalize } from './text.ts';

type Network = { id: string; country: string; names: string[]; local?: boolean };
const us = (id: string, ...names: string[]): Network => ({ id, country: 'us', names: [id, ...names] });
const local = (id: string, ...names: string[]): Network => ({ ...us(id, ...names), local: true });
const other = (country: string, id: string, ...names: string[]): Network => ({ id, country, names: [id, ...names] });

export const NETWORKS: Network[] = [
  us('ESPN'), us('ESPN2', 'ESPN 2'), us('ESPNU', 'ESPN U'), us('ESPNEWS', 'ESPN News'), us('ESPN Deportes', 'ESPND'),
  us('SEC Network', 'SECN', 'SEC Net'), us('ACC Network', 'ACCN', 'ACCNX'), us('Big Ten Network', 'BTN', 'B1G Network', 'Big 10 Network'),
  us('FS1', 'Fox Sports 1'), us('FS2', 'Fox Sports 2'), us('CBS Sports Network', 'CBSSN', 'CBS Sports Net'),
  us('TNT'), us('TBS'), us('truTV', 'tru TV'), us('USA Network', 'USA Net', 'USA'), us('NFL Network', 'NFLN', 'NFL Net'), us('NBA TV', 'NBATV'),
  us('MLB Network', 'MLBN', 'MLB Net'), us('NHL Network', 'NHLN', 'NHL Net'), us('Golf Channel', 'GOLF'), us('ION', 'ION TV'),
  us('CW', 'The CW', 'CW Network'), us('Telemundo', 'TELE'), us('Universo'), us('Univision', 'UNI'), us('UniMas'), us('TUDN'),
  us('YES', 'YES Network'), us('MSG', 'MSG Network'), us('MSG Sportsnet', 'MSGSN', 'MSG Plus', 'MSG+'), us('SNY', 'SportsNet New York'),
  us('NESN'), us('Marquee Sports Network', 'Marquee', 'MARQ'), us('MASN'), us('SportsNet LA', 'Spectrum SportsNet LA', 'SNLA'),
  us('Spectrum SportsNet', 'SPECSN'), us('NBC Sports Philadelphia', 'NBCSP', 'NBCS-PH'), us('NBC Sports Boston', 'NBCSB', 'NBCS-BOS'),
  us('NBC Sports Bay Area', 'NBCSBA', 'NBCS-BA'), us('NBC Sports California', 'NBCSCA', 'NBCS-CA'), us('NBCSN', 'NBC Sports Network'),
  us('Monumental Sports Network', 'MNMT', 'Monumental'),
  local('ABC'), local('CBS'), local('NBC'), local('FOX'),
  ...['1', '2', '3', '4', '5'].map((n) => other('ca', `TSN${n}`, `TSN ${n}`)), other('ca', 'TSN'),
  other('ca', 'Sportsnet', 'SN'), other('ca', 'Sportsnet One', 'SN1'), other('ca', 'Sportsnet 360', 'SN360'), other('ca', 'CBC'),
  ...['Main Event', 'Premier League', 'Football', 'Arena', 'Action', 'Plus', 'Mix'].map((n) => other('uk', `Sky Sports ${n}`)),
  ...['1', '2', '3', '4'].map((n) => other('uk', `TNT Sports ${n}`)),
];
const byName = new Map<string, Network>();
for (const n of NETWORKS) for (const a of n.names) byName.set(normalize(a), n);
const byId = new Map(NETWORKS.map((n) => [n.id, n]));

export const networkById = (id: string) => byId.get(id) ?? null;
export const networkByName = (name: string) => byName.get(normalize(name)) ?? null;

const COUNTRY: Record<string, string> = { us: 'us', usa: 'us', uk: 'uk', gb: 'uk', ca: 'ca', can: 'ca' };
const TAGS = /\b(4k|uhd|fhd|hd|sd|hevc|h265|h264|raw|60fps|50fps|1080p?|720p?|2160p?|480p?|east|backup|vip)\b/g;

/** Works out which network a channel is from its name, e.g. "US | ESPN 2 FHD" -> ESPN2. */
export function channelNetwork(name: string): Network | null {
  let country: string | null = null;
  let rest = name;
  // "USA Network" is a network, so a bare country word only counts when followed by a separator or in brackets.
  const p = /^\s*(?:[\[(|]\s*([A-Za-z]{2,3})\s*[\])|]|([A-Za-z]{2,3})\s*[:|\-–]+)\s*/.exec(name);
  if (p) {
    const code = (p[1] ?? p[2])!.toLowerCase();
    const after = name.slice(p[0].length);
    if (after.trim() && !networkByName(name)) { country = COUNTRY[code] ?? code; rest = after; }
  }
  const clean = normalize(rest).replace(TAGS, ' ').replace(/\s+/g, ' ').trim();
  let hit = byName.get(clean) ?? null;
  if (!hit) {
    // Local stations: "ABC 7 New York WABC", "FOX (WNYW)"
    const m = /^(abc|cbs|nbc|fox)\b.*\b[wk][a-z]{2,3}\b/.exec(clean) ?? /^(abc|cbs|nbc|fox) \d{1,2}\b/.exec(clean);
    if (m) hit = byName.get(m[1]!) ?? null;
  }
  if (!hit || (country && country !== hit.country)) return null;
  return hit;
}

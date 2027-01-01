export type Channel = {
  id: string; name: string; group: string; logo: string | null;
  epgId: string | null; url: string; quality: '4K' | 'FHD' | 'HD' | 'SD' | null;
};
export type Programme = { start: number; stop: number; title: string; subtitle: string; desc: string; replay: boolean };
export type Team = {
  id: string; name: string; shortName: string; nickname: string; location: string;
  abbreviation: string; logo: string | null; score: string | null;
};
export type GameState = 'upcoming' | 'live' | 'final' | 'postponed';
type Base = {
  id: string; league: string; sport: string; title: string; subtitle: string;
  /** For allDay items these are the day's limits, not a real start time. */
  start: number; end: number; allDay: boolean;
  state: GameState; detail: string; broadcasts: string[];
  /** Only worth listing when a channel has it (one of dozens of tennis matches). */
  quiet: boolean;
};
export type TeamGame = Base & { kind: 'match'; home: Team; away: Team };
export type Session = 'practice1' | 'practice2' | 'practice3' | 'practice' | 'qualifying' | 'sprintQualifying' | 'sprint' | 'race';
/** Something without two sides: an F1 session, a UFC card, or one day of a golf or tennis tournament. */
export type SoloEvent = Base & {
  kind: 'event'; home: null; away: null; session: Session | null; places: string[];
  bouts: [string, string][]; round: number | null; lastRound: number | null;
};
export type Game = TeamGame | SoloEvent;
export type Confidence = 'pinned' | 'confirmed' | 'likely' | 'possible';
export type Match = { channelId: string; confidence: Confidence; reasons: string[]; airs: { start: number; stop: number } | null };
export type Correction =
  | { id: string; kind: 'pin' | 'block'; gameId: string; channelId: string }
  | { id: string; kind: 'network'; channelId: string; network: string | null };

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
export type Game = {
  id: string; league: string; sport: string; name: string; start: number;
  state: GameState; detail: string; home: Team; away: Team; broadcasts: string[];
};
export type Confidence = 'pinned' | 'confirmed' | 'likely' | 'possible';
export type Match = { channelId: string; confidence: Confidence; reasons: string[] };
export type Correction =
  | { id: string; kind: 'pin' | 'block'; gameId: string; channelId: string }
  | { id: string; kind: 'network'; channelId: string; network: string | null };

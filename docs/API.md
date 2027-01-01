# Matchday API, version 1

Base URL is the user's server. Sign in once with `POST /api/login`, keep the returned token in the device's secure storage (Keychain or Keystore), and send `Authorization: Bearer <token>` on every other `/api/` call. A 401 means the device was signed out: ask for the password again. Times are ISO 8601 UTC. Errors are `{"error": "message"}`, written to be shown to the user. Ignore fields you don't know.

| Call | Returns |
|---|---|
| `GET /api/health` | `{ok, apiVersion, version}` |
| `GET /api/session` | No sign-in needed. `{signedIn, setup}`; `setup` is null when a password exists, `ready` when it can be created from here, or `home-only` |
| `POST /api/login` `{password, device}` | `{token}`. Always send `device`, such as "Living room Apple TV"; it is shown in the dashboard. 403 = wrong password, 409 = none created yet, 429 = too many tries |
| `POST /api/setup` `{password, device}` | Creates the password (at least 8 characters) and returns `{token}`. Home network only |
| `POST /api/logout` | 204. Signs this device out |
| `GET /api/status` | `{version, channels, games, gamesWithChannels, sources:[{name, ok, lastSuccess, error, count}], playing:[{channelId, viewers}]}` |
| `GET /api/leagues` | `{leagues:[{id, name, sport}]}` |
| `GET /api/games?hours=24&league=nfl` | `{generatedAt, games:[Game]}` |
| `GET /api/games/:id` | `Game` |
| `GET /api/channels?q=&group=&starred=&offset=0&limit=100` | `{total, channels:[{id, name, group, logo, quality, now, next}]}`; `now`/`next` are `{title, subtitle, start, stop}` or null |
| `GET /api/missed` | `{total, groups:[{style, count, examples}]}`: channels named like a game that matched nothing. For tuning, not for the apps. |
| `GET /api/groups` | `{groups:[string]}` |
| `GET /api/guide?from=&hours=3&q=&group=&offset=0&limit=50` | `{from, to, total, channels:[{id, name, group, logo, quality, programmes:[{title, subtitle, start, stop}]}]}`; only channels with listings in that window |
| `POST /api/play` `{channelId, clientId, hevc?, ac3?}` | `{hlsPath}`. `hevc` and `ac3` default to true; send false if the device can't decode them and the server converts. |
| `DELETE /api/play/:clientId` | 204 |
| `GET /api/favorites`, `PUT` `{teamIds}` | `{teamIds}` |
| `GET /api/networks` | `{networks:[string]}` |
| `GET /api/corrections` | `{corrections:[...]}` |
| `POST /api/corrections` | `{kind:"pin"\|"block", gameId, channelId}` or `{kind:"network", channelId, network}` (null = never match by network) |
| `DELETE /api/corrections/:id` | 204 |
| `POST /api/refresh` | Reloads everything; can take minutes |

## Game

Two kinds share one shape. `kind: "match"` has two sides. `kind: "event"` has none: an F1 session, a UFC card, or one day of a golf or tennis tournament.

    { "id": "nfl-401", "kind": "match|event", "league": "nfl", "leagueName": "NFL", "sport": "football",
      "title": "Las Vegas Raiders at Kansas City Chiefs", "subtitle": "",
      "start": "2026-12-31T20:25:00.000Z", "end": "2027-01-01T00:25:00.000Z", "allDay": false,
      "state": "upcoming|live|final|postponed", "detail": "Q3 4:12",
      "home": Team|null, "away": Team|null, "bouts": [["Fighter A", "Fighter B"]],
      "broadcasts": ["CBS"], "favorite": false,
      "channels": [{ "id", "name", "group", "logo", "quality": "4K|FHD|HD|SD|null",
                     "confidence": "pinned|confirmed|likely|possible", "reasons": ["..."],
                     "airs": { "start", "stop" } | null }] }

Team: `{id, name, shortName, nickname, location, abbreviation, logo, score}`. `score` is a string, or null before the game. For tennis matches a Team is a player, `logo` is a flag and `score` is sets won.

| Sport | `title` | `subtitle` |
|---|---|---|
| Team sports | Away at Home | empty |
| `racing` | Grand Prix name | Practice 1, Qualifying, Sprint, Race... |
| `mma` | UFC 324 | Headline fight. `bouts` lists the card. |
| `golf` | Tournament | Round 1 ... Final Round |
| `tennis` event | Tournament | Day 1 ... |
| `tennis` match | Player vs Player | Tournament, round |

- `end` is an estimate for everything except `allDay` items.
- `allDay: true` (golf and tennis days) means the start time is unknown. Show "Today" or the weekday, never `start` as a time.
- `airs` is the guide listing behind a match: when that channel shows it. Null when the match didn't come from the guide.
- Individual tennis matches appear only when a channel has them.

Games arrive in display order: live, upcoming, final, postponed, with favorites first in each. `channels` is best first and can be empty. Favorites hold Team ids, `channel:<id>`, or `league:<id>` (such as `league:f1`) to follow a whole league.

## App rules

- Play `channels[0]` on tap when it is `pinned`, `confirmed` or `likely`. If the best is only `possible`, show the list and ask. If its `airs.start` is still ahead, show "On at 3:00 PM" and let the user choose instead of auto-playing.
- `clientId`: a UUID the app creates once per device and keeps.
- Playback URL = base URL + `hlsPath`. It needs no token. Treat it as private.
- To change channel, call `POST /api/play` again. The server closes the old stream first. Don't call DELETE in between.
- Call DELETE when the player closes. The server also stops a stream nobody has read for 45 seconds.
- `POST /api/play` can take up to 40 seconds on a slow channel. Show progress and allow cancel.
- 409 = all provider connections in use. 502/504 = channel isn't working; offer the next one in `channels`.
- If the stream 404s mid-game, call `POST /api/play` again once.
- Refresh games every 30 seconds while the screen is visible.

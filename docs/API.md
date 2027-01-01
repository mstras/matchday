# Matchday API, version 1

Base URL is the user's server. Send `Authorization: Bearer <API_TOKEN>` on every `/api/` call except `/api/health`. Times are ISO 8601 UTC. Errors are `{"error": "message"}`, written to be shown to the user. Ignore fields you don't know.

| Call | Returns |
|---|---|
| `GET /api/health` | `{ok, apiVersion}` |
| `GET /api/status` | `{channels, games, gamesWithChannels, sources:[{name, ok, lastSuccess, error, count}], playing:[{channelId, viewers}]}` |
| `GET /api/leagues` | `{leagues:[{id, name, sport}]}` |
| `GET /api/games?hours=24&league=nfl` | `{generatedAt, games:[Game]}` |
| `GET /api/games/:id` | `Game` |
| `GET /api/channels?q=&group=&offset=0&limit=100` | `{total, channels:[{id, name, group, logo, quality, now, next}]}`; `now`/`next` are `{title, subtitle, start, stop}` or null |
| `GET /api/groups` | `{groups:[string]}` |
| `POST /api/play` `{channelId, clientId}` | `{hlsPath}` |
| `DELETE /api/play/:clientId` | 204 |
| `GET /api/favorites`, `PUT` `{teamIds}` | `{teamIds}` |
| `GET /api/networks` | `{networks:[string]}` |
| `GET /api/corrections` | `{corrections:[...]}` |
| `POST /api/corrections` | `{kind:"pin"\|"block", gameId, channelId}` or `{kind:"network", channelId, network}` (null = never match by network) |
| `DELETE /api/corrections/:id` | 204 |
| `POST /api/refresh` | Reloads everything; can take minutes |

## Game

    { "id": "nfl-401", "league": "nfl", "leagueName": "NFL", "sport": "football",
      "name": "Las Vegas Raiders at Kansas City Chiefs", "start": "2026-12-31T20:25:00.000Z",
      "state": "upcoming|live|final|postponed", "detail": "Q3 4:12",
      "home": Team, "away": Team, "broadcasts": ["CBS"], "favorite": false,
      "channels": [{ "id", "name", "group", "logo", "quality": "4K|FHD|HD|SD|null",
                     "confidence": "pinned|confirmed|likely|possible", "reasons": ["..."] }] }

Team: `{id, name, shortName, nickname, location, abbreviation, logo, score}`. `score` is a string, or null before the game.

Games arrive in display order: live, upcoming, final, postponed, with favorites first in each. `channels` is best first and can be empty.

## App rules

- Play `channels[0]` on tap when it is `pinned`, `confirmed` or `likely`. If the best is only `possible`, show the list and ask.
- `clientId`: a UUID the app creates once per device and keeps.
- Playback URL = base URL + `hlsPath`. It needs no token. Treat it as private.
- To change channel, call `POST /api/play` again. The server closes the old stream first. Don't call DELETE in between.
- Call DELETE when the player closes. The server also stops a stream nobody has read for 45 seconds.
- `POST /api/play` can take up to 40 seconds on a slow channel. Show progress and allow cancel.
- 409 = all provider connections in use. 502/504 = channel isn't working; offer the next one in `channels`.
- If the stream 404s mid-game, call `POST /api/play` again once.
- Refresh games every 30 seconds while the screen is visible.

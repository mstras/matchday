# Changelog

## 0.2.0

- Sign in with a password instead of the API token. You create it the first time you open the dashboard, and the browser stays signed in.
- The Server page lists signed-in devices, signs them out, and changes the password.
- `API_TOKEN` is now optional and only for your own scripts. `PASSWORD` is a new optional setting, useful if you forget the password.

## 0.1.0

First version: the self-hosted server and its web dashboard.

- Matches today's games to the channels in your M3U playlist or Xtream login, using channel names, your TV guide and listed broadcasters. Each match shows how sure it is and why.
- Covers NFL, NBA, WNBA, MLB, NHL, college football and basketball, Premier League, Champions League, MLS, La Liga, F1, UFC, PGA, LPGA and tennis.
- Dashboard with live scores, a built-in player, a searchable TV guide, channel browsing, favorites and tools to correct matches.
- Keeps to your provider's stream limit, and converts video only when your device can't play it.

Known limits: team names are matched in English only, scores rely on ESPN's undocumented feed, and there are no Apple or Android apps yet.

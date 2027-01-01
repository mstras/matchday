# Matchday server (working name)

Matches today's games to the channels in your own IPTV playlist, and plays them in the Matchday apps.

## Run it

    cp .env.example .env        # fill in your playlist or Xtream login
    docker compose up -d

Or deploy it in Dockhand: use `docker-compose.yml` as the stack, and enter the settings from `.env.example` as its environment variables (mark the logins as secret). Every deploy pulls the latest image, which GitHub publishes after each passing change to `main`. To run your own changes, use `docker build -t ghcr.io/mstras/matchday .` and `docker compose up -d --pull never`.

Open `http://<server>:8780` and create a password. Do this from your home network: until a password exists, Matchday refuses setup through a proxy or from outside. Forgot it? Set `PASSWORD` in the stack and redeploy.

The dashboard has a live games board, a built-in player, a TV guide, channel browsing, favorites and tools to correct matches.

Use HTTPS when you reach it from outside your home. All video passes through this server, so away from home it uses your upload speed.

## Limits

- Browsers can't play every format. When yours can't, the server converts the video, which uses a lot of CPU while you watch.
- Scores come from ESPN's public but undocumented feed, which could change without notice.
- Team names are matched in English only.
- ESPN gives no broadcast times for golf or tennis days, so those rely on your TV guide for when a channel is showing them.
- Single tennis matches appear only when a channel or guide names both players.

`docs/API.md` is the contract for the apps. Tests: `npm ci && npm test` (needs ffmpeg).

## Versions

Set `MATCHDAY_VERSION` to stay on one version or roll back; leave it empty for the latest. To release, change the version in `package.json` (`npm version --no-git-tag-version 0.2.0`), add a matching section to `CHANGELOG.md` and push to `main`. Once the tests pass, GitHub publishes the image and the release.

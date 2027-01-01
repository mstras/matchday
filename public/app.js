const $ = (s) => document.querySelector(s);
/** Makes an element. Text is always set as text, never as HTML: channel names come from the provider. */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'style') for (const [a, b] of Object.entries(v)) e.style.setProperty(a, b);
    else if (k === 'class') e.className = v;
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((x) => x != null && x !== false));
  return e;
}
// Lucide (ISC). Fixed markup from this file, never from the provider.
const ICONS = {
  games: '<path d="M8 2v3"/><path d="M16 2v3"/><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M8 13h.01"/><path d="M12 13h.01"/><path d="M16 13h.01"/><path d="M8 17h.01"/><path d="M12 17h.01"/><path d="M16 17h.01"/>',
  guide: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  channels: '<path d="m17 2-5 5-5-5"/><rect width="20" height="15" x="2" y="7" rx="2"/>',
  fixes: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z"/>',
  server: '<rect width="20" height="8" x="2" y="2" rx="2" ry="2"/><rect width="20" height="8" x="2" y="14" rx="2" ry="2"/><line x1="6" x2="6.01" y1="6" y2="6"/><line x1="6" x2="6.01" y1="18" y2="18"/>',
  star: '<path d="M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z"/>',
  more: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  close: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  play: '<path d="M5 5a2 2 0 0 1 3.008-1.728l11.997 6.998a2 2 0 0 1 .003 3.458l-12 7A2 2 0 0 1 5 19z"/>',
  pause: '<rect x="14" y="3" width="5" height="18" rx="1"/><rect x="5" y="3" width="5" height="18" rx="1"/>',
  sound: '<path d="M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z"/><path d="M16 9a5 5 0 0 1 0 6"/><path d="M19.364 18.364a9 9 0 0 0 0-12.728"/>',
  mute: '<path d="M11 4.702a.7.7 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.7.7 0 0 0 11 19.298z"/><path d="m16.5 14.5 5-5"/><path d="m16.5 9.5 5 5"/>',
  full: '<path d="M8 3H5a2 2 0 0 0-2 2v3"/><path d="M21 8V5a2 2 0 0 0-2-2h-3"/><path d="M3 16v3a2 2 0 0 0 2 2h3"/><path d="M16 21h3a2 2 0 0 0 2-2v-3"/>',
  pip: '<path d="M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4"/><rect width="10" height="7" x="12" y="13" rx="2"/>',
  prev: '<path d="m15 18-6-6 6-6"/>',
  next: '<path d="m9 18 6-6-6-6"/>',
};
function icon(name) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('class', 'i'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = ICONS[name];
  return s;
}
const iconBtn = (name, label, onclick, extra = {}) => h('button', { type: 'button', ...extra, class: `icon ${extra.class ?? ''}`, 'aria-label': label, title: label, onclick }, icon(name));
const memory = { get(k, d) { try { return JSON.parse(localStorage.getItem(`md.${k}`)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(`md.${k}`, JSON.stringify(v)); } catch { /* private mode */ } } };

try { localStorage.removeItem('md.token'); } catch { /* from an older version */ }
const clientId = (() => { // randomUUID needs HTTPS, and this is often opened over plain HTTP at home
  try { const old = sessionStorage.getItem('md.client'); if (old) return old; } catch { /* fall through */ }
  const id = `web-${[...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('')}`;
  try { sessionStorage.setItem('md.client', id); } catch { /* fine */ }
  return id;
})();
async function api(path, method = 'GET', body, opts = {}) {
  let r;
  try {
    r = await fetch(path, { ...opts, method, headers: body ? { 'content-type': 'application/json' } : {}, body: body && JSON.stringify(body) });
  } catch (e) { if (e.name === 'AbortError') throw e; throw Object.assign(new Error("Can't reach the Matchday server. Check that it's running."), { status: 0 }); }
  if (r.status === 401) { if (!$('#shell').hidden) start(); throw Object.assign(new Error('Sign in again'), { status: 401 }); }
  const j = r.status === 204 ? null : await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || `The server answered with error ${r.status}`), { status: r.status });
  return j;
}
let toastTimer;
function toast(msg) { $('#toast').textContent = msg; clearTimeout(toastTimer); toastTimer = setTimeout(() => { $('#toast').textContent = ''; }, 4500); }
const attempt = async (job) => { try { return await job(); } catch (e) { if (e.status !== 401 && e.name !== 'AbortError') toast(e.message); } };
const time = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const dayOf = (t) => new Date(t).toDateString();
const debounce = (f, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`;

// ---- motion ----
const calm = matchMedia('(prefers-reduced-motion: reduce)');
/** Runs a change so the player and the marked title travel to their new places. Resolves once the page has changed. */
function morph(change) {
  if (!document.startViewTransition || calm.matches || document.hidden || document.fullscreenElement) { change(); return Promise.resolve(); }
  const t = document.startViewTransition(change);
  t.ready.catch(() => {}); t.finished.catch(() => {}); // a newer change simply takes over
  return t.updateCallbackDone;
}
/** Marks the one element whose text flies into the player's title. */
function carry(el) { for (const e of document.querySelectorAll('.fly')) e.classList.remove('fly'); el?.classList.add('fly'); }
/** A soft block that slides to the selected item instead of jumping. */
const thumbs = {};
function slide(box, key) {
  const on = box.querySelector('[aria-current],[aria-pressed=true]'); if (!on) return;
  const to = { left: `${on.offsetLeft}px`, top: `${on.offsetTop}px`, width: `${on.offsetWidth}px`, height: `${on.offsetHeight}px` };
  let t = box.querySelector('.thumb'); if (!t) { t = h('span', { class: 'thumb', 'aria-hidden': 'true' }); box.prepend(t); }
  const from = thumbs[key]; if (from) { t.style.transition = 'none'; Object.assign(t.style, from); void t.offsetWidth; t.style.transition = ''; }
  Object.assign(t.style, to); thumbs[key] = to;
}
/** A score that just changed rolls from the old number to the new one. */
const scores = new Map(), rolled = new Map();
function num(g, side, cls = 'num') {
  const v = g[side].score, old = rolled.get(`${g.id}${side}`);
  return h('span', { class: cls }, old != null && old !== v ? h('span', { class: 'roll' }, h('i', { 'aria-hidden': 'true' }, old), h('b', {}, v)) : v);
}

// ---- shared state ----
let games = [], favorites = new Set(), groups = null, networks = null;
const ORDER = ['nfl', 'nba', 'mlb', 'nhl', 'epl', 'ucl', 'f1', 'ufc', 'ncaaf', 'mls', 'laliga', 'wnba', 'pga', 'tennis', 'lpga', 'ncaam', 'ncaaw'];
const rank = (g) => (g.favorite ? -100 : 0) + (ORDER.indexOf(g.league) + 1 || 99);
const filter = { league: '', show: memory.get('show', 'yes'), q: '' };
const sideNames = (g) => (g.home ? `${g.away.shortName} at ${g.home.shortName}` : g.title);
const fullTitle = (g) => (g.home ? g.title : [g.title, g.subtitle].filter(Boolean).join(': '));
const best = (g) => g.channels[0];
const onLater = (c) => c.airs && Date.parse(c.airs.start) > Date.now() + 5 * 60_000;
const TONE = { pinned: 'ok', confirmed: 'ok', likely: 'wait', possible: '' };
const pill = (c) => h('span', { class: `pill ${TONE[c.confidence]}` }, SAYS[c.confidence]);
const SAYS = { pinned: 'Chosen by you', confirmed: 'Confirmed', likely: 'Likely', possible: 'Might be it' };
function clock(g) {
  if (g.state === 'live') return [g.home || !g.allDay ? (g.detail && g.detail !== 'in' ? g.detail : 'Live') : 'In progress', g.leagueName];
  if (g.state === 'postponed') return ['Postponed', g.leagueName];
  if (g.allDay) return [dayOf(g.start) === dayOf(Date.now()) ? 'Today' : new Date(g.start).toLocaleDateString([], { weekday: 'short' }), g.leagueName];
  return [time(g.start), g.leagueName];
}
function logo(url, name, cls = '') {
  const initials = cls.includes('ch') ? icon('channels') : (name || '?').split(/\s+/).slice(-2).map((w) => w[0]).join('');
  const box = h('span', { class: `logo ${cls}`, 'aria-hidden': 'true' });
  if (url && /^https?:/.test(url)) box.append(h('img', { src: url, alt: '', loading: 'lazy', referrerPolicy: 'no-referrer', onerror: () => box.replaceChildren(initials) }));
  else box.append(initials);
  return box;
}
function star(id, name) {
  const on = favorites.has(id);
  return iconBtn('star', on ? `Unfollow ${name}` : `Follow ${name}`, (e) => { e.stopPropagation(); attempt(() => toggleFavorite(id)); }, { class: 'star', 'aria-pressed': String(on) });
}
async function toggleFavorite(id) {
  const next = new Set(favorites); next.has(id) ? next.delete(id) : next.add(id);
  favorites = new Set((await api('/api/favorites', 'PUT', { teamIds: [...next] })).teamIds);
  await loadGames(true);
  if (view !== 'games') render();
}
async function loadGames(force = false) {
  const r = await api('/api/games?hours=36');
  const changed = force || JSON.stringify(r.games) !== JSON.stringify(games);
  games = r.games;
  if (!changed) return;
  rolled.clear();
  for (const g of games) for (const s of ['home', 'away']) if (g[s]?.score != null) { const k = `${g.id}${s}`, old = scores.get(k); if (old != null && old !== g[s].score) rolled.set(k, old); scores.set(k, g[s].score); }
  renderRail(); if (!now.channel) renderBoard(); else hudTitle();
  if (view === 'games') renderGames();
  rolled.clear(); renderSide();
}

// ---- player ----
const now = { channel: null, game: null, list: [], hls: null, abort: null, retried: false, live: true };
const stage = $('#stage');
let video, notice, hud = {};
const can = (type) => { const M = window.ManagedMediaSource || window.MediaSource; return !!M?.isTypeSupported(type) || !!document.createElement('video').canPlayType(type); };
const device = { hevc: can('video/mp4; codecs="hvc1.1.6.L120.90"'), ac3: can('audio/mp4; codecs="ac-3"') };

function buildPlayer() {
  video = h('video', { playsInline: true, autoplay: true });
  video.volume = memory.get('volume', 1); video.muted = memory.get('muted', false);
  notice = h('div', { class: 'notice', role: 'status' });
  const toggle = () => (video.paused ? video.play().catch(() => {}) : video.pause());
  hud = {
    name: h('b'), sub: h('span'), pick: h('select', { class: 'wide', 'aria-label': 'Channel for this game', onchange: () => play(now.list[hud.pick.selectedIndex], now.game, now.list) }),
    toggle: iconBtn('pause', 'Pause', toggle), mute: iconBtn('sound', 'Mute', () => { video.muted = !video.muted; }),
    volume: h('input', { type: 'range', class: 'wide', min: 0, max: 1, step: 0.05, value: video.volume, 'aria-label': 'Volume', oninput: () => { video.volume = +hud.volume.value; video.muted = false; } }),
    live: h('button', { type: 'button', class: 'live', onclick: goLive }, 'Live'),
    prev: iconBtn('prev', 'Previous channel', () => step(-1), { class: 'wide step' }), next: iconBtn('next', 'Next channel', () => step(1), { class: 'wide step' }),
  };
  const pip = document.pictureInPictureEnabled && iconBtn('pip', 'Picture in picture', () => (document.pictureInPictureElement ? document.exitPictureInPicture() : video.requestPictureInPicture()).catch(() => toast("Picture in picture isn't ready yet")), { class: 'wide step' });
  const panel = h('div', { class: 'hud' },
    h('div', {}, h('div', { class: 'title' }, hud.name, hud.sub), now.game && iconBtn('more', 'Game details', () => openGame(now.game.id), { class: 'wide' }), iconBtn('close', 'Stop watching', stop)),
    h('div', {}, hud.toggle, hud.mute, hud.volume, hud.live, h('span', { class: 'space' }), hud.prev, hud.pick, hud.next, pip, iconBtn('full', 'Full screen', fullscreen)));
  const sync = () => { const p = video.paused; hud.toggle.classList.toggle('solid', true); hud.toggle.replaceChildren(icon(p ? 'play' : 'pause')); hud.toggle.title = p ? 'Play' : 'Pause'; hud.toggle.setAttribute('aria-label', hud.toggle.title); wake(); };
  video.addEventListener('play', sync); video.addEventListener('pause', sync);
  video.addEventListener('playing', () => { if (now.started) notice.replaceChildren(); });
  video.addEventListener('volumechange', () => {
    const m = video.muted || !video.volume; hud.mute.replaceChildren(icon(m ? 'mute' : 'sound')); hud.mute.title = m ? 'Unmute' : 'Mute'; hud.mute.setAttribute('aria-label', hud.mute.title);
    memory.set('volume', video.volume); memory.set('muted', video.muted);
  });
  video.dispatchEvent(new Event('volumechange'));
  video.addEventListener('timeupdate', () => { const behind = lag(); hud.live.textContent = behind > 20 ? `${Math.round(behind)}s behind` : 'Live'; hud.live.classList.toggle('on', behind <= 20); hud.live.title = behind > 20 ? 'Go to live' : ''; });
  panel.addEventListener('click', (e) => { if (e.target === panel) { if (document.body.classList.contains('mini')) { location.hash = now.game ? '#games' : location.hash; scrollTo({ top: 0, behavior: 'smooth' }); } else if (matchMedia('(hover:hover)').matches) toggle(); } });
  panel.addEventListener('dblclick', (e) => { if (e.target === panel) fullscreen(); });
  stage.replaceChildren(video, notice, panel);
}
const edge = () => (now.hls?.liveSyncPosition ?? (video.seekable.length ? video.seekable.end(video.seekable.length - 1) - 6 : video.currentTime));
const lag = () => Math.max(0, edge() - video.currentTime);
function goLive() { video.currentTime = edge(); video.play().catch(() => {}); }
function fullscreen() { if (document.fullscreenElement) document.exitFullscreen(); else if (stage.requestFullscreen) stage.requestFullscreen().catch(() => {}); else video.webkitEnterFullscreen?.(); }
function step(d) { const i = now.list.findIndex((c) => c.id === now.channel.id); const n = now.list[(i + d + now.list.length) % now.list.length]; if (n && n.id !== now.channel.id) play(n, now.game, now.list); }
function hudTitle() {
  if (!now.channel) return;
  const g = now.game && games.find((x) => x.id === now.game.id);
  if (g) now.game = g;
  hud.name.textContent = now.game ? (now.game.home && now.game.home.score != null ? `${now.game.away.shortName} ${now.game.away.score}, ${now.game.home.shortName} ${now.game.home.score}` : fullTitle(now.game)) : now.channel.name;
  hud.sub.textContent = now.game ? [now.game.state === 'live' && now.game.detail, now.channel.name].filter(Boolean).join(', ') : now.channel.now?.title ?? now.channel.group;
  document.title = `${hud.name.textContent} | Matchday`;
}
let idleTimer;
function wake() { stage.classList.remove('idle'); clearTimeout(idleTimer); if (now.channel && video && !video.paused && !notice.hasChildNodes()) idleTimer = setTimeout(() => { if (!stage.querySelector('.hud :focus-visible')) stage.classList.add('idle'); }, 3000); }
for (const e of ['pointermove', 'pointerdown', 'focusin']) stage.addEventListener(e, wake);

async function play(channel, game = null, list = null, retry = false) {
  now.abort?.abort(); now.hls?.destroy(); now.hls = null;
  const abort = new AbortController();
  Object.assign(now, { channel, game, list: list?.length ? list : [channel], abort, retried: retry, started: false });
  await morph(() => {
  if (abort.signal.aborted) return;
  buildPlayer(); hudTitle();
  hud.pick.replaceChildren(...now.list.map((c) => h('option', {}, c.name))); hud.pick.selectedIndex = Math.max(0, now.list.findIndex((c) => c.id === channel.id));
  for (const e of [hud.pick, hud.prev, hud.next]) e.hidden = now.list.length < 2;
  if ($('#sheet').open) $('#sheet').close();
  if (view === 'games' && !retry) { scrollTo(0, 0); slotSeen = true; }
  document.body.classList.add('playing'); place(); carry(hud.name); renderRail();
  const recent = memory.get('recent', []).filter((c) => c.id !== channel.id);
  memory.set('recent', [{ id: channel.id, name: channel.name, group: channel.group, logo: channel.logo, quality: channel.quality }, ...recent].slice(0, 12));
  notice.replaceChildren(h('b', {}, `Starting ${channel.name}`), h('div', { class: 'loader' }));
  renderSide();
  });
  if (abort.signal.aborted) return;
  let r;
  try { r = await api('/api/play', 'POST', { channelId: channel.id, clientId, ...device }, { signal: abort.signal }); } catch (e) { if (!abort.signal.aborted) failed(e); return; }
  if (abort.signal.aborted) return;
  now.started = true;
  const begin = () => video.play().catch((e) => { if (e.name === 'NotAllowedError') { video.muted = true; video.play().catch(() => {}); toast('Started without sound. Use the speaker button to turn it on.'); } });
  const lost = () => { if (abort.signal.aborted) return; if (!now.retried) play(channel, game, now.list, true); else failed(new Error('The stream stopped.')); };
  const Hls = window.Hls;
  if (Hls?.isSupported()) {
    const hls = now.hls = new Hls({ backBufferLength: 60, liveSyncDurationCount: 3, liveDurationInfinity: true, manifestLoadingMaxRetry: 2 });
    let fixes = 0;
    hls.on(Hls.Events.MANIFEST_PARSED, begin);
    hls.on(Hls.Events.ERROR, (_e, d) => { if (!d.fatal) return; if (d.type === Hls.ErrorTypes.MEDIA_ERROR && fixes++ < 2) hls.recoverMediaError(); else if (d.type === Hls.ErrorTypes.MEDIA_ERROR) failed(new Error("This browser can't play this channel's format.")); else lost(); });
    hls.loadSource(r.hlsPath); hls.attachMedia(video);
  } else { video.src = r.hlsPath; video.addEventListener('error', lost, { once: true }); begin(); }
  // A stream that has played for a while earns a fresh retry.
  setTimeout(() => { if (now.abort === abort && !video.paused) now.retried = false; }, 60_000);
}
function failed(e) {
  now.hls?.destroy(); now.hls = null;
  const i = now.list.findIndex((c) => c.id === now.channel.id), next = now.list[i + 1];
  notice.replaceChildren(h('b', {}, e.message), h('div', { class: 'follow' },
    next && h('button', { type: 'button', class: 'primary', onclick: () => play(next, now.game, now.list) }, 'Try the next channel'),
    h('button', { type: 'button', onclick: () => play(now.channel, now.game, now.list) }, 'Try again')));
  wake();
}
function stop() {
  now.abort?.abort(); now.hls?.destroy(); Object.assign(now, { channel: null, game: null, list: [], hls: null, abort: null });
  if (document.fullscreenElement) document.exitFullscreen();
  video.removeAttribute('src'); video.load(); carry(null);
  attempt(() => api(`/api/play/${clientId}`, 'DELETE'));
  document.title = 'Matchday';
  morph(() => { document.body.classList.remove('playing'); stage.classList.remove('idle'); renderBoard(); renderRail(); place(); });
}
addEventListener('pagehide', () => { if (now.channel) fetch(`/api/play/${clientId}`, { method: 'DELETE', keepalive: true }); });
/** The player shrinks into the corner when its place on the page is out of view. */
let slotSeen = true;
new IntersectionObserver(([e]) => { slotSeen = e.intersectionRatio > 0.3; place(); }, { threshold: [0, 0.3, 0.6] }).observe($('#slot'));
function place() { document.body.classList.toggle('mini', !!now.channel && (view !== 'games' || !slotSeen)); }
addEventListener('keydown', (e) => {
  if (!now.channel || e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,select,textarea,dialog') || (e.target.closest('button,a') && (e.key === ' ' || e.key === 'Enter'))) return;
  const act = { ' ': () => (video.paused ? video.play() : video.pause()), k: () => (video.paused ? video.play() : video.pause()), m: () => { video.muted = !video.muted; }, f: fullscreen, l: goLive, '[': () => step(-1), ']': () => step(1) }[e.key];
  if (act) { e.preventDefault(); act(); wake(); }
});

// ---- scoreboard and live list ----
function featured() {
  const playable = games.filter((g) => g.channels.length && !['final', 'postponed'].includes(g.state));
  const sure = (g) => (best(g).confidence === 'possible' ? 50 : 0);
  return playable.filter((g) => g.state === 'live').sort((a, b) => rank(a) + sure(a) - rank(b) - sure(b))[0]
    ?? playable.filter((g) => !g.allDay).sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || rank(a) - rank(b))[0] ?? playable[0];
}
function renderBoard() {
  const g = featured();
  const ns = 'http://www.w3.org/2000/svg', m = document.createElementNS(ns, 'svg');
  m.setAttribute('class', 'markings'); m.setAttribute('viewBox', '0 0 320 180'); m.setAttribute('preserveAspectRatio', 'xMidYMid slice'); m.setAttribute('aria-hidden', 'true');
  for (const d of ['M160 0v180', 'M115 90a45 45 0 1090 0a45 45 0 10-90 0', 'M0 40h46v100H0M0 68h18v44H0M46 72a24 24 0 010 36', 'M320 40h-46v100h46M320 68h-18v44h18M274 72a24 24 0 000 36']) { const p = document.createElementNS(ns, 'path'); p.setAttribute('d', d); m.append(p); }
  if (!g) {
    stage.replaceChildren(m, h('div', { class: 'board' }, h('span'), h('div', { class: 'solo' }, h('h2', {}, 'Nothing to show yet'), h('p', { class: 'soft' }, games.length ? "None of today's games have a channel. Check your playlist on the Server page." : 'Games appear here once the schedule loads.')), h('span')));
    return;
  }
  const [a, b] = clock(g), live = g.state === 'live', c = best(g);
  const side = (t) => h('div', { class: 'side' }, logo(t.logo, t.name), h('div', { class: 'name' }, t.shortName));
  const scored = live && g.home?.score != null;
  stage.replaceChildren(m, h('div', { class: 'board' },
    h('div', { class: 'when' }, live ? h('b', {}, a) : dayOf(g.start) === dayOf(Date.now()) ? 'Up next' : 'Tomorrow', ` ${b}`),
    g.home ? h('div', { class: 'faceoff' }, side(g.away), h('div', { class: `score ${scored ? '' : 'time'}` }, scored ? [num(g, 'away', ''), h('span', { class: 'dash' }, '–'), num(g, 'home', '')] : live ? 'Live' : time(g.start)), side(g.home))
      : h('div', { class: 'solo' }, h('h2', {}, g.title), h('p', {}, [g.subtitle, !live && !g.allDay && time(g.start)].filter(Boolean).join(', '))),
    h('div', { class: 'go' }, h('button', { class: 'primary', type: 'button', onclick: () => watch(g, stage.querySelector('.score, .solo h2')) }, `Watch on ${c.name}`), h('button', { type: 'button', onclick: () => openGame(g.id) }, 'Details'))));
}
/** Plays the best channel, unless the server isn't sure or it isn't on yet. Then the person picks. */
function watch(g, from) { const c = best(g); if (!c || c.confidence === 'possible' || onLater(c)) openGame(g.id); else { carry(from); play(c, g, g.channels); } }
function renderRail() {
  const live = games.filter((g) => g.state === 'live' && g.channels.length).sort((a, b) => rank(a) - rank(b));
  const soon = live.length ? [] : games.filter((g) => g.state === 'upcoming' && !g.allDay && g.channels.length).slice(0, 8);
  const pos = $('#rail ul')?.scrollTop ?? 0;
  $('#rail').replaceChildren(h('h2', {}, live.length ? 'Live now' : 'Coming up'), h('ul', {}, (live.length ? live : soon).slice(0, 40).map((g) => h('li', {}, h('button', { type: 'button', class: now.game?.id === g.id ? 'on' : '', onclick: (e) => watch(g, e.currentTarget.querySelector('.t')) },
    h('span', { class: 't' }, sideNames(g)), h('span', { class: 'n' }, g.home?.score != null ? `${g.away.score}–${g.home.score}` : ''), h('span', { class: 'soft' }, clock(g).join(', ')))))),
    live.length || soon.length ? '' : h('p', { class: 'soft' }, 'No games with a channel right now.'));
  $('#rail ul').scrollTop = pos;
}

// ---- views ----
let view = 'games', drawn = 0;
const root = $('#view');
const expanded = new Set();
const empty = (title, text) => h('div', { class: 'empty' }, h('b', {}, title), h('span', { class: 'soft' }, text));
const search = (label, value, on) => h('input', { type: 'search', placeholder: label, 'aria-label': label, value, oninput: debounce((e) => on(e.target.value.trim())) });
const select = (label, options, value, on) => { const s = h('select', { 'aria-label': label, onchange: () => on(s.value) }, options.map(([v, t]) => h('option', { value: v }, t))); s.value = value; return s; };

function gameRow(g) {
  const [a, b] = clock(g), c = best(g);
  const line = (t) => h('div', {}, logo(t.logo, t.name), h('span', { class: 'name' }, t.shortName), t.score != null && num(g, t === g.home ? 'home' : 'away'));
  return h('li', {}, h('div', { class: `game ${g.state}`, onclick: () => openGame(g.id) },
    h('div', { class: 'clock' }, h('b', {}, a), b),
    h('div', { class: 'sides' }, g.home ? [line(g.away), line(g.home)] : [h('div', {}, h('span', { class: 'name' }, g.title)), g.subtitle && h('div', { class: 'soft' }, g.subtitle)]),
    h('div', { class: 'where' }, c ? [h('div', { title: c.name }, c.name), h('div', { class: 'meta' }, pill(c), onLater(c) && h('span', {}, `On at ${time(c.airs.start)}`), g.channels.length > 1 && h('span', {}, `${g.channels.length - 1} more`))] : h('div', { class: 'soft' }, g.broadcasts.length ? `No channel found. Airs on ${g.broadcasts.join(', ')}` : 'No channel found')),
    h('div', { class: 'acts' }, c && g.state !== 'final' && h('button', { type: 'button', class: 'box', onclick: (e) => { e.stopPropagation(); watch(g, e.target.closest('.game').querySelector('.sides')); } }, 'Watch'), iconBtn('more', `Details for ${fullTitle(g)}`, (e) => { e.stopPropagation(); openGame(g.id); }))));
}
function renderGames() {
  const typing = document.activeElement?.type === 'search' && root.contains(document.activeElement);
  const words = filter.q.toLowerCase().split(/\s+/).filter(Boolean);
  const base = games.filter((g) => (filter.show === 'all' || (filter.show === 'yes' ? g.channels.length : filter.show === 'no' ? !g.channels.length : g.favorite))
    && words.every((w) => [g.title, g.subtitle, g.leagueName, ...g.channels.map((c) => c.name)].join(' ').toLowerCase().includes(w)));
  const counts = new Map();
  for (const g of base) counts.set(g.league, (counts.get(g.league) ?? 0) + 1);
  if (filter.league && !counts.has(filter.league)) counts.set(filter.league, 0);
  const shown = base.filter((g) => !filter.league || g.league === filter.league);
  const names = new Map(games.map((g) => [g.league, g.leagueName]));
  const league = (id, name, n) => h('button', { type: 'button', 'aria-pressed': String(filter.league === id), onclick: () => { filter.league = id; renderGames(); } }, name, h('span', {}, n));
  const today = dayOf(Date.now()), by = (a, b) => Date.parse(a.start) - Date.parse(b.start) || rank(a) - rank(b);
  const sections = [
    ['Live now', shown.filter((g) => g.state === 'live').sort((a, b) => rank(a) - rank(b))],
    ['Later today', shown.filter((g) => g.state === 'upcoming' && dayOf(g.start) === today).sort(by)],
    ['Tomorrow', shown.filter((g) => g.state === 'upcoming' && dayOf(g.start) !== today).sort(by)],
    ['Finished', shown.filter((g) => g.state === 'final').sort((a, b) => -by(a, b))], ['Postponed', shown.filter((g) => g.state === 'postponed')],
  ].filter(([, l]) => l.length);
  const bar = typing ? root.querySelector('.bar') : h('div', { class: 'bar' }, search('Search games, teams or channels', filter.q, (v) => { filter.q = v; renderGames(); }),
    select('Which games', [['yes', 'With a channel'], ['fav', 'Teams I follow'], ['no', 'No channel found'], ['all', 'All games']], filter.show, (v) => { filter.show = v; memory.set('show', v); renderGames(); }));
  const rest = [h('div', { class: 'leagues' }, league('', 'All', base.length), [...counts].sort((a, b) => ORDER.indexOf(a[0]) - ORDER.indexOf(b[0])).map(([id, n]) => league(id, names.get(id) ?? id, n))),
    sections.length ? sections.map(([title, list]) => { const cap = expanded.has(title) ? list.length : 30; return h('section', {}, h('div', { class: 'head' }, h('h2', {}, title), h('span', { class: 'count' }, list.length)), h('ul', { class: 'rows' }, list.slice(0, cap).map(gameRow)),
      list.length > cap && h('button', { type: 'button', class: 'more', onclick: () => { expanded.add(title); renderGames(); } }, `Show all ${list.length}`)); })
      : filter.show === 'fav' ? empty('No games for teams you follow', 'Open any game and press Follow next to a team. Its games will show here and move to the top everywhere.')
        : empty('No games match', games.length ? 'Try another league, or choose All games.' : 'The schedule is still loading. It can take a minute after the server starts.')].flat();
  const strip = root.querySelector('.leagues')?.scrollLeft ?? 0;
  if (typing) { while (bar.nextSibling) bar.nextSibling.remove(); root.append(...rest); } else root.replaceChildren(bar, ...rest);
  const tabs = root.querySelector('.leagues'); tabs.scrollLeft = strip; slide(tabs, 'league');
}

async function groupSelect(value, on) {
  groups ??= (await api('/api/groups')).groups;
  return select('Channel group', [['', 'All groups'], ...groups.map((g) => [g, g])], value, on);
}
const chans = { q: '', group: '', tab: 'all' };
function channelRow(c) {
  const n = c.now, done = n && (Date.now() - Date.parse(n.start)) / (Date.parse(n.stop) - Date.parse(n.start));
  return h('li', {}, h('div', { class: 'chan' }, logo(c.logo, c.name, 'ch'), h('div', { class: 'nm' }, c.name, h('div', { class: 'soft' }, c.group)),
    h('div', { class: 'on' }, n ? [h('div', { title: n.title }, n.title), h('progress', { value: done, max: 1, 'aria-label': 'Progress' }), c.next && h('div', { class: 'soft' }, `${time(c.next.start)} ${c.next.title}`)] : c.next && h('div', { class: 'soft' }, `${time(c.next.start)} ${c.next.title}`)),
    h('div', { class: 'acts' }, star(`channel:${c.id}`, c.name), iconBtn('more', `Options for ${c.name}`, () => openChannel(c)), h('button', { type: 'button', class: 'box', onclick: () => play(c) }, 'Watch'))));
}
async function renderChannels() {
  const mine = ++drawn, list = h('ul', { class: 'rows' }), foot = h('div'), count = h('span', { class: 'soft' });
  let offset = 0;
  const more = async () => {
    if (chans.tab === 'recent') { const r = memory.get('recent', []); list.replaceChildren(...r.map(channelRow)); if (!r.length) foot.replaceChildren(empty('No recent channels', 'Channels you watch in this browser show up here.')); return; }
    const r = await api(`/api/channels?${new URLSearchParams({ q: chans.q, group: chans.group, offset, limit: chans.tab === 'fav' ? 500 : 60, ...(chans.tab === 'fav' ? { starred: true } : {}) })}`);
    if (mine !== drawn) return;
    list.append(...r.channels.map(channelRow)); offset += r.channels.length; count.textContent = plural(r.total, 'channel');
    foot.replaceChildren(offset < r.total ? h('button', { type: 'button', class: 'more', onclick: () => attempt(more) }, 'Show more') : r.total ? '' : chans.tab === 'fav' ? empty('No starred channels', 'Press the star next to a channel to keep it here.') : empty('No channels match', 'Try fewer words or another group.'));
  };
  const redo = () => { const f = document.activeElement?.type === 'search'; if (!f) return renderChannels(); drawnReset(); };
  const drawnReset = () => { offset = 0; list.replaceChildren(); foot.replaceChildren(); attempt(more); };
  const group = await groupSelect(chans.group, (v) => { chans.group = v; redo(); });
  if (mine !== drawn) return;
  root.replaceChildren(h('div', { class: 'bar' }, search('Search channels', chans.q, (v) => { chans.q = v; redo(); }), group, select('Which channels', [['all', 'All channels'], ['fav', 'Starred'], ['recent', 'Recent']], chans.tab, (v) => { chans.tab = v; renderChannels(); }), count), list, foot);
  await more();
}

const epg = { from: null, q: '', group: '' };
async function renderGuide() {
  const mine = ++drawn, HOURS = innerWidth <= 820 ? 2 : 3, PX = innerWidth <= 820 ? 190 : Math.max(230, (root.clientWidth - 214) / HOURS);
  const half = 1_800_000, from = epg.from ?? Math.floor(Date.now() / half) * half, x = (t) => ((t - from) / 3_600_000) * PX;
  const shift = (n) => { epg.from = n === null ? null : from + n * 3_600_000; renderGuide(); };
  const inner = h('div', { class: 'in' }), foot = h('div'), count = h('span', { class: 'soft' });
  const start = () => {
    offset = 0;
    inner.replaceChildren(h('div', { class: 'row times' }, h('div', { class: 'c' }, new Date(from).toLocaleDateString([], { weekday: 'long' })), h('div', { class: 'lane' }, Array.from({ length: HOURS * 2 }, (_, i) => h('span', { style: { left: `${i * PX / 2}px` } }, time(from + i * half))))));
    if (Date.now() > from && Date.now() < from + HOURS * 3_600_000) inner.append(h('div', { class: 'line', style: { left: `${(innerWidth <= 820 ? 112 : 210) + x(Date.now())}px` } }));
  };
  let offset = 0;
  const more = async () => {
    const r = await api(`/api/guide?${new URLSearchParams({ from: new Date(from).toISOString(), hours: HOURS, q: epg.q, group: epg.group, offset, limit: 50 })}`);
    if (mine !== drawn) return;
    offset += r.channels.length; count.textContent = `${plural(r.total, 'channel')} with listings`;
    inner.append(...r.channels.map((c) => h('div', { class: 'row' }, h('button', { type: 'button', class: 'c', title: `Watch ${c.name}`, onclick: () => play(c) }, logo(c.logo, c.name, 'ch'), c.name),
      h('div', { class: 'lane' }, c.programmes.map((p) => { const a = Date.parse(p.start), b = Date.parse(p.stop), on = a <= Date.now() && b > Date.now(), left = Math.max(0, x(a));
        return h('button', { type: 'button', class: `p ${on ? 'now' : ''}`, title: `${p.title}, ${time(a)} to ${time(b)}`, style: { left: `${left}px`, width: `${Math.max(3, Math.min(HOURS * PX, x(b)) - left - 3)}px` }, onclick: () => (on ? play({ ...c, now: p }) : openChannel(c, p)) }, h('b', {}, p.title), h('span', {}, p.subtitle || `${time(a)} to ${time(b)}`)); })))));
    foot.replaceChildren(offset < r.total ? h('button', { type: 'button', class: 'more', onclick: () => attempt(more) }, 'Show more channels') : r.total ? '' : empty('No listings here', epg.q || epg.group ? 'Try another search or group.' : "Your provider's guide may still be loading. Check it on the Server page."));
  };
  const group = await groupSelect(epg.group, (v) => { epg.group = v; renderGuide(); });
  if (mine !== drawn) return;
  start(); const box = h('div', { class: 'epg', style: { '--w': `${HOURS * PX}px` } }, inner);
  root.replaceChildren(h('div', { class: 'bar' }, search('Search shows or channels', epg.q, (v) => { epg.q = v; start(); attempt(more); }), group, iconBtn('prev', 'Earlier', () => shift(-HOURS + 1)), h('button', { type: 'button', onclick: () => shift(null) }, 'Now'), iconBtn('next', 'Later', () => shift(HOURS - 1)), count), box, foot);
  await more();
}

async function renderFixes() {
  const mine = ++drawn;
  const [c, m] = await Promise.all([api('/api/corrections'), api('/api/missed')]);
  if (mine !== drawn) return;
  const area = h('textarea', { readOnly: true, 'aria-label': 'Missed channels', value: m.groups.map((g) => `${g.style} (${g.count})\n${g.examples.map((x) => `  ${x}`).join('\n')}`).join('\n\n') });
  const copy = async () => { area.select(); let ok = false; try { await navigator.clipboard.writeText(area.value); ok = true; } catch { ok = document.execCommand('copy'); } toast(ok ? 'Copied' : 'Press Ctrl+C to copy'); };
  const what = (x) => (x.kind === 'network' ? (x.network ? `Is ${x.network}` : 'Never matched by network') : x.kind === 'pin' ? `Right for ${x.gameTitle ?? 'a past game'}` : `Wrong for ${x.gameTitle ?? 'a past game'}`);
  root.replaceChildren(h('div', { class: 'cols' },
    h('section', {}, h('div', { class: 'head' }, h('h2', {}, 'Your corrections'), c.corrections.length > 0 && h('span', { class: 'soft' }, c.corrections.length)),
      c.corrections.length ? h('table', {}, h('tbody', {}, [...c.corrections].reverse().map((x) => h('tr', {}, h('td', {}, x.channelName ?? 'A channel no longer in your playlist', h('div', { class: 'soft' }, what(x))), h('td', {}, h('button', { type: 'button', onclick: () => attempt(async () => { await api(`/api/corrections/${x.id}`, 'DELETE'); toast('Undone'); await loadGames(true); renderFixes(); }) }, 'Undo'))))))
        : empty('No corrections yet', "Open a game and mark a channel right or wrong, or open a channel's options to say which network it is.")),
    h('section', {}, h('div', { class: 'head' }, h('h2', {}, 'Channels that matched nothing'), h('span', { class: 'soft' }, m.total)),
      m.total ? [h('p', { class: 'soft' }, 'These are named like a game. Some belong to leagues Matchday does not cover. Copy the list to report ones that should have matched.'), h('div', { class: 'bar' }, h('button', { type: 'button', onclick: copy }, 'Copy list')), area] : empty('Nothing missed', 'Every channel named like a game was matched.'))));
}
async function renderServer() {
  const mine = ++drawn, [s, dev] = await Promise.all([api('/api/status'), api('/api/devices')]);
  if (mine !== drawn) return;
  const ago = (t) => { if (!t) return 'Never'; const m = Math.round((Date.now() - Date.parse(t)) / 60_000); return m < 1 ? 'Just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} hr ago`; };
  const names = new Map((await api('/api/leagues')).leagues.map((l) => [l.id, l.name]));
  if (mine !== drawn) return;
  const label = (n) => (n.startsWith('Scores: ') ? names.get(n.slice(8)) ?? n.slice(8).toUpperCase() : n);
  const table = (rows, unit) => h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Source'), h('th', {}, unit), h('th', {}, 'Updated'))), h('tbody', {}, rows.map((x) => h('tr', {}, h('td', {}, label(x.name), !x.ok && h('div', { class: 'bad' }, x.error)), h('td', { class: 'n' }, x.count.toLocaleString()), h('td', {}, x.ok ? ago(x.lastSuccess) : h('span', { class: 'pill bad' }, 'Problem'))))));
  const scores = s.sources.filter((x) => x.name.startsWith('Scores')).sort((a, b) => a.ok - b.ok || b.count - a.count), feeds = s.sources.filter((x) => !x.name.startsWith('Scores'));
  const reload = h('button', { type: 'button', onclick: () => { reload.disabled = true; reload.textContent = 'Reloading. This can take a few minutes'; attempt(async () => { await api('/api/refresh', 'POST'); groups = null; await loadGames(true); toast('Reloaded'); }).finally(() => { if (view === 'server') renderServer(); }); } }, 'Reload everything');
  const stat = (label, n, sub, extra) => h('section', { class: 'stat' }, h('div', { class: 'soft' }, label), h('div', { class: 'big' }, n.toLocaleString()), h('div', { class: 'soft' }, sub), extra);
  const share = s.games ? Math.round((s.gamesWithChannels / s.games) * 100) : 0, down = s.sources.filter((x) => !x.ok).length;
  root.replaceChildren(h('div', { class: 'stats' },
      stat('Games with a channel', s.gamesWithChannels, `of ${plural(s.games, 'game')}, ${share}%`, h('div', { class: 'meter', 'aria-hidden': 'true' }, h('i', { style: { width: `${share}%` } }))),
      stat('Channels', s.channels, `from ${plural(feeds.filter((x) => !x.name.startsWith('Guide')).length, 'source')}`),
      stat('Streams open', s.playing.length, s.playing.length ? s.playing.map((p) => p.channelName).filter(Boolean).join(', ') : 'Nothing is playing'),
      stat('Sources with a problem', down, down ? 'See the tables below' : 'Everything updated normally')),
    h('div', { class: 'bar' }, reload, h('button', { type: 'button', onclick: () => { if (now.channel) stop(); attempt(async () => { await api('/api/logout', 'POST'); start(); }); } }, 'Sign out')),
    h('div', { class: 'cols' }, h('section', {}, h('div', { class: 'head' }, h('h2', {}, 'Playlist and guide')), table(feeds, 'Items'),
      h('div', { class: 'head' }, h('h2', {}, 'Signed-in devices')), h('table', {}, h('tbody', {}, dev.devices.map((x) => h('tr', {}, h('td', {}, x.name, h('div', { class: 'soft' }, x.current ? 'This browser' : `Last used ${new Date(x.lastUsed).toLocaleDateString()}`)),
        h('td', {}, !x.current && h('button', { type: 'button', onclick: () => attempt(async () => { await api(`/api/devices/${x.id}`, 'DELETE'); toast('Signed out'); renderServer(); }) }, 'Sign out')))))),
      h('button', { type: 'button', class: 'more', onclick: () => openPassword(dev.passwordFixed) }, 'Change password'),
      h('div', { class: 'head' }, h('h2', {}, 'Player shortcuts')), h('p', { class: 'soft' }, 'Space pauses. M mutes. F goes full screen. L jumps to live. [ and ] change channel.'),
      h('div', { class: 'head' }, h('h2', {}, 'Version')), h('p', { class: 'soft' }, `Matchday ${s.version}`)),
    h('section', {}, h('div', { class: 'head' }, h('h2', {}, 'Schedules and scores')), table(scores, 'Games'))));
}

// ---- side panel ----
const sheet = $('#sheet');
sheet.addEventListener('click', (e) => { if (e.target === sheet) { const r = sheet.getBoundingClientRect(); if (e.clientX < r.left) sheet.close(); } });
function open(title, ...kids) { sheet.replaceChildren(h('div', { class: 'top' }, h('h2', {}, title), iconBtn('close', 'Close', () => sheet.close())), ...kids.flat().filter(Boolean)); sheet.setAttribute('aria-label', title); if (!sheet.open) sheet.showModal(); }
function openGame(id) {
  const g = games.find((x) => x.id === id);
  if (!g) return toast('That game is no longer listed');
  const correct = (body, msg) => attempt(async () => { await api('/api/corrections', 'POST', body); toast(msg); await loadGames(true); openGame(id); });
  const follow = (fid, name) => { const on = favorites.has(fid); return h('button', { type: 'button', 'aria-pressed': String(on), onclick: () => attempt(async () => { await toggleFavorite(fid); openGame(id); }) }, on ? `Following ${name}` : `Follow ${name}`); };
  const results = h('ul'), q = h('input', { type: 'search', placeholder: 'Channel name', 'aria-label': 'Channel name' });
  const find = (e) => { e.preventDefault(); attempt(async () => { const r = await api(`/api/channels?${new URLSearchParams({ q: q.value, limit: 20 })}`);
    results.replaceChildren(...(r.channels.length ? r.channels.map((c) => h('li', { class: 'src' }, h('div', { class: 'nm' }, c.name), h('div', { class: 'acts' }, h('button', { type: 'button', onclick: () => correct({ kind: 'pin', gameId: id, channelId: c.id }, 'Added to this game') }, 'Use for this game'), h('button', { type: 'button', onclick: () => play(c, g, [c, ...g.channels.filter((o) => o.id !== c.id)]) }, 'Watch')))) : [h('li', { class: 'soft' }, 'No channels match that name.')])); }); };
  const [a, b] = clock(g), score = g.home?.score != null ? `, ${g.away.score}–${g.home.score}` : '';
  open(fullTitle(g), h('p', { class: 'soft' }, [b, g.home && g.subtitle, g.state === 'final' ? 'Final' : g.state === 'live' ? a : g.allDay ? a : `${new Date(g.start).toLocaleDateString([], { weekday: 'long' })} at ${a}`].filter(Boolean).join(', ') + score),
    g.broadcasts.length > 0 && h('p', { class: 'soft' }, `Airs on ${g.broadcasts.join(', ')}`),
    h('h3', {}, 'Channels'), g.channels.length ? h('ul', {}, g.channels.map((c, i) => h('li', { class: 'src' }, h('div', {}, h('div', { class: 'nm' }, c.name, ' ', pill(c)), h('div', { class: 'soft' }, [c.confidence !== 'pinned' && `${c.reasons.join('. ')}.`, c.airs && `On at ${time(c.airs.start)}.`].filter(Boolean).join(' '))),
      h('div', { class: 'acts' }, h('button', { type: 'button', class: i ? '' : 'primary', onclick: () => play(c, g, g.channels) }, 'Watch'), c.confidence !== 'pinned' && h('button', { type: 'button', onclick: () => correct({ kind: 'pin', gameId: id, channelId: c.id }, 'Moved to the top for this game') }, 'Right channel'), h('button', { type: 'button', onclick: () => correct({ kind: 'block', gameId: id, channelId: c.id }, 'Removed from this game') }, 'Wrong channel'))))) : h('p', { class: 'soft' }, 'No channel found for this one.'),
    h('h3', {}, 'Add a channel'), h('form', { class: 'find', onsubmit: find }, q, h('button', {}, 'Search')), results,
    g.bouts.length > 0 && [h('h3', {}, 'Fight card'), h('ul', { class: 'rows' }, [...g.bouts].reverse().map((x) => h('li', { class: 'src' }, x.join(' vs ')))) ],
    h('h3', {}, 'Follow'), h('div', { class: 'follow' }, g.home && [follow(g.away.id, g.away.name), follow(g.home.id, g.home.name)], follow(`league:${g.league}`, g.leagueName)));
}
async function openChannel(c, programme) {
  networks ??= (await attempt(() => api('/api/networks')))?.networks ?? [];
  const pick = select('Network', [['', 'Work it out from the name'], ['none', 'None of these'], ...networks.map((n) => [n, n])], '', (v) => attempt(async () => {
    if (v) await api('/api/corrections', 'POST', { kind: 'network', channelId: c.id, network: v === 'none' ? null : v });
    else { const old = (await api('/api/corrections')).corrections.find((x) => x.kind === 'network' && x.channelId === c.id); if (old) await api(`/api/corrections/${old.id}`, 'DELETE'); }
    toast('Saved'); await loadGames(true); }));
  const old = (await attempt(() => api('/api/corrections')))?.corrections.find((x) => x.kind === 'network' && x.channelId === c.id);
  if (old) pick.value = old.network ?? 'none';
  open(c.name, h('p', { class: 'soft' }, [c.group, c.quality].filter(Boolean).join(', ')),
    programme && [h('h3', {}, programme.title), h('p', { class: 'soft' }, [programme.subtitle, `${new Date(programme.start).toLocaleDateString([], { weekday: 'long' })}, ${time(programme.start)} to ${time(programme.stop)}`].filter(Boolean).join('. '))],
    h('div', { class: 'bar', style: { 'margin-top': '18px' } }, h('button', { type: 'button', class: 'primary', onclick: () => play(c) }, 'Watch channel')),
    h('h3', {}, 'Which network is this?'), h('p', { class: 'soft', style: { 'margin-bottom': '10px' } }, 'Set this if Matchday gets it wrong. Games on that network will then match this channel from now on.'), pick);
}

function openPassword(fixed) {
  if (fixed) return open('Change password', h('p', { class: 'soft' }, "The password is set in the server's settings. Change PASSWORD in your Docker stack and redeploy."));
  const box = (label, auto) => { const i = h('input', { type: 'password', required: true, autocomplete: auto }); return [i, h('label', { class: 'field' }, label, i)]; };
  const [old, oldRow] = box('Current password', 'current-password'), [next, nextRow] = box('New password, at least 8 characters', 'new-password'), err = h('p', { class: 'bad', role: 'alert' });
  next.minLength = 8;
  open('Change password', h('form', { class: 'stack', onsubmit: async (e) => { e.preventDefault(); err.textContent = '';
    try { await api('/api/password', 'PUT', { current: old.value, password: next.value }); sheet.close(); toast('Password changed'); render(); } catch (x) { err.textContent = x.message; } } },
    oldRow, nextRow, h('p', { class: 'soft' }, 'Your other devices will need to sign in again.'), err, h('button', { class: 'primary' }, 'Change password')));
}

// ---- sidebar ----
async function renderSide() {
  const live = games.filter((g) => g.state === 'live' && g.channels.length).length;
  $('#liveCount').textContent = live ? `${live} live` : '';
  const recent = memory.get('recent', []).slice(0, 6);
  $('#recent').replaceChildren(...(recent.length ? [h('div', { class: 'label' }, 'Recent channels'), ...recent.map((c) => h('button', { type: 'button', class: now.channel?.id === c.id ? 'on' : '', title: c.name, onclick: () => play(c) }, logo(c.logo, c.name, 'ch'), h('span', {}, c.name)))] : []));
}
async function renderHealth() {
  const s = await api('/api/status'), bad = s.sources.filter((x) => !x.ok).length;
  $('#problem').textContent = bad || ''; $('#problem').title = bad ? `${plural(bad, 'source')} with a problem` : '';
}

// ---- start ----
const VIEWS = { games: renderGames, guide: renderGuide, channels: renderChannels, fixes: renderFixes, server: renderServer };
function render() { return attempt(async () => VIEWS[view]()); }
function route() {
  const v = location.hash.slice(1), next = VIEWS[v] ? v : 'games';
  drawn++; view = next; expanded.clear();
  const change = () => {
  document.body.dataset.view = view; if (view === 'games') { slotSeen = true; } place();
  for (const a of document.querySelectorAll('nav a')) a.hash === `#${view}` ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  slide($('nav'), 'nav');
  root.replaceChildren(h('p', { class: 'soft' }, 'Loading…')); scrollTo(0, 0); render();
  };
  if (now.channel) morph(change); else change();
}
/** Shows the dashboard if this browser is signed in, otherwise the sign-in or first-time form. */
let firstTime = false;
async function start() {
  let s;
  try { s = await api('/api/session'); } catch (e) { return showLogin(null, e.message); }
  if (!s.signedIn) return showLogin(s.setup);
  try { await boot(); } catch (e) { if (e.status !== 401) showLogin(null, e.message); }
}
function showLogin(setup, msg = '') {
  firstTime = setup === 'ready';
  const away = setup === 'home-only', pw = $('#password');
  $('#shell').hidden = true; $('#login').hidden = false; $('#loginError').textContent = msg; if (sheet.open) sheet.close();
  $('#loginIntro').textContent = firstTime ? 'Create a password for this dashboard. Your phone and TV apps will use it too. At least 8 characters.'
    : away ? "No password has been created yet. Open Matchday on your home network, using the server's local address, to create one." : '';
  pw.autocomplete = firstTime ? 'new-password' : 'current-password'; pw.minLength = firstTime ? 8 : 0; pw.value = '';
  $('#loginGo').textContent = firstTime ? 'Create password' : 'Sign in';
  for (const e of [pw, $('#loginGo'), document.querySelector('label[for=password]')]) e.hidden = away;
  if (!away) pw.focus();
}
async function boot() {
  const [f] = await Promise.all([api('/api/favorites'), loadGames(true)]);
  favorites = new Set(f.teamIds); $('#login').hidden = true; $('#shell').hidden = false; route(); renderSide(); renderHealth().catch(() => {});
}
$('#login').addEventListener('submit', async (e) => {
  e.preventDefault(); $('#loginError').textContent = ''; $('#loginGo').disabled = true;
  try { await api(firstTime ? '/api/setup' : '/api/login', 'POST', { password: $('#password').value }); $('#password').value = ''; await boot(); }
  catch (x) { $('#loginError').textContent = x.message; $('#password').select(); } finally { $('#loginGo').disabled = false; }
});
addEventListener('hashchange', route);
setInterval(() => { if (!document.hidden && !$('#shell').hidden) loadGames().catch(() => {}); }, 30_000);
setInterval(() => { if (!document.hidden && !$('#shell').hidden) renderHealth().catch(() => {}); }, 300_000);
addEventListener('resize', debounce(() => { slide($('nav'), 'nav'); const t = root.querySelector('.leagues'); if (t) slide(t, 'league'); if (view === 'guide') renderGuide(); }, 300));
document.addEventListener('visibilitychange', () => { if (!document.hidden && !$('#shell').hidden) loadGames().catch(() => {}); });
document.body.dataset.view = 'games';
for (const a of document.querySelectorAll('nav a')) a.prepend(icon(a.hash.slice(1)));
start();

// Edition (free / full), free rounds, license keys and the minimum-version check.
// One app for everyone: without a key it is the free version (FREE_ROUNDS rounds, then a cooldown, watermark);
// a license key checked once on the Monster Cam server unlocks the full game for good.
// Free rounds are counted online per TikTok username (the account the streamer goes live on), with a local
// count in this browser as the fallback when offline or not connected to TikTok. Offline never blocks the game.
(function (MC) {
  const VERSION = '0.3.2';
  const GAME = 'lightson'; // the first game's id on the server (its packs and old saves use it)
  const CURRENT = 'monstercam-game'; // the game picked in the lobby
  // Old-style full build (prepare.js with EDITION=paid). The normal build is free until a key is entered.
  const PAID = false;
  // Developer copy (game served by `npm start` / start-bridge.bat from the source folder): unlimited rounds.
  // The bridge switches this on; the desktop app never does.
  const DEV = false;
  const FREE_ROUNDS = 3;
  const FIRST_DAY_ROUNDS = 5; // the first 24 h with a game (from its first free round)
  const COOLDOWN_HOURS = 24;
  // Public file with { "latest", "minimum", "download", "server" }. Older than `minimum` = must update.
  const VERSION_URL = 'https://alexjiri.github.io/monster-cam-demo/version.json';
  // The Monster Cam server; version.json's "server" overrides it, so a new address needs no new build.
  const DEFAULT_SERVER = 'https://158.101.197.220';
  const KEY = 'monstercam-rounds';
  const LICENSE = 'monstercam-license'; // old: one key
  const LICENSES = 'monstercam-licenses';
  const SERVER_KEY = 'monstercam-server';

  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const server = () => store.get(SERVER_KEY) || DEFAULT_SERVER;
  const cleanUser = (u) => String(u || '').trim().replace(/^@/, '').toLowerCase();

  // POST to the server; resolves to the JSON answer, or null when it can't be reached (offline never blocks).
  async function call(path, body) {
    try {
      const ctl = new AbortController();
      const t = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(server() + path, {
        method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ game: GAME, ...body }), signal: ctl.signal,
      });
      clearTimeout(t);
      return r.ok ? await r.json() : null;
    } catch (e) { return null; }
  }

  const newer = (a, b) => { // a > b
    const x = String(a).split('.').map(Number), y = String(b).split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
    return false;
  };

  // Test site only (the public demo): add #reset-rounds to the link to get the free rounds back.
  if (location.hostname === 'alexjiri.github.io' && location.hash === '#reset-rounds') store.set(KEY, null);

  // ---------- License keys ----------
  // Every key bought is kept: { key, product }. A product is a game ('lightson'), a pack ('lightson-xmas'),
  // 'all' (the All Games bundle: every game, no packs) or 'founder' (everything, now and later). Same rule as the server.
  const isPackId = (id) => id.includes('-');
  const unlocks = (product, id) => product === id || product === 'founder' || (product === 'all' && !isPackId(id));
  const keys = () => {
    const list = store.get(LICENSES);
    if (Array.isArray(list)) return list;
    const old = store.get(LICENSE); // before packs: one key, for this game
    const moved = old && old.key ? [{ key: old.key, product: GAME, at: old.at }] : [];
    store.set(LICENSES, moved);
    return moved;
  };
  const license = {
    keys,
    // The first saved key (the game's own when there is one).
    get() { const l = keys(); return (l.find((k) => k.product === current()) || l[0] || {}).key || null; },
    // Check a typed key (any product) and save it when valid. Resolves to { valid, product?, blocked?, offline? }.
    async activate(key, username) {
      const r = await call('/v1/key/check', { game: 'any', key, username: cleanUser(username) });
      if (!r) return { valid: false, offline: true };
      if (r.valid) {
        const k = String(key).trim().toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^MC(\w{4})(\w{4})(\w{4})$/, 'MC-$1-$2-$3');
        store.set(LICENSES, keys().filter((x) => x.key !== k).concat({ key: k, product: r.product || current(), at: Date.now() }));
      }
      return r;
    },
    // Quiet re-check (app start, TikTok connect): logs the username with each key, and drops a key the server
    // has blocked. Offline keeps the keys.
    async recheck(username) {
      for (const k of keys()) {
        const r = await call('/v1/key/check', { game: 'any', key: k.key, username: cleanUser(username) });
        if (r && r.valid === false) store.set(LICENSES, keys().filter((x) => x.key !== k.key));
      }
    },
  };
  // Owns a game, pack or bundle (a bundle key counts for what it unlocks).
  const owns = (id) => PAID || DEV || keys().some((k) => unlocks(k.product, id));
  // The full version of the game being played: no round limit, no watermark.
  const isPaid = () => PAID || keys().some((k) => unlocks(k.product, current()));

  // ---------- Free rounds ----------
  // A counter of free rounds for a game or pack (`id`, the server's name for it too): `max` per COOLDOWN_HOURS
  // (`firstDay` in the first 24 h, games only), counted on the server per TikTok username, with a local list (start
  // times, saved under `storeKey`) as the fallback and offline count. Unlimited once `id` is owned.
  function counter(game, max, storeKey, firstDay = max) {
    // The numbers set in the backoffice come with the lobby catalog; the built-in ones until it has loaded.
    const limits = () => {
      const c = catalog.items().find((i) => i.product === game || (!i.product && i.id === game));
      const n = (v, d) => (Number.isInteger(v) && v >= 0 ? v : d);
      // cooldownH 0: the free rounds never come back. own/until: a new game's own free rounds (its launch bonus).
      return c ? { rounds: n(c.rounds, max), firstDay: n(c.firstDay, firstDay), cooldownH: n(c.cooldownH, COOLDOWN_HOURS), own: !!c.own, until: Number(c.until) || 0 }
        : { rounds: max, firstDay, cooldownH: COOLDOWN_HOURS, own: false, until: 0 };
    };
    const hold = () => (limits().cooldownH ? limits().cooldownH * 3600e3 : Infinity);
    const local = {
      list() {
        const since = Date.now() - hold();
        return (store.get(storeKey) || []).filter((t) => t > since);
      },
      max() { const f = store.get(storeKey + '-first'), l = limits(); return !f || Date.now() - f < hold() ? l.firstDay : l.rounds; },
      left() { return Math.max(0, this.max() - this.list().length); },
      nextAt() { const l = this.list().sort((a, b) => a - b), m = this.max(); return l.length < m || !m || hold() === Infinity ? 0 : l[l.length - m] + hold(); },
      use() {
        const l = this.list(); l.push(Date.now()); store.set(storeKey, l);
        if (!store.get(storeKey + '-first')) store.set(storeKey + '-first', Date.now());
      },
    };
    let online = null; // last answer from the server for the connected username: { user, left, nextAt, max, own, until }
    return {
      id: game,
      limits,
      // A new game's launch bonus: its own free rounds, not taken from the other games. { until } (0 = no end) or null.
      bonus() {
        const o = online && typeof online.own === 'boolean' ? online : limits();
        return o.own && (!o.until || o.until > Date.now()) ? { until: o.until || 0 } : null;
      },
      get max() { return online && online.max ? online.max : local.max(); },
      left() { return owns(game) ? Infinity : online ? online.left : local.left(); },
      // When the next free round becomes available (ms timestamp), or 0 if one is available now.
      nextAt() { return this.left() > 0 ? 0 : online ? online.nextAt : local.nextAt(); },
      // Refresh the online count for the TikTok username the game is connected to (null = not connected).
      async refresh(username) {
        const user = cleanUser(username);
        if (!user) { online = null; return; }
        const r = await call('/v1/rounds/status', { game, username: user });
        online = r ? { user, left: r.left, nextAt: r.nextAt, max: r.max, own: r.own, until: r.until } : null;
      },
      // Use up a free round. Resolves to { allowed, left, nextAt }. Online for a connected username;
      // otherwise (or offline) the local count decides.
      async use(username) {
        if (owns(game)) return { allowed: true, left: Infinity, nextAt: 0 };
        const user = cleanUser(username);
        const r = user ? await call('/v1/rounds/use', { game, username: user }) : null;
        if (r) {
          online = { user, left: r.left, nextAt: r.nextAt, max: r.max, own: r.own, until: r.until };
          if (r.allowed) local.use(); // keep the local count in step for offline use
          return { allowed: r.allowed, left: r.left, nextAt: r.nextAt };
        }
        online = null;
        if (local.left() <= 0) return { allowed: false, left: 0, nextAt: local.nextAt() };
        local.use();
        return { allowed: true, left: local.left(), nextAt: local.nextAt() };
      },
    };
  }
  // ---------- The games ----------
  // One game = one story: its own monster, its own painted room, its own sounds. Each is bought on its own (or with a
  // bundle) and has its own free rounds. `monster` / `scene`: what the game runs (lightson.js).
  const STORIES = {
    ward13: {
      id: 'ward13', title: 'Ward 13', icon: '🏥', monster: 'patient', scene: 'ward13', cover: 'src/scenes/ward13/bg.jpg',
      blurb: 'A night shift in a ward nobody leaves. The patients sit up when you stop looking, orderlies wheel in new ones, rats come for the rest.',
      about: [
        'The patients sit up in their beds and stare. Hold still while they watch you.',
        'Orderlies wheel new patients in on a stretcher, and the one on it can grab you on the way past.',
        'Rats run behind you before something comes. When both beds are full they eat a patient.',
        "Viewers' gifts curse you, send a patient after you with their name on it, or lock the ward to save you.",
      ],
    },
    lightson: {
      id: 'lightson', title: 'Lights On', icon: '🔦', monster: 'hunter', scene: 'none', cover: 'src/covers/lightson.jpg',
      blurb: 'A hunter walks through your own room with a lantern. Freeze when the light finds you.',
      about: [
        'The hunter crosses your room with a lantern. While its light is on you, hold still.',
        'It turns round, peeks in from the edge, sometimes stops and stares straight at you.',
        "Viewers' gifts curse you, send the hunter after you or chain it up to save you.",
      ],
    },
  };
  // Games on the way: shown in the lobby, not playable yet.
  const SOON = [
    { id: 'basement', title: 'The Basement', icon: '🕳️', blurb: 'Something thin comes down the stairs. Spiders first.' },
    { id: 'fullmoon', title: 'Full Moon', icon: '🌕', blurb: 'Bats, then eyes lighting up in the fog. Then the werewolf.' },
    { id: 'silentnight', title: 'Silent Night', icon: '🎄', blurb: 'Crows on the roof and a very fat Santa who is not jolly.' },
  ];
  const ORDER = ['ward13', 'lightson'];
  // Free rounds per game (Lights On keeps its old local count).
  const counters = {
    lightson: counter(GAME, FREE_ROUNDS, KEY, FIRST_DAY_ROUNDS),
    ward13: counter('ward13', FREE_ROUNDS, KEY + '-ward13', FIRST_DAY_ROUNDS),
  };
  const roundsOf = (id) => counters[id] || counters[GAME];
  function current() { const id = store.get(CURRENT); return STORIES[id] ? id : ORDER[0]; }
  // Pick the game to play (the lobby). Returns its story.
  function setGame(id) { if (STORIES[id]) store.set(CURRENT, id); return STORIES[current()]; }

  // ---------- What's in the game ----------
  // Each game has its own monsters and scenes (they don't carry over to other games). Packs add more, sold apart.
  const CONTENT = {
    hunter: { icon: '🔦', name: 'Hunter', about: 'walks through the room with a lantern' },
    void: { icon: '🕳️', name: 'Void', about: 'crawls out of black holes' },
    krampus: { icon: '👹', name: 'Krampus', about: 'hooves, bells and chains' },
    santa: { icon: '🎅', name: 'Santa', about: 'fat and slow, hits you with his gift sack' },
    rudolf: { icon: '🦌', name: 'Rudolf', about: 'fast, his red nose is the light, charges with his antlers' },
    zombie: { icon: '🧟', name: 'Zombie', about: 'crawls with a head lamp, turns you into one of them' },
    // Ward 13 (preview of the photo scenes): the patient goes with its ward, picking one picks the other.
    patient: { icon: '🛏️', name: 'The Patient', about: 'sits up in its bed, is wheeled in on a stretcher, grabs you from behind', scene: 'ward13' },
    none: { icon: '🎥', name: 'Just my room', short: 'Room' },
    basement: { icon: '🧱', name: 'Basement' },
    forest: { icon: '🌲', name: 'Forest' },
    hospital: { icon: '🏥', name: 'Hospital' },
    winter: { icon: '❄️', name: 'Winter night' },
    ward13: { icon: '🩸', name: 'Ward 13', monster: 'patient' },
  };
  const GAMES = {
    lightson: { monsters: ['hunter', 'void', 'zombie', 'patient'], scenes: ['none', 'basement', 'forest', 'hospital', 'ward13'], packs: ['xmas'], duel: true },
  };

  // Cover pictures for the store (a catalog card's own `cover` link, set on the server, comes first).
  const COVERS = { lightson: 'src/covers/lightson.jpg', xmas: 'src/covers/xmas.jpg' };

  // ---------- Packs ----------
  // Extra monsters and scenes for one game, sold apart (`product`: what their keys unlock). Until bought, a pack
  // can be tried for a round a day (counted apart from the game's free rounds, and on top of them).
  const PACKS = {
    xmas: {
      id: 'xmas', // its card in the lobby catalog
      product: `${GAME}-xmas`,
      game: GAME,
      name: 'Christmas Pack',
      monsters: ['krampus', 'santa', 'rudolf'], scenes: ['winter'],
      rounds: counter(`${GAME}-xmas`, 1, 'monstercam-xmas-rounds'), // 1 free round a day
    },
  };
  // A catalog card's product id (what a key for it is saved as).
  const productOf = (cardId) => (PACKS[cardId] ? PACKS[cardId].product : cardId);
  // A product's name for messages ("✅ Unlocked: Christmas Pack").
  function productName(product) {
    const pack = Object.values(PACKS).find((p) => p.product === product);
    const card = catalog.items().find((c) => c.id === (pack ? pack.id : product));
    return card ? card.title : pack ? pack.name : product;
  }
  // The pack a game setup uses (monster or scene from a pack), or null.
  const packFor = (s) => Object.values(PACKS).find((p) => p.monsters.includes(s.monster) || p.scenes.includes(s.scene)) || null;

  // ---------- Lobby catalog ----------
  // The cards the lobby shows (games, packs, coming soon) with their Buy links, from the server (mc-catalog).
  // The last copy is kept for offline; the built-in list is the very first fallback (no Buy links in it).
  const CATALOG_KEY = 'monstercam-catalog';
  const DEFAULT_CATALOG = [
    { id: 'founder', kind: 'bundle', title: 'Founder Pass', icon: '👑', blurb: 'Every game and every pack, today and every one that comes out later. Only for a limited time.' },
    { id: 'lightson', kind: 'game', title: 'Lights On', icon: '🔦', blurb: 'A monster hunts the room with a lantern. Viewers send gifts to curse you, send it after you or chain it up. Freeze when the light finds you.' },
    { id: 'xmas', kind: 'pack', product: 'lightson-xmas', title: 'Christmas Pack', icon: '🎄', blurb: 'Krampus, an evil Santa who hits you with his gift sack and Rudolf with a glowing red nose. Winter night with snow, string lights and monster reindeer by a rusty sleigh.' },
    { id: 'all', kind: 'bundle', title: 'All Games Bundle', icon: '🎮', blurb: 'Every Monster Cam game out today, for less than buying them one by one.' },
    { id: 'freeze', kind: 'soon', title: 'Freeze', icon: '🧊', blurb: 'Reach the finish without moving while the monster watches.' },
    { id: 'swarm', kind: 'soon', title: 'Swarm', icon: '🦇', blurb: 'Every viewer becomes a little monster.' },
    { id: 'duel', kind: 'soon', title: 'Monster Duel', icon: '⚔️', blurb: 'TikTok LIVE battles: gifts send the monster to your opponent.' },
  ];
  const catalog = {
    items() { const c = store.get(CATALOG_KEY); return Array.isArray(c) && c.length ? c : DEFAULT_CATALOG; },
    // Ask the server for the newest cards. Resolves to true when they changed.
    async refresh() {
      try {
        const r = await fetch(server() + '/v1/catalog', { signal: AbortSignal.timeout(6000), cache: 'no-store' });
        const items = r.ok ? (await r.json()).items : null;
        if (!Array.isArray(items) || !items.length) return false;
        const changed = JSON.stringify(items) !== JSON.stringify(store.get(CATALOG_KEY));
        store.set(CATALOG_KEY, items);
        return changed;
      } catch (e) { return false; }
    },
    // Where to buy the full version ('' until the store page exists). Only https links are used.
    buyLink(id = current()) { const c = this.items().find((i) => i.id === id); return c && /^https:\/\//.test(c.buy || '') ? c.buy : ''; },
  };

  // Resolves to { required, available, download } or null when offline (offline never blocks the game).
  async function checkVersion() {
    try {
      const v = await fetch(VERSION_URL + '?t=' + Date.now(), { cache: 'no-store' }).then((r) => r.json());
      if (v.server && /^https:\/\//.test(v.server)) store.set(SERVER_KEY, v.server.replace(/\/+$/, ''));
      return { required: newer(v.minimum, VERSION), available: newer(v.latest, VERSION), latest: v.latest, download: v.download };
    } catch (e) { return null; }
  }

  // Free version watermark, drawn on the game canvas so it shows on stream.
  function watermark(ctx) {
    if (isPaid()) return;
    const { width: w, height: h } = ctx.canvas;
    ctx.save();
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Bottom centre: the corners hold the feed and the curses.
    const text = MC.i18n ? MC.i18n.t('Monster Cam · free version') : 'Monster Cam · free version';
    const tw = ctx.measureText(text).width;
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.fillRect(w / 2 - tw / 2 - 10, h - 44, tw + 20, 32);
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(text, w / 2, h - 28);
    ctx.restore();
  }

  MC.edition = {
    VERSION, DEV, FREE_ROUNDS, FIRST_DAY_ROUNDS, COOLDOWN_HOURS, get PAID() { return isPaid(); }, isPaid, owns, license, server,
    // The game being played and its free rounds.
    get GAME() { return current(); }, get rounds() { return roundsOf(current()); }, get story() { return STORIES[current()]; },
    STORIES, SOON, ORDER, roundsOf, setGame,
    CONTENT, GAMES, PACKS, COVERS, packFor, productOf, productName, catalog, checkVersion, watermark,
  };
})(window.MC = window.MC || {});

// Streamer settings: detection thresholds, curse timers and which gift triggers what.
// Saved in this browser (localStorage).
(function (MC) {
  const KEY = 'monstercam-settings';

  const DEFAULTS = {
    smileThreshold: 0.45, // 0..1 above the calibrated neutral face
    blinkThreshold: 0.55,
    moveThreshold: 1.5, // head movement speed
    soundThreshold: 0.3, // 0..1 above the room's background noise
    lives: 3,
    reviveSeconds: 3, // after losing a life nothing can catch the streamer for this long
    maxCurses: 3, // active at once, the rest wait in a queue
    graceMs: 1200, // warning time before a new curse starts counting
    roundSeconds: 300, // survive this long to win the round (a duel lasts about 5 minutes)
    volume: 0.8,
    // Each sound group's volume, 0..1 (sfx.js). The monster's growls and steps start a bit lower: most streamers play on
    // speakers, not headphones, and quieter game sounds leak less into the microphone.
    sound: { monster: 0.65, steps: 0.8, tension: 1, effects: 1 },
    soundDefaults: 2,
    // Lights On: what counts as "moving" while the flashlight is on you.
    monster: 'hunter', // hunter (walks with a lantern) | void (comes out of black holes) | zombie (crawls) | Christmas Pack: krampus, santa, rudolf
    scene: 'none', // atmosphere over the camera: none | basement | forest | hospital | winter (Christmas Pack)
    lightRules: { move: true, smile: true, blink: false, sound: true },
    showGiftGuide: true, // on stream: which gift curses, hunts, eats or helps
    tiktokList: false, // the streamer uses TikTok's own gift list instead (ours is hidden from the stream)
    patrolGap: [4, 9], // seconds of darkness between flashlight sweeps (random in this range)
    sweepSeconds: 5, // how long one sweep across the room takes
    warnSeconds: 1.5, // footsteps before the light arrives
    darkness: 0.85, // 0 = no darkness, 1 = pitch black between sweeps
    camBoost: 1, // camera brightness, 1 = as is, up to 1.5
    stareSeconds: 3, // big gift: the monster looks straight into the camera
    shieldSeconds: 6, // helper gift: the monster is chained and can't catch the streamer
    likesForShield: 200, // old saves only: now a gift rule on TAPS (see gifts)
    // Dares are optional and written by the streamer (Settings offers DARE_IDEAS). Keep them harmless: TikTok ends
    // lives with dangerous challenges.
    loseDares: [],
    winDares: [],
    daresVersion: 2,
    curses: {
      blink: { label: "Don't blink", icon: '👁️', seconds: 5, maxSeconds: 10 },
      smile: { label: "Don't smile", icon: '😐', seconds: 10, maxSeconds: 20 },
      move: { label: 'Freeze', icon: '🧊', seconds: 5, maxSeconds: 10 }, // all of it: no moving, sound, smile or blink
      sound: { label: 'Silence', icon: '🤫', seconds: 5, maxSeconds: 15 },
    },
    // Which gift does what: `every` gifts of `gift` → `curse` (the effect, see EFFECTS below), a curse lasting
    // `seconds` (none: the curse's own time). Gifts with the same `row` were set together in Settings (one row, several gifts).
    // Kept short on purpose: viewers have to remember it. Gift names must match TikTok's exactly.
    gifts: [
      // Against the streamer: cheap curses, then the monster, and the dearest gift ends it.
      // (Names exactly as on TikTok's gift list; Rose and Heart Me share a row: either one does it.)
      { gift: 'Rose', every: 1, curse: 'blink', row: 1 },
      { gift: 'Heart Me', every: 1, curse: 'blink', row: 1 },
      { gift: 'TikTok', every: 1, curse: 'smile', row: 2 },
      { gift: 'Finger Heart', every: 1, curse: 'move', row: 3 },
      { gift: 'Doughnut', every: 1, curse: 'sound', row: 4 },
      { gift: 'Hand Heart', every: 1, curse: 'sweep', row: 5 },
      { gift: 'Money Gun', every: 1, curse: 'stare', row: 11 },
      { gift: 'Galaxy', every: 1, curse: 'rampage', row: 6 },
      { gift: 'TikTok Universe', every: 1, curse: 'eat', row: 7 },
      // Help: taps chain the monster, a mid gift clears the curses, a dearer one gives a life back.
      { gift: '__taps__', every: 1000, curse: 'shield', row: 8 }, // likes (taps): every 1000 chain the monster (one viewer taps 200 fast)
      { gift: 'Sunglasses', every: 1, curse: 'cleanse', row: 9 },
      { gift: 'Corgi', every: 1, curse: 'life', row: 10 },
    ],
    giftsVersion: 6, // a new number resets everyone's gift list to this one, once
    stareRow: true, // the Money Gun → stare row was offered once (see load)
    tapsRule: true, // taps are a rule in `gifts` (older saves get converted once)
  };

  const clone = (o) => JSON.parse(JSON.stringify(o));

  function load() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (saved) {
        const s = { ...clone(DEFAULTS), ...saved, curses: { ...clone(DEFAULTS.curses), ...saved.curses }, lightRules: { ...DEFAULTS.lightRules, ...saved.lightRules }, sound: { ...DEFAULTS.sound, ...saved.sound } };
        // Saves from older gift lists: the new short list, 5-minute rounds and the likes target.
        if (saved.giftsVersion !== DEFAULTS.giftsVersion) {
          s.gifts = clone(DEFAULTS.gifts);
          s.giftsVersion = DEFAULTS.giftsVersion;
          s.roundSeconds = DEFAULTS.roundSeconds;
          s.likesForShield = DEFAULTS.likesForShield;
        }
        // Money Gun → stare came after list 6: a list still exactly the old default gets the new row (custom lists
        // stay as they are). Compares gift, count, effect, row and own seconds.
        const sig = (l) => l.map((g) => [g.gift, g.every, g.curse, g.row, g.seconds || 0].join('|')).sort().join('\n');
        const OLD6 = DEFAULTS.gifts.filter((g) => g.gift !== 'Money Gun');
        if (!saved.stareRow) { if (sig(s.gifts) === sig(OLD6)) s.gifts = clone(DEFAULTS.gifts); s.stareRow = true; } // once
        // Taps used to be a separate setting; now they're a rule like the gifts (once).
        if (!saved.tapsRule) {
          if (s.likesForShield > 0 && !s.gifts.some((g) => g.gift === TAPS)) s.gifts.push({ gift: TAPS, every: s.likesForShield, curse: 'shield' });
          s.tapsRule = true;
        }
        // Saves from before the quieter monster: lower the groups still at the old default (1), once.
        if (saved.soundDefaults !== DEFAULTS.soundDefaults) {
          for (const k of ['monster', 'steps']) if (s.sound[k] === 1) s.sound[k] = DEFAULTS.sound[k];
          s.soundDefaults = DEFAULTS.soundDefaults;
        }
        // Dares used to come filled in; now the streamer adds their own if they want any (once).
        if (saved.daresVersion !== DEFAULTS.daresVersion) { s.loseDares = []; s.winDares = []; s.daresVersion = DEFAULTS.daresVersion; }
        delete s.tiers;
        delete s.anyGiftAdded;
        return s;
      }
    } catch (e) {}
    return clone(DEFAULTS);
  }

  function save(s) {
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
  }

  // The rule for a gift, by its TikTok name.
  const ruleFor = (s, gift) => s.gifts.find((g) => g.gift.toLowerCase() === String(gift).toLowerCase()) || null;

  // TikTok gifts the settings offer in a list (others can be typed in). Coins = price, only to sort; icons are ours (emoji that Windows 10 can show).
  // Names and prices from TikTok's own gift list (2026-12); the server adds all the others, with their pictures.
  const CATALOG = [
    { name: 'Rose', coins: 1, icon: '🌹' },
    { name: 'TikTok', coins: 1, icon: '🎵' },
    { name: 'Heart Me', coins: 1, icon: '💗' },
    { name: 'Blow a kiss', coins: 1, icon: '😘' },
    { name: 'Finger Heart', coins: 5, icon: '💞' },
    { name: 'Perfume', coins: 20, icon: '🧴' },
    { name: 'Doughnut', coins: 30, icon: '🍩' },
    { name: 'Hand Heart', coins: 100, icon: '🤲' },
    { name: 'Confetti', coins: 100, icon: '🎊' },
    { name: 'Sunglasses', coins: 199, icon: '🕶️' },
    { name: 'Corgi', coins: 299, icon: '🐕' },
    { name: 'Pink Cowboy', coins: 450, icon: '🤠' },
    { name: 'Coral', coins: 499, icon: '🐚' },
    { name: 'Money Gun', coins: 500, icon: '🔫' },
    { name: 'Galaxy', coins: 1000, icon: '🌌' },
    { name: 'Interstellar', coins: 10000, icon: '🚀' },
    { name: 'Lion', coins: 29999, icon: '🦁' },
    { name: 'TikTok Universe', coins: 44999, icon: '🪐' },
  ];
  // ---------- Gift list from the Monster Cam server ----------
  // The server learns new gifts from lives (name, price, picture) and keeps a copy of each picture. Its last list
  // is kept in this browser and added to CATALOG, so new gifts and pictures arrive without a new version of the game.
  // Offline: the built-in list above, with its emoji.
  const SERVER_KEY = 'monstercam-server'; // set by edition.js from version.json
  const GIFTS_KEY = 'monstercam-gifts';
  const DEFAULT_SERVER = 'https://158.101.197.220';
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  };
  const server = () => store.get(SERVER_KEY) || DEFAULT_SERVER;
  const sameName = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();
  function mergeCatalog(saved) {
    if (!saved || !Array.isArray(saved.gifts)) return;
    for (const g of saved.gifts) {
      if (!g || typeof g.name !== 'string' || !g.name) continue;
      const img = typeof g.img === 'string' && g.img.startsWith('/') ? saved.base + g.img : '';
      const old = CATALOG.find((c) => sameName(c.name, g.name));
      if (old) { if (g.coins > 0) old.coins = g.coins; if (img) old.img = img; } else CATALOG.push({ name: g.name, coins: g.coins || 0, icon: '🎁', img });
    }
    CATALOG.sort((a, b) => a.coins - b.coins);
  }
  mergeCatalog(store.get(GIFTS_KEY));
  // Ask the server for its list (game start). Resolves to true when it was reached.
  async function refreshCatalog() {
    try {
      const base = server();
      const r = await fetch(base + '/v1/gifts', { signal: AbortSignal.timeout(6000), cache: 'no-store' });
      if (!r.ok) return false;
      const saved = { base, gifts: (await r.json()).gifts };
      store.set(GIFTS_KEY, saved);
      mergeCatalog(saved);
      return true;
    } catch (e) { return false; }
  }

  // Gifts seen on the streamer's live go to the server (each name once per session, sent in small batches):
  // that's how it learns new gifts and their pictures.
  const reported = new Set();
  let outbox = [], outUser = null, outTimer = null;
  function reportGift(username, e) {
    const name = String(e && e.gift || '');
    if (!username || !name || reported.has(name.toLowerCase())) return;
    reported.add(name.toLowerCase());
    if (outUser && outUser !== username) outbox = [];
    outUser = username;
    outbox.push({ name, coins: Number(e.diamonds) || 0, image: String(e.image || '') });
    clearTimeout(outTimer);
    outTimer = setTimeout(() => {
      const gifts = outbox.splice(0, 30);
      fetch(server() + '/v1/gifts/seen', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ game: 'lightson', username: outUser, gifts }) }).catch(() => {});
    }, 5000);
  }

  // The picture of a gift, ready to draw on the canvas, or null while it loads (or when there is none).
  const pictures = new Map();
  function giftPicture(url) {
    if (!url) return null;
    let img = pictures.get(url);
    if (!img) {
      img = new Image();
      img.crossOrigin = 'anonymous'; // the stage canvas stays capturable
      img.src = url;
      pictures.set(url, img);
    }
    return img.complete && img.naturalWidth ? img : null;
  }

  // Likes (taps) work like a gift: `every` taps fill the bar and trigger the effect.
  const TAPS = '__taps__';
  // New followers work like a gift too: each viewer counts once per round (no unfollow / follow farming).
  const FOLLOW = '__follow__';
  const giftInfo = (name) => (name === TAPS ? { name, label: 'taps', coins: 0, icon: '❤️' }
    : name === FOLLOW ? { name, label: 'Follow', coins: 0, icon: '➕' }
    : CATALOG.find((g) => g.name.toLowerCase() === String(name).toLowerCase()) || { name, coins: 0, icon: '🎁' });

  // Effects grouped (helpers last).
  const GROUPS = [
    { id: 'curses', effects: ['curse', 'blink', 'smile', 'move', 'sound', 'all'] },
    { id: 'hunter', effects: ['sweep', 'stare'] },
    { id: 'big', effects: ['rampage', 'eat'] },
    { id: 'helpers', effects: ['shield', 'cleanse', 'life'] },
  ];

  // Every effect a gift can have, in the order the settings list them.
  const EFFECTS = {
    curse: '🎲 Random curse',
    blink: "👁️ Curse: don't blink",
    smile: "😐 Curse: don't smile",
    move: '🧊 Curse: freeze',
    sound: '🤫 Curse: silence',
    all: '☠️ All curses',
    sweep: '🏃 The monster comes for you',
    stare: '👀 Monster stares at you',
    rampage: '💥 Breaks the chains + hunts',
    eat: '🩸 Eaten on the spot',
    shield: '🛡️ Chain the monster (helps)',
    cleanse: '🧹 Remove all curses (helps)',
    life: '❤️ +1 life (helps)', // gives back a lost life (and takes off its bandage)
  };

  // Difficulty in one tap: lives, how often the monster comes, chains, how many curses at once and how long they
  // last (`curse` scales the default curse times). The sliders can still change each one afterwards ("Custom").
  const LEVELS = {
    easy: { lives: 5, reviveSeconds: 5, maxCurses: 2, shieldSeconds: 10, patrolGap: [6, 12], curse: 0.7 },
    normal: { lives: 3, reviveSeconds: 3, maxCurses: 3, shieldSeconds: 6, patrolGap: [4, 9], curse: 1 },
    hard: { lives: 2, reviveSeconds: 2, maxCurses: 4, shieldSeconds: 4, patrolGap: [2.5, 6], curse: 1.4 },
  };
  const curseTimes = (scale) => Object.fromEntries(Object.entries(DEFAULTS.curses).map(([k, c]) => [k, {
    seconds: Math.max(1, Math.round(c.seconds * scale)),
    maxSeconds: Math.min(k === 'blink' ? 20 : 60, Math.round(c.maxSeconds * scale)),
  }]));
  function applyLevel(s, name) {
    const L = LEVELS[name];
    if (!L) return;
    Object.assign(s, { lives: L.lives, reviveSeconds: L.reviveSeconds, maxCurses: L.maxCurses, shieldSeconds: L.shieldSeconds, patrolGap: [...L.patrolGap] });
    for (const [k, t] of Object.entries(curseTimes(L.curse * (s.curseScale || 1)))) Object.assign(s.curses[k], t);
    s.gifts.forEach((g) => { delete g.seconds; }); // the level's curse times, on every gift
  }
  // How big the streamer's live usually is (first-run setup): a small live gets few gifts, so each curse lasts
  // longer; a big one sends taps and 1-coin gifts in floods, so it needs more taps per chain, several roses per
  // curse and shorter curses. `curse` scales the style's curse times (kept in s.curseScale).
  const AUDIENCE = {
    tiny: { label: '0–5', taps: 300, cheap: 1, curse: 1.3, round: 180 },
    small: { label: '5–20', taps: 1000, cheap: 1, curse: 1, round: 300 },
    mid: { label: '20–100', taps: 3000, cheap: 1, curse: 1, round: 300 },
    big: { label: '100+', taps: 10000, cheap: 3, curse: 0.7, round: 300 },
  };
  // The style is the difficulty level: Chill = easy, Scary = normal, Brutal = hard.
  const STYLES = { easy: '😌 Chill', normal: '😈 Scary', hard: '💀 Brutal' };
  const cheapCurse = (g) => g.gift !== TAPS && g.gift !== FOLLOW && !['shield', 'cleanse', 'life'].includes(g.curse) && (giftInfo(g.gift).coins || 99) <= 1;
  // Followers → the live size we guess (the streamer can change it).
  const audienceFor = (followers) => (followers >= 100000 ? 'big' : followers >= 10000 ? 'mid' : followers >= 1000 ? 'small' : 'tiny');
  function applySetup(s, size, style) {
    const A = AUDIENCE[size] || AUDIENCE.small;
    s.audience = AUDIENCE[size] ? size : 'small';
    s.curseScale = A.curse;
    applyLevel(s, LEVELS[style] ? style : 'normal');
    s.roundSeconds = A.round;
    s.gifts.forEach((g) => { if (g.gift === TAPS) g.every = A.taps; else if (cheapCurse(g)) g.every = A.cheap; });
  }
  // Ideas offered under the dares (the streamer picks, edits or ignores them).
  const DARE_IDEAS = {
    loseDares: ['Talk like a pirate for 1 minute', 'Do 10 squats on camera', 'Read the next 3 comments in a whisper', 'Wear something silly on your head for the next round', 'Sing the chorus of a song chat picks'],
    winDares: ['Chat: everyone types 🐔 in the comments', 'Chat: send 100 likes in 30 seconds', 'Chat: the top gifter picks the next game'],
  };
  // Which level the settings match, or null (changed by hand).
  function levelOf(s) {
    return Object.keys(LEVELS).find((name) => {
      const L = LEVELS[name], t = curseTimes(L.curse * (s.curseScale || 1));
      return s.lives === L.lives && s.reviveSeconds === L.reviveSeconds && s.maxCurses === L.maxCurses && s.shieldSeconds === L.shieldSeconds
        && String(s.patrolGap) === String(L.patrolGap) && Object.entries(t).every(([k, v]) => s.curses[k].seconds === v.seconds && s.curses[k].maxSeconds === v.maxSeconds);
    }) || null;
  }

  MC.settings = { load, save, defaults: () => clone(DEFAULTS), ruleFor, EFFECTS, GROUPS, CATALOG, giftInfo, TAPS, FOLLOW, refreshCatalog, reportGift, giftPicture, LEVELS, applyLevel, levelOf, DARE_IDEAS, AUDIENCE, STYLES, audienceFor, applySetup };
})(window.MC = window.MC || {});

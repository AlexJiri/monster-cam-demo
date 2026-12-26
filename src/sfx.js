// Sound effects (Web Audio). Recorded sounds from src/sounds/common (every game) and src/sounds/<game> (that game's own,
// it wins over a common one with the same name), each folder listed in its sounds.json (free CC0 / Pixabay files)
// play when there is one for that sound; every other sound is made procedurally here, so nothing is ever silent.
// The browser only allows audio after a click, so call MC.sfx.unlock() from a button handler.
// Sounds come in groups, each with its own volume (the streamer's sound mixer in the game panel):
//   monster: growls, the scream when caught · steps: footsteps (and Krampus's bells) · tension: heartbeat · effects: flashlight clicks.
// Every sound varies a little each time it plays (pitch, loudness, left/right), so repeats don't sound copy-pasted.
(function (MC) {
  const GROUPS = ['monster', 'steps', 'tension', 'effects'];
  let ctx = null, master = null;
  const bus = {}; // group -> gain node
  const levels = { master: 0.8, monster: 1, steps: 1, tension: 1, effects: 1 };
  // The microphone ignores sound until this time (ms, performance.now()), so the game doesn't "hear" itself.
  const busy = (ms) => { api.busyUntil = Math.max(api.busyUntil || 0, performance.now() + ms); };
  const vary = (x, r = 0.1) => x * (1 + (Math.random() * 2 - 1) * r);

  function unlock() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = levels.master;
      master.connect(ctx.destination);
      for (const g of GROUPS) { bus[g] = ctx.createGain(); bus[g].gain.value = levels[g]; bus[g].connect(master); }
      loadSamples();
    }
    if (ctx.state === 'suspended') ctx.resume();
  }

  // ---------- Recorded sounds ----------
  // src/sounds/<folder>/sounds.json: { "click": ["click-1.mp3", "click-2.mp3"], ... }. Several files per sound = a random
  // one each time. Each play also varies a little (speed, loudness, left/right). Folders: 'common' and one per game.
  const banks = {}; // folder -> { name -> [AudioBuffer] } (a promise while it loads)
  const gameId = () => (MC.edition && MC.edition.GAME) || '';
  function loadBank(folder) {
    if (banks[folder] || !ctx) return;
    const bank = {};
    banks[folder] = bank;
    (async () => {
      let list = {};
      try { list = await fetch(`src/sounds/${folder}/sounds.json`, { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})); } catch (e) { return; }
      for (const [name, files] of Object.entries(list)) {
        for (const file of [].concat(files)) {
          try {
            const buf = await fetch(`src/sounds/${folder}/${encodeURIComponent(file)}`).then((r) => r.arrayBuffer());
            (bank[name] = bank[name] || []).push(trimStart(await ctx.decodeAudioData(buf)));
          } catch (e) { /* a missing or broken file: that sound stays procedural */ }
        }
      }
    })();
  }
  function loadSamples() { loadBank('common'); if (gameId()) loadBank(gameId()); }
  // The recordings of a sound for the game being played: its own, else the common ones (null = none).
  function recorded(name) {
    const game = gameId();
    if (game) loadBank(game); // a game picked after the sounds first loaded
    const own = banks[game] && banks[game][name], list = own && own.length ? own : banks.common && banks.common[name];
    return list && list.length ? list : null;
  }
  // Downloaded files often start with a bit of silence: cut it (keeping 10 ms), so the sound lands on time.
  function trimStart(buf) {
    let peak = 0, start = buf.length;
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i])); }
    for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); let i = 0; while (i < d.length && Math.abs(d[i]) < peak * 0.03) i++; start = Math.min(start, i); }
    start = Math.max(0, start - Math.round(buf.sampleRate * 0.01));
    if (start < buf.sampleRate * 0.02 || start >= buf.length - 1) return buf;
    const out = ctx.createBuffer(buf.numberOfChannels, buf.length - start, buf.sampleRate);
    for (let c = 0; c < buf.numberOfChannels; c++) out.copyToChannel(buf.getChannelData(c).subarray(start), c);
    return out;
  }
  // Play a recorded sound if there is one: returns how long it lasts (s), or false when there isn't one (the caller
  // makes it procedurally).
  function sample(name, group, volume = 1, { pan, rate = vary(1, 0.06), busyMs, maxSec } = {}) {
    const list = ctx && recorded(name);
    if (!list) return false;
    const buf = list[Math.floor(Math.random() * list.length)];
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buf; src.playbackRate.value = rate;
    g.gain.value = vary(volume, 0.1);
    src.connect(g).connect(out(group, pan));
    if (maxSec && buf.duration > maxSec) {
      // Only the start of a longer recording, faded out at the end.
      const t = ctx.currentTime;
      g.gain.setValueAtTime(g.gain.value, t + maxSec * 0.7); g.gain.linearRampToValueAtTime(0, t + maxSec);
      src.start(t, 0, maxSec);
    } else src.start();
    const len = Math.min(buf.duration, maxSec || Infinity) / rate;
    busy(busyMs != null ? busyMs : len * 1000 + 150);
    return len;
  }
  // Output for a group, panned a little left or right (`pan` -1..1, default: a small random amount).
  function out(group, pan = (Math.random() * 2 - 1) * 0.3) {
    if (!ctx.createStereoPanner) return bus[group];
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    p.connect(bus[group]);
    return p;
  }

  function noiseBuffer(seconds) {
    const len = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  // Sleigh bells jingling: a few bright metallic hits close together (Krampus wears them on his belt).
  function bells(volume = 0.5, pan) {
    if (!ctx) return;
    if (sample('bells', 'steps', volume * 1.2, { pan })) return;
    busy(400);
    const dest = out('steps', pan), hits = 2 + Math.floor(Math.random() * 3);
    for (let h = 0; h < hits; h++) {
      const t = ctx.currentTime + h * vary(0.06, 0.4);
      for (const hz of [vary(2600, 0.2), vary(3900, 0.15), vary(5200, 0.1)]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.05 * volume, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0001, t + vary(0.3, 0.3));
        o.connect(g).connect(dest);
        o.start(t); o.stop(t + 0.4);
      }
    }
  }

  // Which monster is walking: krampus (hooves and bells), santa (heavier steps, bells), rudolf (quick hooves), zombie (drags itself).
  let walker = 'hunter';
  // A hoof on the floor: a short hard knock.
  function hoof(volume, pan) {
    if (sample('hoof', 'steps', volume, { pan, busyMs: 300 })) return;
    const t = ctx.currentTime, dest = out('steps', pan);
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noiseBuffer(0.06);
    f.type = 'bandpass'; f.frequency.value = vary(900, 0.2); f.Q.value = 4;
    g.gain.setValueAtTime(1.4 * volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    n.connect(f).connect(g).connect(dest);
    n.start(t);
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.frequency.setValueAtTime(vary(160, 0.1), t); o.frequency.exponentialRampToValueAtTime(70, t + 0.08);
    og.gain.setValueAtTime(0.5 * volume, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(og).connect(dest);
    o.start(t); o.stop(t + 0.12);
  }

  // One heavy footstep: low thump plus a short scrape (Krampus: a hoof and bells). Steps alternate between a heavier and a lighter foot.
  let foot = 0;
  function footstep(volume = 1, pan) {
    if (!ctx) return;
    busy(300);
    foot ^= 1;
    volume = vary(volume * (foot ? 1 : 0.8), 0.12);
    if (walker === 'krampus') {
      hoof(volume, pan);
      if (foot || Math.random() < 0.3) bells(volume, pan);
      return;
    }
    if (walker === 'rudolf') { // light quick hooves, the bell on his collar now and then
      hoof(volume * 0.7, pan);
      if (Math.random() < 0.15) bells(volume * 0.6, pan);
      return;
    }
    if (walker === 'zombie') { drag(volume, pan); return; }
    // Santa: the same thump, heavier and lower; sleigh bells sometimes.
    const heavy = walker === 'santa';
    if (heavy && Math.random() < 0.25) bells(volume * 0.5, pan);
    if (sample('step', 'steps', volume, { pan, rate: vary(heavy ? 0.8 : 1, 0.06), busyMs: 300 })) return;
    const t = ctx.currentTime, dest = out('steps', pan), hz = vary(heavy ? 70 : 90, 0.12);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(hz * 0.45, t + 0.18);
    g.gain.setValueAtTime(0.9 * volume, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(g).connect(dest);
    o.start(t); o.stop(t + 0.3);

    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = ctx.createGain();
    n.buffer = noiseBuffer(0.12);
    f.type = 'lowpass'; f.frequency.value = vary(700, 0.25);
    ng.gain.setValueAtTime(0.25 * volume, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    n.connect(f).connect(ng).connect(dest);
    n.start(t);
  }

  // The zombie dragging itself along the floor: a long rough scrape.
  function drag(volume, pan) {
    if (sample('drag', 'steps', volume, { pan })) return;
    const t = ctx.currentTime, dest = out('steps', pan), len = vary(0.45, 0.2);
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noiseBuffer(len);
    f.type = 'bandpass'; f.frequency.setValueAtTime(vary(500, 0.2), t); f.frequency.linearRampToValueAtTime(vary(300, 0.2), t + len); f.Q.value = 1.2;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.9 * volume, t + len * 0.3);
    g.gain.linearRampToValueAtTime(0.0001, t + len);
    n.connect(f).connect(g).connect(dest);
    n.start(t);
  }

  // A voice: a buzzy tone through two vowel filters, its pitch following `curve` (Hz over time).
  function voice(seconds, volume, curve, formants, group = 'monster', wobble = 0) {
    const t = ctx.currentTime, dest = out(group);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sawtooth';
    curve.forEach(([at, hz], i) => (i ? o.frequency.linearRampToValueAtTime(hz, t + at * seconds) : o.frequency.setValueAtTime(hz, t)));
    if (wobble) { // a sick, unsteady voice
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.frequency.value = vary(5, 0.3); lg.gain.value = wobble;
      lfo.connect(lg).connect(o.frequency); lfo.start(t); lfo.stop(t + seconds);
    }
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(volume, t + 0.05);
    g.gain.setValueAtTime(volume, t + seconds * 0.7);
    g.gain.linearRampToValueAtTime(0.0001, t + seconds);
    for (const [hz, q, amp] of formants) {
      const f = ctx.createBiquadFilter(), fg = ctx.createGain();
      f.type = 'bandpass'; f.frequency.value = hz; f.Q.value = q; fg.gain.value = amp;
      o.connect(f).connect(fg).connect(g);
    }
    g.connect(dest);
    o.start(t); o.stop(t + seconds + 0.05);
  }

  // Santa's deep, slow "ho ho ho".
  function hoho(volume = 1) {
    if (!ctx) return;
    if (sample('hoho', 'monster', volume, { rate: vary(0.95, 0.05) })) return;
    busy(1500);
    const p = vary(1, 0.06);
    for (let i = 0; i < 3; i++) {
      setTimeout(() => voice(0.32, 0.35 * volume, [[0, 120 * p], [1, 85 * p]], [[500, 4, 1.4], [850, 5, 0.7]]), i * 360);
      setTimeout(() => { // the breathy "h" before each "ho"
        if (!ctx) return;
        const t = ctx.currentTime, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        n.buffer = noiseBuffer(0.08); f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 0.8;
        g.gain.setValueAtTime(0.25 * volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
        n.connect(f).connect(g).connect(out('monster')); n.start(t);
      }, i * 360 - 40 < 0 ? 0 : i * 360 - 40);
    }
  }

  // The zombie's long moan: low, wavering, falling.
  function groan(seconds = 1.3, volume = 1) {
    if (!ctx) return;
    if (sample('groan', 'monster', volume)) return;
    busy(seconds * 1000);
    const p = vary(1, 0.12);
    voice(seconds, 0.3 * volume, [[0, 95 * p], [0.4, 110 * p], [1, 70 * p]], [[420, 3, 1.3], [700, 4, 0.6]], 'monster', 6);
  }

  // An ambulance pulling up outside the hospital window (Hospital scene): a distant wail, louder, then fading,
  // the pitch dropping a little as it goes by. From the left, where the window is.
  function siren(seconds = 8, volume = 1) {
    if (!ctx) return;
    if (sample('siren', 'effects', volume * 0.6, { pan: -0.5, rate: 1 })) return;
    busy(seconds * 1000);
    const t = ctx.currentTime, o = ctx.createOscillator(), lfo = ctx.createOscillator(), depth = ctx.createGain();
    const f = ctx.createBiquadFilter(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(950, t); o.frequency.linearRampToValueAtTime(860, t + seconds);
    lfo.type = 'sine'; lfo.frequency.value = 0.5; depth.gain.value = 330; lfo.connect(depth).connect(o.frequency); // the wail
    f.type = 'lowpass'; f.frequency.value = 1700; // far away, through the glass
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 * volume, t + seconds * 0.45); g.gain.linearRampToValueAtTime(0.0001, t + seconds);
    o.connect(f).connect(g).connect(out('effects', -0.5));
    o.start(t); lfo.start(t); o.stop(t + seconds + 0.1); lfo.stop(t + seconds + 0.1);
  }

  // Rudolf snorting before he charges: two short blasts of air.
  function snort(volume = 1) {
    if (!ctx) return;
    if (sample('snort', 'monster', volume)) return;
    busy(700);
    for (let i = 0; i < 2; i++) {
      setTimeout(() => {
        if (!ctx) return;
        const t = ctx.currentTime, n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
        n.buffer = noiseBuffer(0.25);
        f.type = 'bandpass'; f.frequency.setValueAtTime(vary(700, 0.2), t); f.frequency.exponentialRampToValueAtTime(300, t + 0.22); f.Q.value = 1.5;
        g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.9 * volume, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
        n.connect(f).connect(g).connect(out('monster')); n.start(t);
      }, i * 280);
    }
  }

  // A series of footsteps getting louder and closer (the warning before the light comes): from one side to the middle.
  function approach(seconds = 1.5) {
    const steps = Math.max(2, Math.round(seconds / 0.45)), side = Math.random() < 0.5 ? -1 : 1;
    for (let i = 0; i < steps; i++) setTimeout(() => footstep(0.35 + (0.65 * i) / steps, side * 0.7 * (1 - i / steps)), i * vary(450, 0.06));
  }

  // One heartbeat. The recording is a whole lub-dub (only its first one is used), so the soft "dub"
  // call is skipped when it's loaded; without it, a synthesized thump for each. Deliberately not marked as "busy": it's quiet and very low, and marking it
  // would deafen the microphone for the whole last half minute. Echo cancellation keeps it out of the mic.
  function heartbeat(volume = 0.4, dub = false) {
    if (!ctx) return;
    if (dub && recorded('heartbeat')) return;
    if (sample('heartbeat', 'tension', volume * 2, { pan: 0, rate: 1, busyMs: 250, maxSec: 0.75 })) return;
    busy(250); // the microphone ignores it too (it was the one game sound it could hear)
    const t = ctx.currentTime;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(62, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.5 * volume, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
    o.connect(g).connect(out('tension', 0));
    o.start(t); o.stop(t + 0.22);
  }

  // Low, rumbling growl. A quieter growl right after another one is skipped (they used to pile up).
  let lastGrowl = { at: -1e9, until: -1e9, volume: 0 };
  function growl(seconds = 1.2, volume = 1) {
    if (!ctx) return;
    const now = performance.now();
    if (now < lastGrowl.until && now - lastGrowl.at < 600 && volume <= lastGrowl.volume) return;
    lastGrowl = { at: now, until: now + seconds * 1000, volume };
    if (sample('growl', 'monster', volume, { rate: vary(1, 0.1) })) return;
    busy(seconds * 1000);
    volume = vary(volume, 0.1);
    const t = ctx.currentTime, dest = out('monster'), pitch = vary(1, 0.15);
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noiseBuffer(seconds);
    f.type = 'lowpass'; f.frequency.value = 380 * pitch; f.Q.value = vary(6, 0.3);
    const lfo = ctx.createOscillator(), lfoGain = ctx.createGain();
    lfo.frequency.value = vary(9, 0.3); lfoGain.gain.value = 0.35 * volume;
    lfo.connect(lfoGain).connect(g.gain);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.6 * volume, t + 0.15);
    g.gain.linearRampToValueAtTime(0.0001, t + seconds);
    const o = ctx.createOscillator(), og = ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(70 * pitch, t); o.frequency.linearRampToValueAtTime(vary(55, 0.15) * pitch, t + seconds);
    og.gain.setValueAtTime(0.12 * volume, t); og.gain.linearRampToValueAtTime(0.0001, t + seconds);
    n.connect(f).connect(g).connect(dest);
    o.connect(og).connect(dest);
    n.start(t); lfo.start(t); o.start(t);
    lfo.stop(t + seconds); o.stop(t + seconds);
  }

  // Sudden scare when caught: dissonant screech + crunch.
  function caught() {
    if (!ctx) return;
    lastGrowl.until = 0;
    if (sample('caught', 'monster', 1, { pan: 0 })) { busy(1600); return; }
    busy(1600);
    const t = ctx.currentTime, dest = out('monster', 0), pitch = vary(1, 0.08);
    // A hoarse shriek: breath noise through two narrow bands sliding down, with a ragged wobble (no pure tones,
    // which sound like a machine), on top of a heavy hit.
    thud(0.8);
    for (const [hz, q, vol] of [[2600, 5, 0.9], [4100, 7, 0.45], [1300, 3, 0.5]]) {
      const n = ctx.createBufferSource(), bp = ctx.createBiquadFilter(), g = ctx.createGain();
      const lfo = ctx.createOscillator(), depth = ctx.createGain();
      n.buffer = noiseBuffer(0.9);
      bp.type = 'bandpass'; bp.Q.value = q;
      bp.frequency.setValueAtTime(hz * pitch, t); bp.frequency.exponentialRampToValueAtTime(hz * 0.35 * pitch, t + 0.8);
      lfo.frequency.value = vary(23, 0.2); depth.gain.value = hz * 0.08; lfo.connect(depth).connect(bp.frequency);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.001, t + 0.85);
      n.connect(bp).connect(g).connect(dest);
      n.start(t); lfo.start(t); lfo.stop(t + 0.9);
    }
    for (let i = 0; i < 4; i++) setTimeout(() => footstep(1, 0), 250 + i * 90); // crunch
    lastGrowl.until = 0; // the scream's growl always plays
    growl(1.4, 1);
  }

  // Click of the flashlight switching on: a switch's two tiny clicks (press and catch), each a very short tick
  // of filtered noise that dies away in a few milliseconds, with a small plastic knock under it.
  function click() {
    if (!ctx) return;
    if (sample('click', 'effects', 0.8, { busyMs: 150 })) return;
    busy(120);
    const dest = out('effects');
    for (const [at, level] of [[0, 0.9], [vary(0.028, 0.2), 0.55]]) {
      const t = ctx.currentTime + at;
      const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      n.buffer = noiseBuffer(0.012);
      f.type = 'bandpass'; f.frequency.value = vary(3200, 0.15); f.Q.value = 1.8;
      g.gain.setValueAtTime(level * vary(0.6, 0.1), t);
      g.gain.exponentialRampToValueAtTime(0.0005, t + 0.008);
      n.connect(f).connect(g).connect(dest);
      n.start(t);
      const o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = vary(1100, 0.1);
      og.gain.setValueAtTime(0.08 * level, t); og.gain.exponentialRampToValueAtTime(0.0005, t + 0.012);
      o.connect(og).connect(dest); o.start(t); o.stop(t + 0.015);
    }
  }

  // Santa's sack slamming into you: a deep, soft thud.
  // Rats running about (Ward 13, before the monster comes): quick high squeaks from all round, and tiny claws.
  function squeaks(seconds = 2.5, volume = 1) {
    if (!ctx) return;
    if (sample('squeaks', 'effects', volume * 0.7, { busyMs: seconds * 1000 })) return;
    busy(seconds * 1000 + 200);
    const t0 = ctx.currentTime, n = Math.round(seconds * 5);
    for (let i = 0; i < n; i++) {
      const t = t0 + Math.random() * seconds, dest = out('effects', Math.random() * 2 - 1);
      const o = ctx.createOscillator(), g = ctx.createGain(), f = vary(3200, 0.25), len = vary(0.07, 0.4);
      o.type = 'sine';
      o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 1.35, t + len * 0.4); o.frequency.linearRampToValueAtTime(f * 0.9, t + len);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.05 * volume, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(dest); o.start(t); o.stop(t + len + 0.02);
    }
    for (let i = 0; i < n * 2; i++) { // claws on the tiles
      const t = t0 + Math.random() * seconds, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = noiseBuffer(0.02); f.type = 'highpass'; f.frequency.value = 4000;
      g.gain.setValueAtTime(0.05 * volume, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.02);
      s.connect(f).connect(g).connect(out('effects', Math.random() * 2 - 1)); s.start(t);
    }
  }
  // A squeaky wheel (the stretcher rolling through the ward): one squeal per turn of the wheel. A recorded file plays
  // whole: returns its length in ms, so the caller waits for it before the next one.
  function wheel(volume = 1) {
    if (!ctx) return 0;
    const len = sample('wheel', 'steps', volume * 0.6, { rate: 1 });
    if (len) return len * 1000;
    busy(400);
    const t = ctx.currentTime, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), base = vary(1400, 0.15);
    o.type = 'sawtooth'; o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * 1.12, t + 0.18);
    f.type = 'bandpass'; f.frequency.value = base * 1.5; f.Q.value = 8;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.03 * volume, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(f).connect(g).connect(out('steps')); o.start(t); o.stop(t + 0.32);
    return 0;
  }
  function thud(volume = 1) {
    if (!ctx) return;
    if (sample('thud', 'monster', volume, { pan: 0 })) return;
    busy(500);
    const t = ctx.currentTime, dest = out('monster', 0);
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.25);
    g.gain.setValueAtTime(1.1 * volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g).connect(dest); o.start(t); o.stop(t + 0.4);
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), ng = ctx.createGain();
    n.buffer = noiseBuffer(0.2); f.type = 'lowpass'; f.frequency.value = 600;
    ng.gain.setValueAtTime(0.6 * volume, t); ng.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    n.connect(f).connect(ng).connect(dest); n.start(t);
  }

  // Rudolf hitting the "glass": a crack and small tinkling pieces.
  function crack(volume = 1) {
    if (!ctx) return;
    if (sample('crack', 'effects', volume, { pan: 0 })) return;
    busy(800);
    const t = ctx.currentTime, dest = out('effects', 0);
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noiseBuffer(0.15); f.type = 'highpass'; f.frequency.value = 1800;
    g.gain.setValueAtTime(0.9 * volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    n.connect(f).connect(g).connect(dest); n.start(t);
    for (let i = 0; i < 7; i++) {
      const tt = t + 0.05 + Math.random() * 0.5, o = ctx.createOscillator(), og = ctx.createGain();
      o.type = 'sine'; o.frequency.value = vary(4200, 0.35);
      og.gain.setValueAtTime(0.0001, tt); og.gain.exponentialRampToValueAtTime(0.04 * volume, tt + 0.003); og.gain.exponentialRampToValueAtTime(0.0001, tt + 0.12);
      o.connect(og).connect(dest); o.start(tt); o.stop(tt + 0.14);
    }
  }

  // ---------- The Basement ----------
  // A short burst of filtered noise (the base of most cellar sounds made here).
  function hiss(t, len, type, hz, q, level, dest, attack = 0.005) {
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noiseBuffer(len + 0.05); f.type = type; f.frequency.value = hz; f.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(level, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    n.connect(f).connect(g).connect(dest); n.start(t); n.stop(t + len + 0.05);
  }
  // Spider legs (the warning, and the Crawler moving): fast dry ticks from all round. Returns how long it plays (s).
  function skitter(seconds = 1, volume = 1) {
    if (!ctx) return 0;
    const len = sample('skitter', 'effects', volume * 0.8, { busyMs: seconds * 1000, maxSec: Math.max(0.6, seconds) });
    if (len) return len;
    busy(seconds * 1000 + 150);
    const t0 = ctx.currentTime, n = Math.round(seconds * 28);
    for (let i = 0; i < n; i++) hiss(t0 + Math.random() * seconds, vary(0.012, 0.4), 'highpass', vary(3500, 0.3), 0.7, 0.07 * volume, out('effects', Math.random() * 2 - 1), 0.001);
    return 0;
  }
  // The stairs creaking under its weight: a recording of the whole way down (up to `seconds`; returns its length),
  // or one creak made here (returns 0: call it again for the next step).
  function creak(volume = 1, seconds = 1.6) {
    if (!ctx) return 0;
    const rec = sample('stairs', 'steps', volume * 0.8, { maxSec: seconds });
    if (rec) return rec;
    busy(700);
    const t = ctx.currentTime, o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), base = vary(180, 0.25), len = vary(0.5, 0.3);
    o.type = 'sawtooth'; o.frequency.setValueAtTime(base, t); o.frequency.linearRampToValueAtTime(base * vary(1.5, 0.2), t + len);
    f.type = 'bandpass'; f.frequency.value = base * 4; f.Q.value = 6;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.06 * volume, t + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    o.connect(f).connect(g).connect(out('steps')); o.start(t); o.stop(t + len + 0.05);
    return 0;
  }
  // A drop of water falling into a puddle.
  function drip(volume = 1) {
    if (!ctx) return;
    if (sample('drip', 'effects', volume * 0.7, { maxSec: 1.2 })) return;
    busy(250);
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain(), f0 = vary(900, 0.2);
    o.type = 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 2.2, t + 0.06);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.08 * volume, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g).connect(out('effects')); o.start(t); o.stop(t + 0.15);
  }
  // Something knocking in the pipes: a few hollow metal bangs.
  function pipes(volume = 1) {
    if (!ctx) return;
    if (sample('pipes', 'effects', volume * 0.7, { maxSec: 3 })) return;
    busy(1200);
    const n = 2 + Math.floor(Math.random() * 3), dest = out('effects', -0.6);
    for (let i = 0; i < n; i++) {
      const t = ctx.currentTime + i * vary(0.28, 0.3);
      for (const hz of [vary(140, 0.1), vary(410, 0.1), vary(980, 0.1)]) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.value = hz;
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.07 * volume, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + vary(0.5, 0.2));
        o.connect(g).connect(dest); o.start(t); o.stop(t + 0.6);
      }
    }
  }
  // A door slamming shut (the cellar or the ward locking up when the monster is chained).
  function door(volume = 1) {
    if (!ctx) return;
    if (sample('door', 'effects', volume, { pan: 0.4, maxSec: 2.5 })) return;
    thud(volume);
  }
  // A padlock or a strap buckle snapping shut (before the door slams). Made here: a bolt shooting home.
  function metal(volume = 1) {
    if (!ctx) return;
    if (sample('metal', 'effects', volume, { pan: 0.4, maxSec: 2 })) return;
    click(); hiss(ctx.currentTime, 0.12, 'bandpass', 2400, 2, 0.2 * volume, out('effects', 0.4));
  }
  // Its breath, close: a slow rasp in and out.
  function breath(seconds = 1.5, volume = 1) {
    if (!ctx) return;
    if (sample('breath', 'monster', volume * 0.9, { maxSec: 3.2 })) return; // the recording plays whole (a whisper)
    busy(seconds * 1000);
    const t = ctx.currentTime, dest = out('monster');
    hiss(t, seconds * 0.45, 'bandpass', vary(900, 0.2), 1.5, 0.12 * volume, dest, seconds * 0.25);
    hiss(t + seconds * 0.5, seconds * 0.5, 'bandpass', vary(700, 0.2), 1.5, 0.1 * volume, dest, seconds * 0.15);
  }
  // Claws gouging the brick wall (a hunting viewer's name being scratched in).
  function scratch(volume = 1) {
    if (!ctx) return;
    if (sample('scratch', 'effects', volume * 0.8, { maxSec: 1.5 })) return;
    busy(900);
    const t = ctx.currentTime;
    for (let i = 0; i < 4; i++) hiss(t + i * vary(0.18, 0.3), vary(0.14, 0.3), 'bandpass', vary(2600, 0.3), 3, 0.12 * volume, out('effects', -0.4), 0.02);
  }
  // The bulb buzzing as it flickers.
  function bulb(volume = 1) {
    if (!ctx) return;
    if (sample('bulb', 'effects', volume * 0.5, { maxSec: 0.8 })) return;
    busy(250);
    const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'square'; o.frequency.value = 100;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.02 * volume, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(out('effects', 0)); o.start(t); o.stop(t + 0.2);
  }

  // Volumes 0..1: the master (setVolume) and each group (setGroup). Kept until the audio starts.
  function setVolume(v) { levels.master = v; if (master) master.gain.value = v; }
  function setGroup(group, v) { if (!GROUPS.includes(group)) return; levels[group] = v; if (bus[group]) bus[group].gain.value = v; }

  const setMonster = (name) => { walker = name; };
  const api = { unlock, footstep, approach, growl, heartbeat, caught, click, bells, hoho, groan, snort, siren, squeaks, wheel, thud, crack, skitter, creak, drip, pipes, door, metal, breath, scratch, bulb, setVolume, setGroup, setMonster, GROUPS, busyUntil: 0 };
  MC.sfx = api;
})(window.MC = window.MC || {});

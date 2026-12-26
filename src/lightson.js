// Lights On: a tall hunter walks through the room with a lantern.
// Dark → footsteps (warning) → a pass through the room → dark again (a breather for the streamer).
// Each pass is a random trick: walk across swinging the light, stop with its back turned and then spin round
// and shine the lantern in the streamer's eyes, or peek in from the edge and glare.
// While the beam is on the streamer's face, the light rules apply (don't move / smile / blink).
// A big gift makes the monster stare straight into the camera: the whole frame is lit.
(function (MC) {
  const TAU = Math.PI * 2;
  // The game's clock: real time minus the time spent paused, frozen while paused (the page pauses and resumes).
  MC.pause = { on: false, at: 0, ms: 0 };
  MC.clock = () => (MC.pause.on ? MC.pause.at : performance.now()) - MC.pause.ms;
  // End-of-round finale (ms): lights out, jump scare, then devoured (lost) or the monster pulls back (won).
  const PORTAL_IDLE = 0.45; // Void portal size (0..1) while open but nothing is coming out of it
  const FIN = { black: 2300, jump: 650, devour: 3500, retreat: 900 };
  const KRAMPUS_FUR = '#170f0b'; // Christmas Pack monster: black-brown fur
  // How each walking monster moves: `speed` stretches the pass (2 = twice as long), `step` = ms between steps,
  // `tint` = colour of its light ("r,g,b"). The light's origin comes from pose().
  const WALKERS = {
    hunter: { speed: 1, step: 420, tint: '255,214,140' },
    krampus: { speed: 1, step: 420, tint: '255,214,140' },
    // Christmas Pack: a fat Santa waddling slowly with a gift sack; Rudolf galloping, his red nose is the light.
    santa: { speed: 1.4, step: 600, tint: '255,214,140', tricks: ['walk', 'turn', 'turn', 'peek'] },
    rudolf: { speed: 0.55, step: 150, tint: '255,70,60', tricks: ['walk', 'charge', 'charge', 'peek'], hunt: 'charge' },
    // A zombie crawling on the floor with a head lamp, leaving a trail; rises up to glare.
    zombie: { speed: 1.75, step: 780, tint: '200,255,180', tricks: ['walk', 'rise', 'rise', 'peek'], hunt: 'rise' },
  };
  // The finale's big head per monster: skin colour.
  const HEAD = { crawler: '#cfc8bd', patient: '#39423f', hunter: '#120d16', krampus: KRAMPUS_FUR, santa: '#3d0c10', rudolf: '#2a1d14', zombie: '#26322a' };
  const SANTA_RED = '#5a0d12', SANTA_FUR = '#d9d4c8', ZOMBIE_SKIN = '#2f3d2f';
  // Photo scenes: painted pictures behind the streamer (see drawPhotoScene).
  const PHOTO = { ward13: { dir: 'src/scenes/ward13/', files: ['bg.jpg', 'bed-lying.webp', 'bed-sitting.webp', 'stretcher.webp', 'grab-face.webp', 'grab-hand.webp', 'rat-1.webp', 'rat-2.webp', 'rats-feast.webp', 'stretcher-2.webp', 'stretcher-empty.webp', 'stretcher-empty-2.webp', 'bg-locked.jpg', 'bed-strapped.webp', 'rats-feast-2.webp', 'rats-feast-3.webp', 'walker-1.webp', 'walker-2.webp', 'walker-3.webp', 'cross.webp', 'bg-empty.jpg', 'bg-locked-empty.jpg', 'bed-empty.webp', 'stretcher-look.webp', 'stretcher-2-look.webp'] } };
  // Ward 13's pictures: the drawn part of each (left, top, right, bottom as fractions of the picture), its height /
  // width, and where its eyes are.
  const WARD = {
    bedLying: { box: [0.0442, 0.0902, 0.9599, 0.9632], ar: 543 / 724, eye: [0.172, 0.177] },
    bedSitting: { box: [0.0746, 0.0203, 0.9282, 0.9926], ar: 543 / 724, eye: [0.4742, 0.1056] },
    stretcher: { box: [0.1602, 0.2781, 0.8287, 0.7587], ar: 543 / 724, eye: [0.373, 0.371], lookEye: [0.362, 0.39] }, // lookEye: head turned to the camera (stretcher-look)
    grabFace: { box: [0.2106, 0.0353, 0.7641, 0.9663], ar: 652 / 869, eye: [0.336, 0.318] },
    grabHand: { box: [0.2428, 0, 0.7296, 0.9831], ar: 652 / 869 },
    rat: { box: [0.0115, 0.2791, 0.98, 0.7025], ar: 326 / 434 },
    feast: { box: [0.0092, 0.3027, 0.9908, 0.8119], ar: 489 / 652 },
    // The viewer's patient: three frames (two steps of its broken walk, then the lunge). Per frame: the middle of
    // its feet (x) and its eyes; all stand on the same line.
    walker: { ar: 652 / 869, top: 0.015, bottom: 0.982, cx: [0.474, 0.491, 0.4995], eye: [[0.461, 0.157], [0.508, 0.15], [0.473, 0.168]] },
  };
  const RATS_MAX = 3, RATS_EVERY = 900, RATS_QUEUE = 30; // cursing viewers' named rats in Ward 13 (see namedRat)
  const HUNT_GAP = 2500; // ms of quiet between two viewers' hunts in a row (they never come at the same time)
  const rand = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, t) => a + (b - a) * t;

  class LightsOn {
    constructor(canvas, settings, { onCaught, onPhase }) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.dark = document.createElement('canvas');
      this.s = settings;
      this.onCaught = onCaught;
      this.onPhase = onPhase || (() => {});
      this.phase = 'off';
      this.pending = []; // hunts requested by gifts: names of the viewers who sent them
      this.by = null; // viewer behind the current hunt or stare (null = the monster's own patrol)
      this.shieldUntil = 0; // monster chained by helpers until this time
      this.lit = false;
      this.litSince = 0;
      this.beam = null;
      this.monster = { x: -0.2, facing: 1, back: false, moving: false };
      this.plan = []; // the current pass: segments { dur, x0, x1, beam: 'swing' | 'face' | 'off', back, facing }
      this.stepAt = 0; // next footstep sound
      this.curses = []; // active curses, set by the game each frame: { type, on } (on = past the warning)
      this.ward = { beds: [{ in: true, since: 0 }, { in: false, since: 0 }] }; // Ward 13's beds (start() resets them)
    }

    // ---------- state ----------
    start(now) {
      this.bites = []; this.finalHead = false; this.finale = 0; this.voidBeams = []; this.emerges = [];
      this.trail = []; this.zombified = 0; this.rise = 0; this.wardPose = null; this.feast = null; this.cart = null; this.rats = [];
      this.ward = { beds: [{ in: true, since: now }, { in: false, since: 0 }] }; // the left bed starts with its patient
      if (this.cellarReset) this.cellarReset(); // The Basement (basement.js)
      // Void: places where a portal can open, away from the middle where the streamer sits and from the gift list
      // (top right). Each pass picks a few of them.
      const spots = [[0.13, 0.24], [0.11, 0.64], [0.88, 0.7], [0.47, 0.13], [0.3, 0.13], [0.66, 0.15]];
      this.holes = spots.map(([x, y]) => ({ x, y, open: 0, out: 0, spin: rand(0, TAU) }));
      this.portals = [];
      this.set('idle', now); this.nextAt = now + this.gap();
    }

    isVoid() { return this.s.monster === 'void'; }
    walker() { return WALKERS[this.s.monster] || WALKERS.hunter; }
    // Where the walking monster's light is (0..1 of the frame): the lantern, Rudolf's nose, the zombie's head lamp.
    // The drawing uses the same numbers, so the beam always comes out of the right place.
    pose(now) {
      const m = this.monster, f = m.facing;
      switch (this.s.monster) {
        case 'rudolf': return { x: m.x + 0.125 * f, y: 0.555 - this.gallopBob(now) + (m.low ? 0.06 : 0) };
        case 'zombie': return { x: m.x + 0.075 * f, y: 0.85 - 0.15 * this.rise };
        case 'santa': return { x: m.x + 0.1 * f, y: 0.52 };
        default: return { x: m.x + 0.075 * f, y: 0.42 };
      }
    }
    gallopBob(now) { return this.monster.moving ? Math.abs(Math.sin(now / 105)) * 0.025 : 0; }
    // Every lantern beam on screen: the hunter's, or one per creature out of a hole.
    beams() { return [this.beam, ...(this.voidBeams || [])].filter(Boolean); }

    // Void: portals open in the room (announced: they grow and spin during the warning), then a creature comes out
    // of one, glares at the streamer with its lantern and sinks back, then out of another... Near the end of the
    // round more portals open, the creature comes out more often and jumps from portal to portal faster.
    makeVoidPlan(hunting) {
      const k = this.intensity || 0;
      const n = Math.min(4, (k > 0.75 ? 3 : k > 0.4 ? 2 : 1) + (hunting ? 1 : 0));
      const portals = this.holes.map((h, i) => i).sort(() => Math.random() - 0.5).slice(0, n);
      const count = n * (k > 0.9 ? 3 : k > 0.6 ? 2 : 1); // appearances this pass
      const gap = 1400 - 900 * k; // ms between one appearance and the next
      const emerges = [];
      let last = -1;
      for (let i = 0; i < count; i++) {
        const choices = portals.filter((p) => p !== last || portals.length === 1);
        const hole = choices[Math.floor(Math.random() * choices.length)];
        last = hole;
        // Late in the round it sometimes tears its way out: claws grip the rim and pull the portal wider first.
        const claw = k > 0.6 && Math.random() < 0.6;
        emerges.push({ hole, claw, t0: 700 + i * gap + rand(0, 200), glare: rand(1300, 2200) * (1 - 0.35 * k) + (hunting ? 400 : 0), sounded: false });
      }
      return { portals, emerges };
    }
    // During the warning: the chosen portals open, growing and spinning up.
    updateVoidWarn(now) {
      const k = Math.min(1, (now - this.t0) / Math.max(1, this.end - this.t0));
      // Small and spinning while announced; each one grows when the creature comes out of it (updateVoid).
      this.holes.forEach((h, i) => { h.open = this.portals.includes(i) ? PORTAL_IDLE * k * k * (3 - 2 * k) : 0; h.out = 0; h.tear = 0; });
    }
    updateVoid(now, face) {
      const W = this.cv.width, H = this.cv.height, t = now - this.t0;
      const box = this.screenBox(face);
      if (box) this.faceX = box.x + box.w / 2;
      // Portals stay open for the whole pass and close in its last 0.4 s.
      const open = Math.max(0, Math.min(1, (this.end - now) / 400));
      const size = this.holes.map((h, i) => (this.portals.includes(i) ? PORTAL_IDLE : 0));
      this.holes.forEach((h) => { h.out = 0; h.tear = 0; });
      this.voidBeams = [];
      for (const e of this.emerges) {
        const h = this.holes[e.hole], local = t - e.t0, total = 300 + e.glare + 400, pre = e.claw ? 700 : 450;
        if (local < -pre || local > total + 450) continue;
        // The portal grows before the creature comes out (claws tearing it wider, late in the round) and
        // shrinks back after it has gone.
        const grow = Math.max(0, Math.min(1, (local + pre) / pre, (total + 450 - local) / 450));
        size[e.hole] = Math.max(size[e.hole], PORTAL_IDLE + (1 - PORTAL_IDLE) * grow * grow * (3 - 2 * grow));
        if (e.claw) h.tear = Math.max(h.tear, Math.max(0, Math.min(1, (local + pre) / pre, (total - local) / 400)));
        if (e.claw && !e.scratched && local >= -pre) { e.scratched = true; MC.sfx.growl(0.7, 0.6); }
        if (local < 0 || local > total) continue;
        // come out 0.3 s → glare → go back 0.4 s
        h.out = Math.max(h.out, Math.max(0, Math.min(1, local / 300, (total - local) / 400)));
        if (!e.sounded) { e.sounded = true; MC.sfx.growl(0.5, 0.7); MC.sfx.click(); }
        const glaring = local > 300 && local < 300 + e.glare;
        if (!glaring) continue;
        // The lantern sits at the lip of the hole, towards the streamer.
        const fx = box ? box.x + box.w / 2 : 0.5, fy = box ? box.y + box.h / 2 : 0.5;
        const dirA = Math.atan2((fx - h.x) * W, (fy - h.y) * H);
        const r = 0.07;
        const ox = h.x + Math.sin(dirA) * r * h.out * (H / W), oy = h.y + Math.cos(dirA) * r * h.out;
        const target = Math.atan2((fx - ox) * W, (fy - oy) * H);
        // First it searches, then locks on.
        const lock = Math.min(1, (local - 300) / 500);
        const angle = target + (1 - lock) * Math.sin(now / 200 + e.hole) * 0.7;
        this.voidBeams.push({ ox, oy, angle, half: 0.26 });
      }
      this.holes.forEach((h, i) => { h.open = size[i] * open; });
      if (now >= this.end) {
        this.voidBeams = []; this.emerges = []; this.portals = [];
        this.set('idle', now);
        this.nextAt = now + this.gap();
      }
    }

    // A lost life leaves a bite on the streamer, matching how they got caught. Stays until the next round.
    bite(why) {
      const w = String(why).toLowerCase();
      const want = /smil/.test(w) ? 'mouth' : /blink/.test(w) ? 'eye' : /sound|silence/.test(w) ? 'ear' : /mov|freeze/.test(w) ? 'shoulder' : null;
      const parts = ['mouth', 'eye', 'ear', 'shoulder'];
      const free = (p) => p === 'mouth' ? !this.bites.some((b) => b.part === 'mouth') : this.bites.filter((b) => b.part === p).length < 2;
      const part = want && free(want) ? want : parts.filter(free)[Math.floor(Math.random() * parts.filter(free).length)] || 'shoulder';
      // Eyes, ears and shoulders come in pairs: take the side not bitten yet.
      const side = this.bites.some((b) => b.part === part && b.side === -1) ? 1 : -1;
      this.bites.push({ part, side, seed: Math.random() * 10, t: MC.clock() });
    }
    // Round over: the monster's light goes at once. What the round left on the streamer (bites, zombie green,
    // slime trail, the monster's head) stays through the finale, then goes too (clearTraces, from draw).
    stop(now) {
      this.set('off', now); this.lit = false; this.beam = null; this.voidBeams = []; this.emerges = []; this.pending = [];
      this.monster.x = -0.2; this.monster.moving = false; this.wardPose = null; this.rats = []; this.feast = null; this.cart = null;
      this.cellarPose = null; this.spiders = []; this.spiderQ = []; this.lockedBy = null; this.namedRats = []; this.ratQ = [];
      this.tracesLeft = true;
    }
    clearTraces() {
      this.bites = []; this.zombified = 0; this.trail = []; this.rise = 0; this.finalHead = false; this.tracesLeft = false;
    }

    // Darkness before the next pass. Near the end of the round (`intensity` 0..1, set by the game) it comes back sooner.
    gap() { return rand(...this.s.patrolGap) * 1000 * (1 - 0.65 * (this.intensity || 0)); }

    set(phase, now, extra = {}) {
      // Portals close, except while a Void pass is being announced (warn) or under way (sweep).
      if (phase !== 'sweep' && phase !== 'warn') { this.voidBeams = []; this.portals = []; (this.holes || []).forEach((h) => { h.open = 0; h.out = 0; }); }
      this.phase = phase;
      this.t0 = now;
      Object.assign(this, extra);
      this.onPhase(phase);
    }

    // sweep: the hunter comes looking for the streamer (the beam homes in on the face).
    // stare: the monster looks straight into the camera.
    // `secs`: how long a gifted stare lasts (the gift row's own time), else the settings' stareSeconds.
    gift(effect, now, user, secs = 0) {
      if (this.phase === 'off' || this.phase === 'eaten') return false;
      if (effect === 'sweep') {
        this.pending.push(user);
        if (this.phase === 'idle') this.nextAt = Math.min(this.nextAt, Math.max(now, this.t0 + HUNT_GAP));
        return true;
      }
      if (effect === 'stare') {
        if (this.phase === 'stare' || this.phase === 'stareWarn') {
          // Another viewer joins the stare: they share the credit.
          if (user && !(this.by || '').split(' + ').includes(user)) this.by = this.by ? `${this.by} + ${user}` : user;
          return true;
        }
        MC.sfx.growl(0.9, 0.8);
        this.set('stareWarn', now, { end: now + 900, by: user, hunting: false, stareFor: secs > 0 ? secs : 0 });
        return true;
      }
      return false;
    }

    // Called by the game when the streamer gets caught (by the light or by a curse).
    eat(now, face, by = null) {
      MC.sfx.caught();
      if (this.s.monster === 'zombie') this.zombified++; // each bite turns the streamer a bit more into one of them
      this.hitDone = false; // the attack's own sound plays once, at its hit
      this.lit = false;
      this.set('eaten', now, { end: now + 1600, eatBox: face && face.box ? { ...face.box } : null });
      this.eatenBy = by ? { name: String(by).replace(/^@/, ''), at: now } : null; // shown big, see drawEatenBy
    }

    update(now, face) {
      const s = this.s;
      this.lastSound = face.sound || 0;
      MC.sfx.setMonster(s.monster); // Krampus walks on hooves, with bells
      this.nowT = now;
      if (s.monster === 'patient') { this.relaxWard(now); this.wardLife(now); }
      if (s.monster === 'crawler') this.cellarLife(now);
      switch (this.phase) {
        case 'idle':
          this.beam = null;
          if (now >= this.nextAt || (this.pending.length && now - this.t0 >= HUNT_GAP)) { // queued hunts: one at a time, HUNT_GAP apart
            // A gift turns the next pass into a hunt that homes in on the streamer.
            const hunting = this.pending.length > 0;
            const by = hunting ? this.pending.shift() : null;
            const dir = Math.random() < 0.5 ? 1 : -1;
            // Void: the portals for this pass are picked now, so they can open during the warning (at least 2.5 s).
            const warnMs = this.isVoid() ? Math.max(2500, s.warnSeconds * 1000) : s.warnSeconds * 1000;
            if (this.isVoid()) {
              const plan = this.makeVoidPlan(hunting);
              this.portals = plan.portals; this.voidPlan = plan.emerges;
              MC.sfx.growl(warnMs / 1000, 0.35); // a low rumble from somewhere in the room
            } else if (s.monster === 'patient') { MC.sfx.squeaks(s.warnSeconds); this.spawnRats(s.warnSeconds * 1000, now); } // the rats are its warning, no footsteps
            else if (s.monster === 'crawler') this.cellarWarn(s.warnSeconds * 1000, now); // the spiders are its warning
            else MC.sfx.approach(s.warnSeconds);
            if (hunting) MC.sfx.growl(warnMs / 1000, 0.6);
            this.set('warn', now, { dir, end: now + warnMs, swing: rand(0, TAU), by, hunting });
          }
          break;
        case 'warn':
          this.monster.x = this.dir > 0 ? -0.2 : 1.2;
          { const b = this.screenBox(face); if (b) this.faceX = b.x + b.w / 2; }
          if (this.isVoid()) this.updateVoidWarn(now);
          if (now >= this.end) {
            if (this.s.monster === 'crawler') {
              this.cellar = { ...this.makeCellarPlan(this.hunting), by: this.by };
              this.set('sweep', now, { end: now + this.cellar.dur });
            } else if (this.s.monster === 'patient') {
              this.wardPlan = this.makeWardPlan(this.hunting);
              this.set('sweep', now, { end: now + this.wardPlan.dur });
            } else if (this.isVoid()) {
              this.emerges = this.voidPlan || [];
              this.set('sweep', now, { end: now + Math.max(0, ...this.emerges.map((e) => e.t0 + 300 + e.glare + 400)) + 500 });
            } else {
              this.plan = this.makePlan(this.dir, this.hunting);
              this.set('sweep', now, { end: now + this.plan.reduce((t, g) => t + g.dur, 0) });
            }
          }
          break;
        case 'sweep': {
          if (this.isVoid()) { this.updateVoid(now, face); break; }
          if (this.s.monster === 'patient') { this.updateWard(now, face); break; }
          if (this.s.monster === 'crawler') { this.updateCellar(now, face); break; }
          // Find the segment of the plan we're in.
          let t = now - this.t0, seg = this.plan[this.plan.length - 1], p = 1;
          for (const g of this.plan) { if (t <= g.dur) { seg = g; p = g.dur ? t / g.dur : 1; break; } t -= g.dur; }
          const mon = this.s.monster, wk = this.walker();
          if (seg !== this.seg) {
            // Entering a new segment: the spin round is loud.
            if (seg.beam === 'face' && this.seg && this.seg.back) { MC.sfx.growl(0.6, 0.9); MC.sfx.click(); if (mon === 'santa') MC.sfx.hoho(1); }
            else if (seg.paw) MC.sfx.snort(1); // Rudolf paws the floor before he charges
            else if (seg.charge) MC.sfx.growl(0.5, 0.8);
            else if (seg.rise) MC.sfx.groan(1.4, 1); // the zombie rises up to look
            else if (seg.beam !== 'off' && (!this.seg || this.seg.beam === 'off')) MC.sfx.click();
            this.seg = seg;
          }
          const m = this.monster;
          m.x = lerp(seg.x0, seg.x1, p);
          m.facing = seg.facing;
          m.back = seg.back;
          m.moving = seg.x0 !== seg.x1;
          m.low = !!(seg.paw || seg.charge); // Rudolf: head down, antlers first
          m.paw = !!seg.paw;
          // Zombie: rises slowly, holds, sinks back.
          this.rise = seg.rise ? Math.min(1, p * 4, (1 - p) * 4) : 0;
          if ((m.moving || seg.paw) && now >= this.stepAt) { MC.sfx.footstep(seg.charge ? 0.7 : 0.45); this.stepAt = now + (seg.charge ? 110 : seg.paw ? 380 : wk.step); }
          // Voices now and then: Santa's "ho ho ho", the zombie's moan.
          if (now >= (this.voiceAt || 0)) {
            if (mon === 'santa') MC.sfx.hoho(0.8);
            else if (mon === 'zombie') MC.sfx.groan(1.1, 0.7);
            this.voiceAt = now + rand(3500, 6500);
          }
          // Zombie: a dark wet trail along the floor where it dragged itself.
          if (mon === 'zombie' && m.moving) {
            const last = this.trail[this.trail.length - 1], tx = m.x - 0.06 * m.facing;
            if (!last || Math.abs(last.x - tx) > 0.012 || now - last.t > 600) this.trail.push({ x: tx, t: now, w: rand(0.8, 1.2) });
            if (this.trail.length > 400) this.trail.shift();
          }
          const lamp = this.pose(now), ox = lamp.x, oy = lamp.y;
          const box = this.screenBox(face);
          if (box) this.faceX = box.x + box.w / 2;
          const W = this.cv.width, H = this.cv.height;
          // Default aim: across the room, towards its middle.
          const centre = Math.atan2((0.5 - ox) * W, (0.5 - oy) * H);
          if (seg.beam === 'off') this.beam = null;
          else if (seg.beam === 'face') {
            // Straight into the streamer's eyes (or the middle of the room if there's no face).
            const target = box ? Math.atan2((box.x + box.w / 2 - ox) * W, (box.y + box.h / 2 - oy) * H) : centre;
            this.beam = { ox, oy, angle: target, half: 0.3, tint: wk.tint };
          } else {
            let angle = centre + Math.sin((now - this.t0) / 650 + this.swing) * 0.6;
            if (this.hunting && box) {
              // Hunt: in the middle of the walk the beam locks onto the face.
              const target = Math.atan2((box.x + box.w / 2 - ox) * W, (box.y + box.h / 2 - oy) * H);
              angle = lerp(angle, target, Math.sin(p * Math.PI) ** 0.6);
            }
            this.beam = { ox, oy, angle, half: this.hunting ? 0.24 : 0.2, tint: wk.tint };
          }
          if (now >= this.end) {
            this.beam = null;
            this.seg = null; this.rise = 0; m.low = m.paw = false;
            this.set('idle', now);
            this.nextAt = now + this.gap();
          }
          break;
        }
        case 'stareWarn':
          if (now >= this.end) { MC.sfx.click(); this.set('stare', now, { end: now + (this.stareFor || s.stareSeconds) * 1000 }); }
          break;
        case 'stare':
          this.beam = null;
          if (now >= this.end) { this.set('idle', now); this.nextAt = now + this.gap(); }
          break;
        case 'eaten':
          this.beam = null;
          if (now >= this.end) { this.set('idle', now); this.nextAt = now + 3000; }
          break;
      }
      this.checkLight(now, face);
    }

    // One pass through the room, picked at random. Times in ms, x in frame widths (−0.2 and 1.2 are off screen).
    makePlan(dir, hunting) {
      const s = this.s, from = dir > 0 ? -0.2 : 1.2, to = dir > 0 ? 1.2 : -0.2, f = dir, wk = this.walker();
      const walk = s.sweepSeconds * 1000 * wk.speed;
      const tricks = wk.tricks || ['walk', 'walk', 'turn', 'peek'];
      const trick = hunting ? (Math.random() < 0.6 ? wk.hunt || 'turn' : 'walk') : tricks[Math.floor(Math.random() * tricks.length)];
      const fx = this.faceX == null ? 0.5 : this.faceX;
      if (trick === 'charge') {
        // Rudolf: gallops in, stops near his edge, paws the floor with his nose on the streamer, then charges
        // across the room, head down, nose light locked on them.
        const stop = dir > 0 ? rand(0.12, 0.22) : rand(0.78, 0.88);
        return [
          { dur: walk * (Math.abs(stop - from) / 1.4), x0: from, x1: stop, beam: 'swing', back: false, facing: f },
          { dur: rand(900, 1600), x0: stop, x1: stop, beam: 'face', back: false, facing: f, paw: true },
          { dur: rand(700, 1000), x0: stop, x1: to, beam: 'face', back: false, facing: f, charge: true },
        ];
      }
      if (trick === 'rise') {
        // Zombie: crawls in, stops away from the streamer, rises up on its arms and stares with the head lamp.
        const stop = fx < 0.5 ? rand(0.62, 0.8) : rand(0.2, 0.38);
        const inFrac = Math.abs(stop - from) / 1.4;
        return [
          { dur: walk * inFrac, x0: from, x1: stop, beam: 'swing', back: false, facing: f },
          { dur: rand(2200, 3200), x0: stop, x1: stop, beam: 'face', back: false, facing: f, rise: true },
          { dur: walk * (1 - inFrac), x0: stop, x1: to, beam: 'swing', back: false, facing: f },
        ];
      }
      if (trick === 'turn') {
        // Walks in, stops with its back to the streamer, then spins round and shines the lantern in their eyes.
        // Stops on the far side from the streamer, so it doesn't stand in front of their face.
        const stop = fx < 0.5 ? rand(0.66, 0.82) : rand(0.18, 0.34);
        const inFrac = Math.abs(stop - from) / 1.4;
        return [
          { dur: walk * inFrac, x0: from, x1: stop, beam: 'swing', back: false, facing: f },
          { dur: rand(1000, 3000), x0: stop, x1: stop, beam: 'off', back: true, facing: -f },
          { dur: rand(1200, 2000), x0: stop, x1: stop, beam: 'face', back: false, facing: f },
          { dur: walk * (1 - inFrac), x0: stop, x1: to, beam: 'swing', back: false, facing: f },
        ];
      }
      if (trick === 'peek') {
        // Leans in from the edge, glares, and leaves the way it came.
        const edge = dir > 0 ? 0.08 : 0.92;
        return [
          { dur: 700, x0: from, x1: edge, beam: 'off', back: false, facing: f },
          { dur: rand(1200, 2200), x0: edge, x1: edge, beam: 'face', back: false, facing: f },
          { dur: 700, x0: edge, x1: from, beam: 'off', back: false, facing: -f },
        ];
      }
      return [{ dur: walk, x0: from, x1: to, beam: 'swing', back: false, facing: f }];
    }

    // Is the face inside the beam (or is the monster staring)? If so, the light rules apply.
    checkLight(now, face) {
      const box = this.screenBox(face);
      let lit = false;
      if (this.phase === 'stare') lit = true;
      else if (box) lit = this.beams().some((b) => this.inBeam(box, b));
      // A gaze or beam that swings over the edge of the face flickers in and out: keep it on the face
      // through short gaps, so the reaction time doesn't start over and the rules really apply.
      if (lit) this.litLast = now;
      else if (this.lit && box && now - (this.litLast || 0) < 400) lit = true;
      if (lit && !this.lit) this.litSince = now;
      this.lit = lit;
      if (!lit || now - this.litSince < 350) return; // short reaction time when the light lands
      if (now < this.shieldUntil) return; // chained: it sees you but can't get you
      if (!face.face && !(this.s.lightRules.sound && face.sound > this.s.soundThreshold)) return;
      const r = this.s.lightRules;
      const broke =
        (r.move && face.move > this.s.moveThreshold && 'moved') ||
        (r.smile && face.smile > this.s.smileThreshold && 'smiled') ||
        (r.blink && face.blink > this.s.blinkThreshold && 'blinked') ||
        (r.sound && face.sound > this.s.soundThreshold && 'made a sound');
      if (broke) this.onCaught(broke, this.by);
    }

    inBeam(box, beam) {
      const W = this.cv.width, H = this.cv.height;
      const cx = (box.x + box.w / 2) * W, cy = (box.y + box.h / 2) * H;
      const ox = beam.ox * W, oy = beam.oy * H;
      const dx = cx - ox, dy = cy - oy;
      const dist = Math.hypot(dx, dy);
      const toFace = Math.atan2(dx, dy); // 0 = straight down
      const faceRadius = Math.atan2((box.w * W) / 2, dist) * 0.6;
      const diff = Math.abs(((toFace - beam.angle + Math.PI) % TAU + TAU) % TAU - Math.PI); // wraps round (beams can point up)
      return diff < beam.half + faceRadius;
    }

    // Face box in canvas coordinates (0..1), mirrored like the video on screen.
    screenBox(face) {
      if (!face.face || !face.box) return null;
      const b = face.box, c = this.crop || { sx: 0, sy: 0, sw: 1, sh: 1 };
      // The camera is cover-fitted (a 16:9 webcam loses its sides on the 4:3 stage) and mirrored.
      return { x: 1 - (b.x + b.w - c.sx) / c.sw, y: (b.y - c.sy) / c.sh, w: b.w / c.sw, h: b.h / c.sh };
    }
    // A face point (video coordinates) in canvas pixels.
    toCanvas(pt, W, H) {
      const c = this.crop || { sx: 0, sy: 0, sw: 1, sh: 1 };
      return { x: (1 - (pt.x - c.sx) / c.sw) * W, y: ((pt.y - c.sy) / c.sh) * H };
    }

    // ---------- drawing ----------
    draw(now, video, face) {
      const { ctx, cv } = this;
      const W = cv.width, H = cv.height;
      ctx.save();
      // Shake while being eaten.
      if (this.phase === 'eaten' && now - this.t0 < 900) ctx.translate(rand(-12, 12), rand(-12, 12));

      if (this.tracesLeft && this.phase === 'off' && !this.finale) this.clearTraces();
      this.video = video; this.lastFace = face;
      this.drawCamera(video, face, W, H);
      this.drawScene(now, W, H);
      // The darkness shows before a round too, exactly as it will be in the round, so the brightness can be set
      // beforehand (calibration reads the camera itself, not this picture).
      const dark = true;
      if (dark) this.drawDarkness(now, W, H, face);
      // The scene's edges (walls, trees, pipes) stay faintly visible through the dark.
      if (dark && this.sceneLayer && this.s.scene && this.s.scene !== 'none') {
        ctx.save(); ctx.globalAlpha = 0.4; ctx.drawImage(this.sceneLayer.cv, 0, 0); ctx.restore();
        this.drawSceneGlow(now, W, H);
      }
      this.drawBites(now, face, W, H);
      if (this.zombified) this.drawZombified(now, face, W, H);
      if (this.trail && this.trail.length) this.drawTrail(now, W, H);
      if (this.finalHead && !this.finale) this.drawMonsterHead(now, face, W, H);
      this.drawCurses(now, W, H, face);
      this.drawGuide(now, W, H); // under the monster: it walks in front of the gift list
      if (this.isVoid()) { if (this.phase !== 'off') this.drawVoid(now, W, H); }
      else if (this.phase !== 'stare') this.drawHunter(now, W, H);
      if (this.phase === 'stare' || this.phase === 'stareWarn') this.drawStare(now, W, H);
      if (this.phase === 'eaten') {
        // Each monster has its own attack when it catches the streamer.
        const m = this.s.monster;
        if (m === 'santa') this.drawSackSlam(now, W, H);
        else if (m === 'rudolf') this.drawAntlerCharge(now, W, H);
        else if (m === 'zombie') this.drawZombieGrab(now, W, H);
        else if (m === 'patient') this.drawWardGrab(now, face, W, H);
        else if (m === 'crawler') this.drawWardGrab(now, face, W, H, this.photos('basement'), MC.LightsOn.CELLAR);
        else this.drawJaws(now, W, H);
      }
      if (now < this.shieldUntil && this.s.monster !== 'patient' && this.s.monster !== 'crawler') this.drawChains(now, W, H); // the ward / the cellar locks down instead
      if (this.intensity > 0.5 && this.phase !== 'off') this.drawHeartbeat(now, W, H);
      if (this.finale) this.drawFinale(now, face, W, H);
      if (this.eatenBy) this.drawEatenBy(now, W, H);
      ctx.restore();
    }

    // Who fed the streamer to the monster: their name, big and clear in the middle, for a few seconds.
    drawEatenBy(now, W, H) {
      const t = now - this.eatenBy.at, end = 3800;
      if (t > end) { this.eatenBy = null; return; }
      const a = Math.min(1, (t - 250) / 300, (end - t) / 500);
      if (a <= 0) return;
      const ctx = this.ctx, fs = Math.round(Math.min(W * 0.075, H * 0.1)), small = Math.round(fs * 0.38), y = H * 0.36;
      const name = '@' + this.eatenBy.name, line = MC.i18n ? MC.i18n.t('fed you to the monster') : 'fed you to the monster';
      ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = `900 ${fs}px system-ui, sans-serif`;
      let k = Math.min(1, (W * 0.9) / Math.max(1, ctx.measureText(name).width)); // a long name still fits
      ctx.font = `900 ${Math.round(fs * k)}px system-ui, sans-serif`;
      ctx.lineWidth = fs * k * 0.16; ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.fillStyle = '#ff5a48'; ctx.shadowColor = '#ff1a0a'; ctx.shadowBlur = 22;
      ctx.strokeText(name, W / 2, y); ctx.fillText(name, W / 2, y);
      ctx.font = `800 ${small}px system-ui, sans-serif`; ctx.lineWidth = small * 0.22; ctx.fillStyle = '#ffe2dc'; ctx.shadowBlur = 8;
      ctx.strokeText(line, W / 2, y + fs * 0.75); ctx.fillText(line, W / 2, y + fs * 0.75);
      ctx.restore();
    }

    drawCamera(video, face, W, H) {
      const ctx = this.ctx;
      if (video && video.readyState >= 2 && video.videoWidth) {
        // Cover-fit, mirrored.
        const vr = video.videoWidth / video.videoHeight, cr = W / H;
        let sw = video.videoWidth, sh = video.videoHeight, sx = 0, sy = 0;
        if (vr > cr) { sw = sh * cr; sx = (video.videoWidth - sw) / 2; } else { sh = sw / cr; sy = (video.videoHeight - sh) / 2; }
        // Remember the crop, so face points (in video coordinates) land on the right spot of the canvas.
        this.crop = { sx: sx / video.videoWidth, sy: sy / video.videoHeight, sw: sw / video.videoWidth, sh: sh / video.videoHeight };
        ctx.save();
        ctx.translate(W, 0); ctx.scale(-1, 1);
        if (this.s.camBoost > 1) ctx.filter = `brightness(${this.s.camBoost}) contrast(1.05)`;
        ctx.drawImage(video, sx, sy, sw, sh, 0, 0, W, H);
        ctx.restore();
      } else {
        this.crop = null;
        // Manual mode: a stand-in room and person.
        const g = ctx.createLinearGradient(0, 0, 0, H);
        g.addColorStop(0, '#5a4a3c'); g.addColorStop(1, '#2c241e');
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        const b = this.screenBox(face);
        if (b) {
          ctx.fillStyle = '#d9a37a';
          ctx.beginPath(); ctx.ellipse((b.x + b.w / 2) * W, (b.y + b.h / 2) * H, (b.w / 2) * W, (b.h / 2) * H, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = '#3a6ea5';
          ctx.fillRect((b.x - b.w * 0.3) * W, (b.y + b.h) * H, b.w * 1.6 * W, H);
        }
      }
    }

    // Where the eyes and the mouth are, in canvas pixels (from the face box; good enough for a spotlight).
    facePoints(face, W, H) {
      const b = this.screenBox(face);
      if (!b) return null;
      const out = { cx: (b.x + b.w / 2) * W, w: b.w * W, h: b.h * H, eyesY: (b.y + b.h * 0.4) * H, mouthY: (b.y + b.h * 0.78) * H };
      // With the face mesh, use the real eyes and mouth instead of fixed proportions of the box.
      if (face.parts) {
        const [e1, e2] = face.parts.eyes.map((pt) => this.toCanvas(pt, W, H));
        out.cx = (e1.x + e2.x) / 2; out.eyesY = (e1.y + e2.y) / 2;
        out.mouthY = this.toCanvas(face.parts.mouth, W, H).y;
      }
      return out;
    }

    // A bite mark: a round hole whose edge is a row of tooth scallops (sharp points inward, like a bitten cookie),
    // slightly uneven so no two bites look the same.
    biteShape(x, y, r, seed, squash = 0.85) {
      const ctx = this.ctx, teeth = 13, n = 160;
      ctx.beginPath();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * TAU;
        const k = 0.92 + 0.08 * Math.abs(Math.sin((teeth * a) / 2 + seed)) + 0.06 * Math.sin(2 * a + seed * 2) + 0.03 * Math.sin(5 * a + seed);
        const px = x + Math.cos(a) * r * k, py = y + Math.sin(a) * r * k * squash;
        i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
      }
      ctx.closePath();
    }

    // Where a bite sits on the face, in canvas pixels: on the real eye / mouth corner / ear when the face mesh
    // gives them, otherwise estimated from the face box (manual mode).
    bitePlace(b, face, W, H) {
      const p = this.facePoints(face, W, H);
      if (!p) return null;
      const parts = face.parts;
      const bySide = (two) => { const [a, c] = two.map((pt) => this.toCanvas(pt, W, H)); return (a.x < c.x) === (b.side < 0) ? a : c; };
      if (parts && b.part === 'eye') { const e = bySide(parts.eyes); return { x: e.x, y: e.y, r: Math.max(parts.eyeW / this.cropW() * W * 0.62, p.w * 0.07) }; }
      if (parts && b.part === 'mouth') {
        // A bite out of one corner: half the mouth stays visible, so viewers can still see a smile.
        const c = bySide(parts.mouthCorners), m = this.toCanvas(parts.mouth, W, H);
        return { x: c.x + (c.x - m.x) * 0.15, y: c.y, r: p.w * 0.17 };
      }
      if (parts && b.part === 'ear') { const e = bySide(parts.ears); return { x: e.x + b.side * p.w * 0.04, y: e.y, r: p.w * 0.13 }; }
      if (b.part === 'mouth') return { x: p.cx + b.side * p.w * 0.14, y: p.mouthY, r: p.w * 0.17 };
      if (b.part === 'eye') return { x: p.cx + b.side * p.w * 0.2, y: p.eyesY - p.h * 0.03, r: p.w * 0.1 };
      if (b.part === 'ear') return { x: p.cx + b.side * p.w * 0.5, y: p.eyesY + p.h * 0.08, r: p.w * 0.13 };
      return { x: p.cx + b.side * p.w * 0.75, y: p.mouthY + p.h * 0.5, r: p.w * 0.24 }; // shoulder
    }
    cropW() { return this.crop ? this.crop.sw : 1; }

    // Cartoon bites (no blood): a dark hole with depth and a faint bitten rim, following the face.
    // A new bite arrives with a quick chomp: two rows of teeth snap shut on the spot, then the hole pops in.
    drawBites(now, face, W, H) {
      const bites = this.bites || [];
      if (!bites.length) return;
      const ctx = this.ctx;
      for (const b of bites) {
        const pl = this.bitePlace(b, face, W, H);
        if (!pl) continue;
        const { x, y, r } = pl, age = now - b.t;
        ctx.save();
        if (age < 260) { this.drawChomp(x, y, r, age / 260); ctx.restore(); continue; }
        // Pop in with a small overshoot.
        const t = Math.min(1, (age - 260) / 220), pop = t < 1 ? 1 + 0.25 * Math.sin(t * Math.PI) : 1;
        const rr = r * pop;
        // Soft shadow around the hole.
        ctx.shadowColor = 'rgba(0, 0, 0, 0.6)'; ctx.shadowBlur = rr * 0.35;
        this.biteShape(x, y, rr, b.seed);
        const g = ctx.createRadialGradient(x, y - rr * 0.2, 0, x, y, rr);
        g.addColorStop(0, '#020104'); g.addColorStop(0.65, '#0b0610'); g.addColorStop(1, '#2a1424');
        ctx.fillStyle = g; ctx.fill();
        // Bitten rim: a thin pale edge, lit from above.
        ctx.shadowBlur = 0;
        ctx.lineWidth = Math.max(1.5, rr * 0.06);
        const rim = ctx.createLinearGradient(x, y - rr, x, y + rr);
        rim.addColorStop(0, 'rgba(240, 200, 180, 0.35)'); rim.addColorStop(1, 'rgba(60, 25, 35, 0.5)');
        ctx.strokeStyle = rim; ctx.stroke();
        // A few seconds later the wound gets patched up: an eye patch on an eye, crossed plasters elsewhere.
        if (age > 2500) { this.drawBandage(b, x, y, r, Math.min(1, (age - 2500) / 180), face, W, H); ctx.restore(); continue; }
        if (b.part === 'eye') {
          // Something looks back from inside the empty eye.
          ctx.fillStyle = 'rgba(255, 70, 70, 0.8)'; ctx.shadowColor = '#ff3030'; ctx.shadowBlur = rr * 0.4;
          ctx.beginPath(); ctx.arc(x, y, rr * 0.11, 0, TAU); ctx.fill();
        }
        ctx.restore();
      }
    }

    // `k` 0..1: the bandage slaps on (comes in big, settles to size).
    drawBandage(b, x, y, r, k, face, W, H) {
      const ctx = this.ctx, sc = 1 + 0.4 * (1 - k);
      ctx.save();
      ctx.globalAlpha = k;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'; ctx.shadowBlur = r * 0.25; ctx.shadowOffsetY = r * 0.08;
      if (b.part === 'eye') {
        // Pirate eye patch with its strap round the head: one end runs out to the near side of the head,
        // the other curves up over the forehead to the far side; both stop at the edge of the face.
        const p = this.facePoints(face, W, H), tilt = b.side * -0.35;
        if (p) {
          const s = Math.sign(x - p.cx) || 1, half = p.w * 0.46;
          const nearX = p.cx + s * half, farX = p.cx - s * half;
          ctx.strokeStyle = '#141018'; ctx.lineWidth = Math.max(2, r * 0.14); ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x, y); ctx.quadraticCurveTo((x + nearX) / 2, y - p.h * 0.05, nearX, y - p.h * 0.08);
          ctx.moveTo(x, y); ctx.quadraticCurveTo(p.cx, p.eyesY - p.h * 0.34, farX, p.eyesY - p.h * 0.2);
          ctx.stroke();
        }
        ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(sc, sc);
        ctx.fillStyle = '#1a1520';
        ctx.beginPath(); ctx.ellipse(0, 0, r * 1.05, r * 0.85, 0, 0, TAU); ctx.fill();
        ctx.shadowColor = 'transparent';
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)'; ctx.lineWidth = r * 0.08;
        ctx.beginPath(); ctx.ellipse(0, 0, r * 0.85, r * 0.67, 0, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
      } else {
        // Two plasters in an X over the hole.
        ctx.translate(x, y); ctx.scale(sc, sc);
        const L = r * 2.4, T = r * 0.7;
        for (const a of [0.6 + b.seed * 0.05, -0.75 + b.seed * 0.04]) {
          ctx.save(); ctx.rotate(a);
          ctx.fillStyle = '#e9b98f';
          ctx.beginPath(); ctx.roundRect(-L / 2, -T / 2, L, T, T / 2); ctx.fill();
          ctx.shadowColor = 'transparent';
          ctx.fillStyle = '#f6e3cf'; ctx.fillRect(-T * 0.6, -T * 0.32, T * 1.2, T * 0.64); // pad in the middle
          ctx.fillStyle = 'rgba(120, 80, 60, 0.35)'; // little air holes on the ends
          for (const sx of [-1, 1]) for (let i = 0; i < 3; i++) {
            ctx.beginPath(); ctx.arc(sx * (L * 0.3 + i * T * 0.22), (i % 2 ? 0.15 : -0.15) * T, T * 0.05, 0, TAU); ctx.fill();
          }
          ctx.restore();
        }
      }
      ctx.restore();
    }

    // Two rows of teeth closing on (x, y); `k` 0..1 is how far the jaws have closed.
    drawChomp(x, y, r, k) {
      const ctx = this.ctx, gap = r * 1.3 * (1 - k * k), n = 6, tw = (r * 2.2) / n;
      ctx.fillStyle = '#f2ead8'; ctx.strokeStyle = 'rgba(40, 20, 20, 0.7)'; ctx.lineWidth = 1.5;
      for (const dir of [-1, 1]) {
        const base = y + dir * (gap + r * 0.55);
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const tx = x - r * 1.1 + i * tw;
          ctx.moveTo(tx, base); ctx.lineTo(tx + tw / 2, base - dir * r * 0.55); ctx.lineTo(tx + tw, base);
        }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }

    // ---------- Gift guide ----------
    // The list that tells viewers what each gift does, drawn on the stage itself (top right) so the monster passes
    // in front of it. `pages`: the boxes shown now, one under the other (helping gifts, then the ones against the
    // streamer), each { title, kind, lines: [{ gifts: [{ icon, img, text }], effect }] }; `layout` = { top, scale } in
    // canvas pixels (top: below the HUD pills; scale: bigger text on a small stage, e.g. a phone). The boxes share one
    // width; each fades in on its own when its page turns.
    setGuide(pages, layout) {
      pages = !pages ? [] : Array.isArray(pages) ? pages.filter((p) => p && p.lines.length) : [pages];
      const keys = pages.map((p) => JSON.stringify(p)), old = this.guideKeys || [], at = this.guideAts || [];
      this.guideAts = keys.map((k, i) => (k === old[i] ? at[i] : MC.clock()));
      this.guideKeys = keys; this.guide = pages; this.guideLayout = layout || {};
    }

    drawGuide(now, W, H) {
      if (!this.guide || !this.guide.length) return;
      const k = (this.guideLayout.scale || 1) * 0.64;
      const bw = Math.max(...this.guide.map((g) => this.drawGuideBox(now, W, H, g, 0, 0, 0)));
      let y = this.guideLayout.top || 64;
      this.guide.forEach((g, i) => { y += this.drawGuideBox(now, W, H, g, y, bw, this.guideAts[i]) + 8 * k; });
    }
    // One box of the list. With no width (`bw` 0) it only measures, and returns its width; else draws it and returns its height.
    drawGuideBox(now, W, H, g, y0, bwSet, at) {
      const ctx = this.ctx, k = (this.guideLayout.scale || 1) * 0.64; // small and see-through: it must not hide the room (or the monster in the bed on the right)
      const pad = 12 * k, fs = 21 * k, fsSmall = 17 * k, gap = 8 * k;
      const fontTitle = `700 ${fs}px Rubik, system-ui, sans-serif`;
      const fontGift = `500 ${fs}px Rubik, system-ui, sans-serif`;
      const fontEffect = `400 ${fsSmall}px Rubik, system-ui, sans-serif`;
      const boxMax = W * 0.27, inner = boxMax - pad * 2;
      // Wrap a line into rows that fit `w` (gift lists break after a comma when they can).
      const wrap = (text, font, w) => {
        ctx.font = font;
        const words = text.split(' '), rows = [];
        let row = '';
        for (const word of words) {
          const next = row ? row + ' ' + word : word;
          if (row && ctx.measureText(next).width > w) { rows.push(row); row = word; } else row = next;
        }
        if (row) rows.push(row);
        return rows;
      };
      // Gifts: their picture (from the Monster Cam server) or, until it has loaded, their emoji; then the name.
      // Rows break between gifts; every gift but the last of a line gets a comma.
      const pic = fs * 1.15, space = () => ctx.measureText(' ').width;
      const giftRows = (gifts, w) => {
        ctx.font = fontGift;
        const rows = [];
        let row = [], rw = 0;
        gifts.forEach((gift, i) => {
          const img = MC.settings.giftPicture(gift.img);
          const text = gift.text + (i < gifts.length - 1 ? ',' : '');
          const head = img ? pic + 5 * k : ctx.measureText(gift.icon + ' ').width;
          const iw = head + ctx.measureText(text).width;
          const gap = row.length ? space() : 0;
          if (row.length && rw + gap + iw > w) { rows.push({ items: row, w: rw }); row = []; rw = 0; }
          rw += (row.length ? space() : 0) + iw;
          row.push({ img, icon: gift.icon, text, head });
        });
        if (row.length) rows.push({ items: row, w: rw });
        return rows;
      };
      const T = (x) => (MC.i18n ? MC.i18n.t(x) : x), title = T(g.title) + (g.of > 1 ? `  ${g.page}/${g.of}` : ''); // which page, when it turns
      const items = g.lines.map((l) => ({ kind: l.kind, gifts: giftRows(l.gifts, inner - 8 * k), effect: wrap('→ ' + T(l.effect), fontEffect, inner - 8 * k) }));
      // Box size from the longest row.
      let w = 0;
      ctx.font = fontTitle; w = Math.max(w, ctx.measureText(title).width);
      items.forEach((it) => it.gifts.forEach((r) => { w = Math.max(w, r.w); }));
      ctx.font = fontEffect; items.forEach((it) => it.effect.forEach((r) => { w = Math.max(w, ctx.measureText(r).width); }));
      if (!bwSet) return Math.min(boxMax, w + pad * 2 + 8 * k); // room for the green / red frames
      const bw = bwSet;
      const lhG = fs * 1.25, lhE = fsSmall * 1.25;
      const bh = pad * 2 + lhG + 4 * k + items.reduce((s, it) => s + it.gifts.length * lhG + it.effect.length * lhE + gap, 0) - gap;
      const x = W - bw - 12 * k, y = y0, maxH = H - y - 12 * k;
      if (maxH < lhG * 2) return bh; // no room left under the other box

      ctx.save();
      ctx.globalAlpha = 0.82 * Math.min(1, (now - (at || 0)) / 400);
      ctx.beginPath(); ctx.roundRect(x, y, bw, Math.min(bh, maxH), 10 * k);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.18)'; ctx.fill();
      ctx.clip(); // a very long page is cut at the bottom of the stage
      ctx.textBaseline = 'top';
      ctx.shadowColor = 'rgba(0, 0, 0, 0.95)'; ctx.shadowBlur = 4 * k; ctx.shadowOffsetY = k;
      let ty = y + pad;
      ctx.font = fontTitle; ctx.fillStyle = g.kind === 'good' ? '#7fe6a0' : g.kind === 'bad' ? '#ff8a7a' : '#f2c14e'; ctx.fillText(title, x + pad, ty);
      ty += lhG + 4 * k;
      for (const it of items) {
        // Helps the streamer: a faint green frame; works against them: a faint red one.
        if (it.kind) {
          const ih = it.gifts.length * lhG + it.effect.length * lhE;
          ctx.save(); ctx.shadowColor = 'transparent';
          ctx.beginPath(); ctx.roundRect(x + pad * 0.45, ty - 3 * k, bw - pad * 0.9, ih + 6 * k, 7 * k);
          ctx.fillStyle = it.kind === 'good' ? 'rgba(40, 170, 80, 0.1)' : 'rgba(200, 30, 30, 0.08)'; ctx.fill();
          ctx.lineWidth = 1.2 * k; ctx.strokeStyle = it.kind === 'good' ? 'rgba(90, 220, 130, 0.55)' : 'rgba(255, 85, 75, 0.45)'; ctx.stroke();
          ctx.restore();
        }
        const ix = it.kind ? 8 * k : 0;
        ctx.font = fontGift; ctx.fillStyle = '#f1efe9';
        for (const r of it.gifts) {
          let tx = x + pad + ix;
          for (const gift of r.items) {
            if (gift.img) ctx.drawImage(gift.img, tx, ty + (lhG - pic) / 2 - k, pic, pic);
            else ctx.fillText(gift.icon + ' ', tx, ty);
            tx += gift.head;
            ctx.fillText(gift.text, tx, ty);
            tx += ctx.measureText(gift.text).width + space();
          }
          ty += lhG;
        }
        ctx.font = fontEffect; ctx.fillStyle = '#c3c7d1';
        for (const r of it.effect) { ctx.fillText(r, x + pad + ix, ty); ty += lhE; }
        ty += gap;
      }
      ctx.restore();
      return bh;
    }

    // ---------- Finale: lights out, jump scare, then devoured (lost) or spared (won) ----------
    // At the end of every round, after the game is decided (it changes nothing in the result):
    // 1. lights out: the room goes black for a moment, a heartbeat, a pair of eyes blinks somewhere;
    // 2. jump scare: the light snaps back on with the monster's huge open mouth right in the camera, a scream;
    // 3a. lost: its mouth lands over the streamer's face and chomps a few times, then "DEVOURED";
    // 3b. won: it pulls back into the dark and is gone.
    // Afterwards the game shows the result (and, when lost, the monster head in the streamer's place).
    startFinale(now, won = false) {
      this.finale = now; this.finaleWon = won; this.finaleChomp = -1; this.finaleP = null; this.finaleJumped = false; this.finaleBeats = 0;
      this.finaleMs = FIN.black + FIN.jump + (won ? FIN.retreat : FIN.devour);
      MC.sfx.click(); // the light switch
    }
    get FINALE_MS() { return this.finaleMs || FIN.black + FIN.jump + FIN.devour; }
    get FINALE_BLACK() { return FIN.black; } // how long the lights are out at the start of the finale

    drawFinale(now, face, W, H) {
      const T = now - this.finale, ctx = this.ctx;
      if (T > this.finaleMs) { this.finale = 0; return; }
      const ease = (k) => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;
      const p = this.facePoints(face, W, H) || this.finaleP || { cx: W / 2, eyesY: H * 0.4, mouthY: H * 0.55, w: W * 0.25, h: H * 0.4 };
      this.finaleP = p;
      const fx = p.cx, fy = (p.eyesY + p.mouthY) / 2, fw = Math.max(p.w, W * 0.18);

      // 1. Lights out.
      if (T < FIN.black) {
        ctx.fillStyle = `rgba(0, 0, 0, ${0.97 * ease(T / 250)})`; ctx.fillRect(0, 0, W, H);
        const beat = Math.floor((T - 500) / 700);
        if (T > 500 && beat >= this.finaleBeats) { this.finaleBeats = beat + 1; MC.sfx.heartbeat(0.7); }
        // Two eyes open somewhere in the dark, then shut.
        const e = (T - FIN.black * 0.45) / 500;
        if (e > 0 && e < 1) {
          const open = Math.sin(e * Math.PI), ex = W * (fx < W / 2 ? 0.72 : 0.28), ey = H * 0.3;
          ctx.save(); ctx.fillStyle = this.s.monster === 'patient' ? '#ff3a2a' : this.s.monster === 'crawler' ? '#9feaff' : '#ffe36b'; ctx.shadowColor = '#ff4a2a'; ctx.shadowBlur = 20;
          for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(ex + side * W * 0.03, ey, W * 0.016, W * 0.01 * open + 0.5, side * 0.2, 0, TAU); ctx.fill(); }
          ctx.restore();
        }
        return;
      }

      // 2. Jump scare: the light comes back with the monster right in the camera.
      const J = T - FIN.black;
      if (!this.finaleJumped) { this.finaleJumped = true; MC.sfx.caught(); MC.sfx.growl(1.2, 1); }
      const fin = this.finaleSprite(), lunge = fin && fin.im;
      if (lunge && lunge.complete && lunge.naturalWidth) return this.drawWardFinale(J, lunge, fx, fy, fw, W, H, ease, fin);
      if (J < FIN.jump) {
        const k = ease(J / FIN.jump);
        ctx.save();
        ctx.translate(rand(-22, 22) * (1 - k * 0.5), rand(-22, 22) * (1 - k * 0.5));
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'; ctx.fillRect(-30, -30, W + 60, H + 60);
        // Bursts in huge, settles a little; mouth wide open over the face.
        const s = fw * (2.4 - 0.5 * k);
        this.drawBigHead(fx, fy + fw * 0.15, fw * (0.95 - 0.15 * k), fw * 0.75, s, 1);
        ctx.restore();
        ctx.fillStyle = `rgba(255, 255, 255, ${0.85 * (1 - J / FIN.jump) ** 2})`; ctx.fillRect(0, 0, W, H); // the light snapping on
        return;
      }

      // 3b. Won: it pulls back into the dark and is gone.
      if (this.finaleWon) {
        const k = ease((J - FIN.jump) / FIN.retreat);
        ctx.save();
        ctx.globalAlpha = 1 - k;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.55)'; ctx.fillRect(0, 0, W, H);
        const s = fw * (1.9 - 1.6 * k);
        this.drawBigHead(fx, fy - k * H * 0.2, fw * 0.8 * (1 - k * 0.7), fw * 0.4 * (1 - k), s, 0);
        ctx.restore();
        return;
      }

      // 3a. Lost: devoured. The mouth sits on the face and chomps (5 bites of 420 ms), then shuts and chews.
      const t = J - FIN.jump, CH = 420, N = 5, chewStart = CH * N, end = FIN.devour;
      let open;
      if (t < chewStart) {
        const k = (t % CH) / CH; // 0 open → 0.5 shut → 1 open
        open = Math.abs(Math.cos(k * Math.PI));
        const i = Math.floor(t / CH);
        if (k > 0.45 && i > this.finaleChomp) { this.finaleChomp = i; MC.sfx.click(); MC.sfx.growl(0.3, 0.7); }
      } else open = 0.04 + 0.03 * Math.abs(Math.sin(t / 120));
      const shut = t < chewStart ? 1 - Math.abs(Math.cos(((t % CH) / CH) * Math.PI)) : 0; // 1 at the bite
      const fade = t > end - 450 ? (end - t) / 450 : 1;
      ctx.save();
      ctx.globalAlpha = fade;
      if (shut > 0.85) ctx.translate(rand(-14, 14), rand(-14, 14));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.7)'; ctx.fillRect(-20, -20, W + 40, H + 40);
      this.drawBigHead(fx, fy, fw * 0.8, fw * 0.85 * open + 1, fw * 1.9, shut);
      ctx.restore();
      // Red flash at every bite.
      if (shut > 0.6) { ctx.fillStyle = `rgba(200, 15, 25, ${0.4 * (shut - 0.6) / 0.4 * fade})`; ctx.fillRect(0, 0, W, H); }
      // Title once the mouth is shut.
      if (t > chewStart) {
        const k = ease((t - chewStart) / 350);
        ctx.save();
        ctx.globalAlpha = k * fade;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(H * 0.14 * (1.4 - 0.4 * k))}px Creepster, cursive`;
        ctx.lineWidth = H * 0.012; ctx.strokeStyle = '#000'; ctx.fillStyle = '#e0393e';
        { const dv = MC.i18n ? MC.i18n.t('DEVOURED') : 'DEVOURED'; ctx.strokeText(dv, W / 2, H * 0.2); ctx.fillText(dv, W / 2, H * 0.2); }
        ctx.restore();
      }
    }

    // Ward 13's ending, from the photos: the patient lunges at the camera, claws out, over the streamer's face.
    // Won: it backs off into the dark. Lost: it falls on them, a bite at a time, then DEVOURED.
    // The photo games' lunge picture: { im, headW (its head is this wide in its picture), ax, ay (the point put on the
    // streamer's face), head (its head, for the face swap) }, or null.
    finaleSprite() {
      if (this.s.monster === 'patient') return { im: this.photos('ward13')['walker-3'], headW: 0.096, ax: 0.48, ay: 0.12, head: [0.428, 0.012, 0.532, 0.25] };
      if (this.s.monster === 'crawler' && MC.LightsOn.CELLAR) return { im: this.photos('basement')['walker-3'], ...MC.LightsOn.CELLAR.finale };
      return null;
    }
    drawWardFinale(J, im, fx, fy, fw, W, H, ease, fin) {
      const ctx = this.ctx, A = WARD.walker, HEADW = fin.headW;
      const draw = (scale, dx, dy, alpha) => {
        const iw = (fw * 1.15 * scale) / HEADW, ih = iw * A.ar;
        ctx.save(); ctx.globalAlpha = alpha;
        ctx.drawImage(im, fx + dx - fin.ax * iw, fy + dy - fin.ay * ih, iw, ih);
        ctx.restore();
      };
      if (J < FIN.jump) {
        const k = ease(J / FIN.jump), sh = (1 - k * 0.5) * 22;
        ctx.fillStyle = 'rgba(0, 0, 0, 0.6)'; ctx.fillRect(0, 0, W, H);
        draw(1.5 - 0.35 * k, rand(-sh, sh), rand(-sh, sh), 1);
        ctx.fillStyle = `rgba(255, 255, 255, ${0.85 * (1 - J / FIN.jump) ** 2})`; ctx.fillRect(0, 0, W, H);
        return;
      }
      if (this.finaleWon) {
        const k = ease((J - FIN.jump) / FIN.retreat);
        ctx.fillStyle = `rgba(0, 0, 0, ${0.6 * (1 - k)})`; ctx.fillRect(0, 0, W, H);
        draw(1.15 * (1 - 0.8 * k), 0, -k * H * 0.15, 1 - k);
        return;
      }
      const t = J - FIN.jump, CH = 420, N = 5, chewStart = CH * N, end = FIN.devour;
      const shut = t < chewStart ? 1 - Math.abs(Math.cos(((t % CH) / CH) * Math.PI)) : 0;
      const i = Math.floor(t / CH);
      if (t < chewStart && shut > 0.9 && i > this.finaleChomp) { this.finaleChomp = i; MC.sfx.thud(0.6); MC.sfx.growl(0.3, 0.8); }
      const fade = t > end - 450 ? (end - t) / 450 : 1, sh = shut > 0.85 ? 14 : 0;
      ctx.fillStyle = `rgba(0, 0, 0, ${0.7 * fade})`; ctx.fillRect(0, 0, W, H);
      draw(1.15 + 0.12 * shut + (t > chewStart ? 0.1 : 0), rand(-sh, sh), rand(-sh, sh) + shut * fw * 0.15, fade);
      if (shut > 0.6) { ctx.fillStyle = `rgba(200, 15, 25, ${0.45 * (shut - 0.6) / 0.4 * fade})`; ctx.fillRect(0, 0, W, H); }
      if (t > chewStart) {
        const k = ease((t - chewStart) / 350);
        ctx.save(); ctx.globalAlpha = k * fade; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(H * 0.14 * (1.4 - 0.4 * k))}px Creepster, cursive`;
        ctx.lineWidth = H * 0.012; ctx.strokeStyle = '#000'; ctx.fillStyle = '#e0393e';
        { const dv = MC.i18n ? MC.i18n.t('DEVOURED') : 'DEVOURED'; ctx.strokeText(dv, W / 2, H * 0.2); ctx.fillText(dv, W / 2, H * 0.2); }
        ctx.restore();
      }
    }
    // Lost in Ward 13: the streamer's face is now the patient's, stitched skull and red eyes, chewing a little.
    drawWardHead(now, p, W, H) {
      const fin = this.finaleSprite(), im = fin && fin.im;
      if (!im || !im.complete || !im.naturalWidth) return false;
      const cx = p ? p.cx : W / 2, cy = p ? (p.eyesY + p.mouthY) / 2 : H * 0.45, fw = p ? Math.max(p.w, p.h * 0.75) : H * 0.3;
      const [sx0, sy0, sx1, sy1] = fin.head; // its head in the picture
      const sw = (sx1 - sx0) * im.naturalWidth, shh = (sy1 - sy0) * im.naturalHeight, dw = fw * 1.25, dh = dw * shh / sw;
      const ctx = this.ctx, chew = Math.abs(Math.sin(now / 160)) * dh * 0.015;
      ctx.save();
      ctx.beginPath(); ctx.ellipse(cx, cy - dh * 0.08, dw * 0.5, dh * 0.56, 0, 0, TAU); ctx.clip();
      ctx.drawImage(im, sx0 * im.naturalWidth, sy0 * im.naturalHeight, sw, shh, cx - dw / 2, cy - dh * 0.58 + chew, dw, dh);
      ctx.restore();
      return true;
    }
    // The monster's head filling the screen: mouth centre (mx, my) with radii mrx/mry cut out (the streamer's face
    // shows through it), head radius s, eyes glowing brighter with `shut` (0..1, the moment of a bite).
    drawBigHead(mx, my, mrx, mry, s, shut) {
      // Never so big that the eyes leave the top of the picture.
      s = Math.min(s, Math.max(this.cv.height * 0.18, my - this.cv.height * 0.1));
      const ctx = this.ctx, hx = mx, hy = my - s * 0.45, mon = this.s.monster, K = mon === 'krampus';
      ctx.save();
      ctx.fillStyle = HEAD[mon] || HEAD.hunter;
      ctx.shadowColor = 'rgba(255, 60, 60, 0.35)'; ctx.shadowBlur = 40;
      ctx.beginPath();
      ctx.ellipse(hx, hy, s * 1.25, s * 1.35, 0, 0, TAU);
      ctx.ellipse(mx, my, Math.max(1, mrx), Math.max(1, mry), 0, 0, TAU);
      ctx.fill('evenodd');
      ctx.shadowBlur = 0;
      // Horns (Krampus: tall goat horns; Santa: his hat; Rudolf: antlers; the zombie: nothing).
      if (K) this.krampusHorns(hx, hy - s * 1.1, s * 0.8, s * 0.12);
      else if (this.headTop(hx, hy - s * 1.3, s)) {
        if (mon === 'santa' && mry > 2) { // a white beard round the mouth
          ctx.strokeStyle = SANTA_FUR; ctx.lineWidth = s * 0.3;
          ctx.beginPath(); ctx.ellipse(mx, my, mrx + s * 0.2, mry + s * 0.2, 0, 0.05 * Math.PI, 0.95 * Math.PI); ctx.stroke();
        }
      } else {
        ctx.strokeStyle = '#120d16'; ctx.lineWidth = s * 0.2; ctx.lineCap = 'round';
        for (const side of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(hx + side * s * 0.6, hy - s * 1.1);
          ctx.bezierCurveTo(hx + side * s * 1.3, hy - s * 2, hx + side * s * 2, hy - s * 1, hx + side * s * 1.5, hy - s * 0.3);
          ctx.stroke();
        }
      }
      // Krampus's tongue hangs out over the lower teeth.
      if (K && mry > 2) {
        ctx.strokeStyle = '#b01e2a'; ctx.lineWidth = Math.max(4, mrx * 0.22); ctx.lineCap = 'round';
        const sway = Math.sin(performance.now() / 300) * mrx * 0.15;
        ctx.beginPath(); ctx.moveTo(mx + mrx * 0.2, my + mry * 0.7); ctx.quadraticCurveTo(mx + mrx * 0.5 + sway, my + mry + s * 0.3, mx + mrx * 0.3 + sway * 2, my + mry + s * 0.6); ctx.stroke();
      }
      // Eyes (and Rudolf's nose).
      ctx.shadowColor = '#ff4a2a'; ctx.shadowBlur = 25 + 40 * shut;
      for (const side of [-1, 1]) { ctx.fillStyle = this.eyeColor(side); ctx.beginPath(); ctx.ellipse(hx + side * s * 0.45, hy - s * 0.55, s * 0.2, s * 0.12, side * 0.3, 0, TAU); ctx.fill(); }
      if (mon === 'rudolf') { ctx.fillStyle = '#ff3b2f'; ctx.shadowColor = '#ff1a0a'; ctx.shadowBlur = 50; ctx.beginPath(); ctx.arc(hx, hy - s * 0.25, s * 0.17, 0, TAU); ctx.fill(); }
      ctx.shadowBlur = 0; ctx.fillStyle = '#120d16';
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(hx + side * s * 0.45, hy - s * 0.55, s * 0.035, s * 0.1, 0, 0, TAU); ctx.fill(); }
      // Teeth round the mouth: upper row points down, lower row points up.
      if (mry > 2) {
        ctx.fillStyle = '#efe6d2'; ctx.strokeStyle = 'rgba(60, 20, 20, 0.6)'; ctx.lineWidth = 1.5;
        const n = 9, tl = Math.max(mrx * 0.28, 6);
        for (const dir of [-1, 1]) {
          for (let i = 0; i < n; i++) {
            const ang = Math.PI * (0.12 + (0.76 * i) / (n - 1));
            const ex = mx - Math.cos(ang) * mrx, ey = my + dir * Math.sin(ang) * mry;
            const half = (mrx * 1.5) / n;
            ctx.beginPath();
            ctx.moveTo(ex - half, ey - dir * 2); ctx.lineTo(ex + half, ey - dir * 2);
            ctx.lineTo(ex, ey - dir * tl * (0.6 + 0.4 * Math.sin(ang)));
            ctx.closePath(); ctx.fill(); ctx.stroke();
          }
        }
      }
      ctx.restore();
    }

    // End of a lost round: the monster's head where the streamer's head was.
    drawMonsterHead(now, face, W, H) {
      const p = this.facePoints(face, W, H);
      if ((this.s.monster === 'patient' || this.s.monster === 'crawler') && this.drawWardHead(now, p, W, H)) return;
      const cx = p ? p.cx : W / 2, cy = p ? (p.eyesY + p.mouthY) / 2 : H * 0.45;
      const s = p ? Math.max(p.w, p.h * 0.8) * 0.75 : H * 0.25; // head radius
      const ctx = this.ctx, chew = Math.abs(Math.sin(now / 160)) * s * 0.06, mon = this.s.monster, K = mon === 'krampus';
      ctx.save();
      ctx.fillStyle = ctx.strokeStyle = mon === 'hunter' || mon === 'void' ? '#13101a' : HEAD[mon] || '#13101a';
      ctx.shadowColor = 'rgba(255, 205, 120, 0.45)'; ctx.shadowBlur = 25;
      // horns (Krampus: tall goat horns; Santa, Rudolf, the zombie: their own)
      const top = mon === 'santa' || mon === 'rudolf' || mon === 'zombie' || mon === 'patient' || mon === 'crawler';
      if (K) this.krampusHorns(cx, cy - s * 0.8, s * 0.6, s * 0.1);
      else if (top) { /* after the head, so the hat sits on it */ } else {
        ctx.lineWidth = s * 0.16; ctx.lineCap = 'round';
        for (const side of [-1, 1]) {
          ctx.beginPath();
          ctx.moveTo(cx + side * s * 0.45, cy - s * 0.75);
          ctx.bezierCurveTo(cx + side * s * 1.1, cy - s * 1.6, cx + side * s * 1.75, cy - s * 0.7, cx + side * s * 1.25, cy - s * 0.05);
          ctx.stroke();
        }
      }
      // head
      ctx.beginPath(); ctx.ellipse(cx, cy, s * 0.95, s * 1.1, 0, 0, TAU); ctx.fill();
      const my = cy + s * 0.4;
      if (top) {
        ctx.save(); ctx.shadowBlur = 0; this.headTop(cx, cy - s * 1.05, s * 0.8); ctx.restore();
        if (mon === 'santa') { ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = SANTA_FUR; ctx.beginPath(); ctx.ellipse(cx, my + s * 0.3, s * 0.75, s * 0.55, 0, 0, TAU); ctx.fill(); ctx.restore(); }
      }
      // eyes (and Rudolf's nose)
      ctx.shadowColor = '#ffcf3a'; ctx.shadowBlur = 30;
      for (const side of [-1, 1]) { ctx.fillStyle = this.eyeColor(side); ctx.beginPath(); ctx.ellipse(cx + side * s * 0.38, cy - s * 0.25, s * 0.17, s * 0.11, side * 0.25, 0, TAU); ctx.fill(); }
      if (mon === 'rudolf') { ctx.fillStyle = '#ff3b2f'; ctx.shadowColor = '#ff1a0a'; ctx.shadowBlur = 40; ctx.beginPath(); ctx.arc(cx, cy + s * 0.05, s * 0.16, 0, TAU); ctx.fill(); }
      ctx.shadowBlur = 0; ctx.fillStyle = '#13101a';
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + side * s * 0.38, cy - s * 0.25, s * 0.03, s * 0.09, 0, 0, TAU); ctx.fill(); }
      // chewing mouth with teeth
      ctx.fillStyle = '#3a0a10';
      ctx.beginPath(); ctx.ellipse(cx, my, s * 0.55, s * 0.18 + chew, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#efe6d2';
      for (let i = -4; i <= 4; i++) {
        const tx = cx + i * s * 0.11;
        ctx.beginPath(); ctx.moveTo(tx - s * 0.05, my - s * 0.14 - chew); ctx.lineTo(tx + s * 0.05, my - s * 0.14 - chew); ctx.lineTo(tx, my - s * 0.02); ctx.fill();
        ctx.beginPath(); ctx.moveTo(tx - s * 0.05, my + s * 0.14 + chew); ctx.lineTo(tx + s * 0.05, my + s * 0.14 + chew); ctx.lineTo(tx, my + s * 0.02); ctx.fill();
      }
      if (K) { // the tongue lolling out of the corner of the mouth
        const sway = Math.sin(now / 350) * s * 0.06;
        ctx.strokeStyle = '#b01e2a'; ctx.lineWidth = s * 0.12; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(cx + s * 0.25, my + s * 0.1); ctx.quadraticCurveTo(cx + s * 0.45 + sway, my + s * 0.5, cx + s * 0.3 + sway * 2, my + s * 0.85); ctx.stroke();
      }
      ctx.restore();
    }

    // Last half minute: the edges pulse red like a heartbeat, faster as the end gets closer.
    drawHeartbeat(now, W, H) {
      const bpm = 70 + 80 * this.intensity;
      const t = (now / (60000 / bpm)) % 1; // 0..1 within one beat
      const beat = Math.max(Math.exp(-((t - 0.05) ** 2) / 0.002), 0.6 * Math.exp(-((t - 0.25) ** 2) / 0.002)); // lub-dub
      if (beat > 0.5 && !this.lastBeat) MC.sfx.heartbeat((0.25 + 0.35 * this.intensity) * (t < 0.15 ? 1 : 0.55), t >= 0.15); // the "dub" is softer
      this.lastBeat = beat > 0.5;
      const ctx = this.ctx;
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.7);
      g.addColorStop(0, 'rgba(160, 0, 0, 0)');
      g.addColorStop(1, `rgba(160, 0, 0, ${(0.15 + 0.35 * this.intensity) * beat})`);
      ctx.save(); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); ctx.restore();
    }

    // Curses made visible: a red light on the eyes (don't blink) and / or the mouth (don't smile),
    // the monster's ears at the edges (silence; they grow with noise), frost around the frame (freeze).
    drawCurses(now, W, H, face) {
      if (!this.curses.length) return;
      const ctx = this.ctx, has = (t) => this.curses.find((c) => c.type === t);
      const p = this.facePoints(face, W, H);
      ctx.save();
      // A very faint red glow on what the streamer must keep still: the eyes (don't blink), the mouth (don't
      // smile), the ears (not a sound); Freeze, all three. Barely there: a hint, nothing in the way.
      if (p) {
        const parts = face.parts, pt = (q) => this.toCanvas(q, W, H);
        const eyes = parts ? parts.eyes.map(pt) : [-1, 1].map((d) => ({ x: p.cx + d * p.w * 0.2, y: p.eyesY }));
        const mouth = parts ? pt(parts.mouth) : { x: p.cx, y: p.mouthY };
        const ears = parts && parts.ears ? parts.ears.map(pt) : [-1, 1].map((d) => ({ x: p.cx + d * p.w * 0.5, y: p.eyesY + p.h * 0.08 }));
        const freeze = has('move'), spots = [];
        const add = (c, list, r) => { if (c) list.forEach((q) => spots.push({ q, r, on: c.on })); };
        add(has('blink') || freeze, eyes, p.w * 0.13);
        add(has('smile') || freeze, [mouth], p.w * 0.2);
        add(has('sound') || freeze, ears, p.w * 0.12);
        const pulse = 0.75 + 0.25 * Math.sin(now / 260);
        ctx.globalCompositeOperation = 'lighter';
        for (const { q, r, on } of spots) {
          const a = (on ? 0.16 : 0.08) * pulse, g = ctx.createRadialGradient(q.x, q.y, 0, q.x, q.y, r);
          g.addColorStop(0, `rgba(255, 50, 40, ${a})`); g.addColorStop(1, 'rgba(255, 50, 40, 0)');
          ctx.fillStyle = g; ctx.fillRect(q.x - r, q.y - r, r * 2, r * 2);
        }
        ctx.globalCompositeOperation = 'source-over';
      }
      const frost = has('move');
      if (frost) {
        // Frost creeping in from the edges.
        const a = frost.on ? 0.3 : 0.15;
        const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, W * 0.68);
        g.addColorStop(0, 'rgba(170, 220, 255, 0)'); g.addColorStop(1, `rgba(170, 220, 255, ${a})`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
        ctx.strokeStyle = `rgba(220, 245, 255, ${a})`; ctx.lineWidth = 2; ctx.shadowBlur = 0;
        for (let i = 0; i < 14; i++) {
          // Fixed crystals along the edges (seeded by index so they don't jump around).
          const t = i / 14, ex = i % 2 ? t * W : (i % 4 < 2 ? 12 : W - 12), ey = i % 2 ? (i % 4 < 2 ? 12 : H - 12) : t * H;
          for (let r = 0; r < 3; r++) { const ang = (r * Math.PI) / 3; ctx.beginPath(); ctx.moveTo(ex - Math.cos(ang) * 14, ey - Math.sin(ang) * 14); ctx.lineTo(ex + Math.cos(ang) * 14, ey + Math.sin(ang) * 14); ctx.stroke(); }
        }
      }
      ctx.restore();
    }

    // One pointed monster ear at the edge of the frame, opening towards the middle.
    drawEar(x, y, size, side, loud) {
      const ctx = this.ctx, d = -side; // points inwards
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(d, 1);
      ctx.fillStyle = '#1a1420';
      ctx.shadowColor = loud > 0.6 ? 'rgba(255, 60, 60, 0.9)' : 'rgba(255, 205, 120, 0.5)';
      ctx.shadowBlur = 20 + 30 * loud;
      ctx.beginPath();
      ctx.moveTo(-size * 0.1, -size * 0.9);
      ctx.quadraticCurveTo(size * 0.95, -size * 1.2, size * 0.75, -size * 0.1);
      ctx.quadraticCurveTo(size * 0.6, size * 0.6, size * 0.15, size * 0.95);
      ctx.lineTo(-size * 0.1, size * 0.9);
      ctx.closePath(); ctx.fill();
      // inner ear
      ctx.shadowBlur = 0;
      ctx.fillStyle = loud > 0.6 ? 'rgba(200, 40, 50, 0.85)' : 'rgba(120, 50, 70, 0.8)';
      ctx.beginPath();
      ctx.moveTo(size * 0.02, -size * 0.6);
      ctx.quadraticCurveTo(size * 0.65, -size * 0.8, size * 0.5, -size * 0.1);
      ctx.quadraticCurveTo(size * 0.4, size * 0.4, size * 0.1, size * 0.6);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    drawDarkness(now, W, H, face) {
      const d = this.dark;
      if (d.width !== W) { d.width = W; d.height = H; }
      const c = d.getContext('2d');
      c.globalCompositeOperation = 'source-over';
      c.clearRect(0, 0, W, H);
      // Dark, but not black: the streamer stays a faint silhouette for viewers.
      c.fillStyle = `rgba(3, 5, 10, ${this.s.darkness})`;
      c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'destination-out';

      // The scene's own light (a bulb, the moon, a flickering tube) keeps a patch of the room visible.
      const sl = this.sceneLight(now);
      if (sl) {
        const g = c.createRadialGradient(sl.x * W, sl.y * H, 0, sl.x * W, sl.y * H, sl.r * W);
        g.addColorStop(0, `rgba(0,0,0,${sl.a})`); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
      }

      // The beams: soft light, not a cut-out cone (drawn small and blurred, then stretched over the dark).
      for (const beam of this.beams()) {
        if (beam.gaze) { // a monster's stare: a faint trail from its eyes and a dim patch where it looks
          c.drawImage(this.beamLight(beam, W, H, '0,0,0', [[0.6, 0.12]]), 0, 0, W, H);
          const g = this.gazeSpot(beam, W, H), sp = c.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
          sp.addColorStop(0, `rgba(0,0,0,${Math.min(0.85, 0.55 * (beam.strength || 1))})`); sp.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = sp; c.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
          continue;
        }
        c.drawImage(this.beamLight(beam, W, H, '0,0,0', [[1.5, 0.3], [1.1, 0.6], [0.75, 0.9]]), 0, 0, W, H);
      }
      if (this.phase === 'warn' && !this.isVoid() && this.s.monster !== 'patient' && this.s.monster !== 'crawler') {
        // A faint glow on the side the monster is coming from.
        const pulse = 0.12 + 0.1 * Math.sin(now / 120);
        const gx = this.dir > 0 ? 0 : W;
        const g = c.createRadialGradient(gx, H * 0.2, 0, gx, H * 0.2, W * 0.35);
        g.addColorStop(0, `rgba(0,0,0,${pulse})`); g.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
      }
      // Cursed eyes / mouth a little less dark, so viewers can just see them (a hint, not a spotlight).
      const pts = this.facePoints(face, W, H);
      if (pts) {
        for (const [type, y, rx, ry] of [['blink', pts.eyesY, pts.w * 0.42, pts.h * 0.12], ['smile', pts.mouthY, pts.w * 0.28, pts.h * 0.1]]) {
          if (!this.curses.some((x) => x.type === type)) continue;
          // An oval glow that fades out all the way to its edge (squashed circle: no hard top or bottom line).
          const g = c.createRadialGradient(0, 0, 0, 0, 0, rx * 1.2);
          g.addColorStop(0, 'rgba(0,0,0,0.22)'); g.addColorStop(0.6, 'rgba(0,0,0,0.1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
          c.save(); c.translate(pts.cx, y); c.scale(1, (ry * 1.6) / (rx * 1.2));
          c.fillStyle = g; c.beginPath(); c.arc(0, 0, rx * 1.2, 0, TAU); c.fill();
          c.restore();
        }
      }
      if (this.phase === 'stare') {
        const g = c.createRadialGradient(W / 2, H / 2, H * 0.1, W / 2, H / 2, W * 0.7);
        g.addColorStop(0, 'rgba(0,0,0,0.92)'); g.addColorStop(1, 'rgba(0,0,0,0.55)');
        c.fillStyle = g; c.fillRect(0, 0, W, H);
      }
      this.ctx.drawImage(d, 0, 0);

      // Warm tint where the light falls.
      for (const beam of this.beams()) {
        const ctx = this.ctx, tint = beam.tint || '255,214,140';
        const a = tint === '255,214,140' ? 0.22 : 0.26; // a coloured light (Rudolf's nose, red eyes) shows a bit more
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        if (beam.gaze) { // a red cast where the stare lands
          const g = this.gazeSpot(beam, W, H), sp = ctx.createRadialGradient(g.x, g.y, 0, g.x, g.y, g.r);
          sp.addColorStop(0, `rgba(${tint},${0.2 * (beam.strength || 1)})`); sp.addColorStop(1, `rgba(${tint},0)`);
          ctx.fillStyle = sp; ctx.fillRect(g.x - g.r, g.y - g.r, g.r * 2, g.r * 2);
          ctx.restore(); continue;
        }
        ctx.drawImage(this.beamLight(beam, W, H, tint, [[1.2, a * 0.5], [0.8, a]]), 0, 0, W, H);
        ctx.restore();
      }
    }
    // Where a stare lands: as far along its direction as the streamer's face (px), and how big the patch is.
    gazeSpot(beam, W, H) {
      const ox = beam.ox * W, oy = beam.oy * H, b = this.screenBox(this.lastFace || {});
      const d = b ? Math.hypot((b.x + b.w / 2) * W - ox, (b.y + b.h / 2) * H - oy) : H * 0.45;
      return { x: ox + Math.sin(beam.angle) * d, y: oy + Math.cos(beam.angle) * d, r: W * 0.15 };
    }
    // One beam as soft light: cones of `color` (layers [width, alpha]) fading with distance, drawn at a quarter of
    // the size and blurred, so the edges fade out like a real torch. Returns a small canvas to stretch over W x H.
    beamLight(beam, W, H, color, layers) {
      const k = 4, bw = Math.ceil(W / k), bh = Math.ceil(H / k);
      const cv = (this.beamCvs = this.beamCvs || {})[color] || (this.beamCvs[color] = document.createElement('canvas'));
      if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
      const c = cv.getContext('2d');
      c.clearRect(0, 0, bw, bh);
      const { ox, oy, angle, half } = beam, x = ox * bw, y = oy * bh, len = bh * 1.6;
      c.save();
      c.filter = `blur(${Math.max(2, Math.round(bw * 0.014))}px)`;
      for (const [w, a] of layers) {
        const g = c.createRadialGradient(x, y, 0, x, y, len);
        g.addColorStop(0, `rgba(${color},${a})`); g.addColorStop(0.45, `rgba(${color},${a * 0.75})`); g.addColorStop(1, `rgba(${color},0)`);
        c.fillStyle = g;
        c.beginPath(); c.moveTo(x, y);
        c.lineTo(x + Math.sin(angle - half * w) * len, y + Math.cos(angle - half * w) * len);
        c.lineTo(x + Math.sin(angle + half * w) * len, y + Math.cos(angle + half * w) * len);
        c.closePath(); c.fill();
      }
      c.restore();
      return cv;
    }

    // Lights of the scene that show through the dark (drawn after it): the furnace, eyes in the dark, a lit window.
    drawSceneGlow(now, W, H) {
      const L = this.sceneLayer, scene = this.s.scene;
      if (scene === 'ward13') return this.drawWardGlow(now, W, H);
      if (scene === 'basement' && this.drawCellarGlow) return this.drawCellarGlow(now, W, H);
      if (!L || L.key !== scene + W) return;
      const ctx = this.ctx, u = W / 1200;
      const eyes = (x, y, gap, color, r = 3.2) => {
        ctx.fillStyle = ctx.shadowColor = color; ctx.shadowBlur = 12;
        for (const d of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + d * gap, y, r * u, r * 0.7 * u, 0, 0, TAU); ctx.fill(); }
      };
      ctx.save();
      if (scene === 'basement' && L.grate) {
        const [gx, gy, gw, gh] = L.grate, f = 0.6 + 0.25 * Math.sin(now / 130) + 0.15 * Math.sin(now / 47);
        const g = ctx.createLinearGradient(0, gy, 0, gy + gh);
        g.addColorStop(0, 'rgba(255, 120, 30, ' + (0.5 * f) + ')'); g.addColorStop(1, 'rgba(255, 60, 10, ' + (0.8 * f) + ')');
        ctx.fillStyle = g; ctx.fillRect(gx, gy, gw, gh);
        ctx.fillStyle = 'rgba(20, 10, 5, 0.9)'; for (let i = 1; i < 6; i++) ctx.fillRect(gx + (gw * i) / 6 - 2, gy, 4, gh); // the bars
        const glow = ctx.createRadialGradient(gx + gw / 2, gy + gh, 0, gx + gw / 2, gy + gh, W * 0.14);
        glow.addColorStop(0, 'rgba(255, 110, 30, ' + (0.22 * f) + ')'); glow.addColorStop(1, 'rgba(255, 110, 30, 0)');
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = glow; ctx.fillRect(gx - W * 0.14, gy - W * 0.1, gw + W * 0.28, W * 0.24);
        ctx.globalCompositeOperation = 'source-over';
        // a rat watching from the dark under the stairs, now and then
        const r = (now % 9000) / 9000;
        if (r > 0.6 && r < 0.85 && !((now % 2600) < 120)) { ctx.globalAlpha = Math.min(1, (r - 0.6) * 20, (0.85 - r) * 20); eyes(L.rat[0], L.rat[1], 5 * u, '#ff3020', 2.4); }
      }
      if (scene === 'winter' && L.lights) { // the string lights on the trees glow through the dark too
        const COLORS = ['#ff3b3b', '#3bff7a', '#ffd23b', '#5ab4ff'];
        L.lights.forEach(([lx, ly], i) => {
          const on = i === 5 ? this.flicker(now) === 1 && Math.sin(now / 90) > -0.2 : Math.sin(now / 600 + i * 2.1) > -0.4;
          if (!on) return;
          ctx.globalAlpha = 0.85; ctx.fillStyle = ctx.shadowColor = COLORS[i % COLORS.length]; ctx.shadowBlur = 12;
          ctx.beginPath(); ctx.arc(lx, ly, 3.5, 0, TAU); ctx.fill();
        });
        ctx.globalAlpha = 1;
      }
      if (scene === 'winter' && L.eyes) { // the reindeer's red eyes, blinking out of step
        L.eyes.forEach(([ex, ey], i) => { if ((now / 1000 + i * 1.7) % 4.3 >= 0.12) { ctx.globalAlpha = 0.7; ctx.fillStyle = ctx.shadowColor = '#ff2a1a'; ctx.shadowBlur = 10; ctx.beginPath(); ctx.ellipse(ex, ey, 3.2 * u, 2 * u, -0.25, 0, TAU); ctx.fill(); } });
        ctx.globalAlpha = 1;
      }
      if (scene === 'forest' && L.owl) {
        const blink = (now % 5200) < 140;
        if (!blink) eyes(L.owl[0], L.owl[1], 5.5 * u, '#ffcc33', 3.4);
      }
      if (scene === 'hospital' && L.window) {
        const f = this.flicker(now);
        const poly = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); };
        // The corridor's light through the gap of the door and its little window, spilling onto the floor.
        ctx.fillStyle = 'rgba(200, 255, 225, ' + (0.4 * f) + ')';
        poly(L.doorGap); ctx.fill(); poly(L.window); ctx.fill();
        const [g0, g1] = [L.doorGap[0], L.doorGap[1]];
        const spill = ctx.createLinearGradient(g0[0], g0[1], g1[0] + W * 0.12, g1[1]);
        spill.addColorStop(0, 'rgba(200, 255, 225, ' + (0.16 * f) + ')'); spill.addColorStop(1, 'rgba(200, 255, 225, 0)');
        ctx.fillStyle = spill;
        ctx.beginPath(); ctx.moveTo(g0[0], g0[1]); ctx.lineTo(g1[0], g1[1]); ctx.lineTo(g1[0] + W * 0.16, H); ctx.lineTo(g0[0] + W * 0.03, H); ctx.closePath(); ctx.fill();
        const box = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]; };
        // Now and then a figure walks past the door's window...
        const t = (now % 16000) / 16000;
        if (t < 0.12) {
          const [wx, wy, ww, wh] = box(L.window), k = t / 0.12, px = wx - ww * 0.5 + ww * 2 * k;
          ctx.save(); poly(L.window); ctx.clip();
          ctx.fillStyle = 'rgba(5, 10, 8, 0.95)';
          ctx.beginPath(); ctx.arc(px, wy + wh * 0.45, ww * 0.25, 0, TAU); ctx.fill();
          ctx.fillRect(px - ww * 0.35, wy + wh * 0.7, ww * 0.7, wh * 0.4);
          ctx.restore();
        }
        // ...and now and then something stands in the gap of the door, watching, then steps back.
        const s = (now % 31000) / 1000;
        if (s > 20 && s < 24.5) {
          const [gx, gy, gw, gh] = box(L.doorGap), a = Math.min(1, (s - 20) * 2, (24.5 - s) * 2);
          ctx.save(); poly(L.doorGap); ctx.clip(); ctx.globalAlpha = a;
          ctx.fillStyle = 'rgba(4, 8, 6, 0.97)';
          const cx = gx + gw * 0.5;
          ctx.beginPath(); ctx.ellipse(cx, gy + gh * 0.2, gw * 0.42, gh * 0.075, 0, 0, TAU); ctx.fill();
          ctx.fillRect(cx - gw * 0.5, gy + gh * 0.27, gw, gh);
          ctx.restore();
          ctx.save(); ctx.globalAlpha = a; eyes(cx, gy + gh * 0.2, gw * 0.13, '#ff3020', 2.4); ctx.restore();
        }
        // The monster patient opens its eyes now and then, and watches.
        const e = (now % 11000) / 1000;
        if (L.patient && e > 6 && e < 8.2 && !((now % 2300) < 110)) eyes(L.patient[0], L.patient[1], 6 * u, '#d8ff3a', 2.6);
        this.drawHeartLine(now);
        this.drawCurtainHand(now, W, H, true);
        this.drawAmbulance(now, W, H, 0.26);
        ctx.shadowBlur = 0; ctx.globalAlpha = 1;
        // sparks from the failing tube light when it flickers
        if (f < 1) {
          ctx.fillStyle = '#e8ffd0'; ctx.shadowColor = '#c8ffb0'; ctx.shadowBlur = 8;
          for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(W * (0.4 + Math.random() * 0.2), H * (0.03 + Math.random() * 0.08), 1.6, 0, TAU); ctx.fill(); }
        }
      }
      ctx.restore();
    }

    // Hospital: the heart monitor's green line sweeping across, with a beat about once a second.
    drawHeartLine(now) {
      const L = this.sceneLayer;
      if (!L || !L.monitor) return;
      const ctx = this.ctx, [x0, y0, mw, mh] = L.monitor, mid = y0 + mh * 0.55;
      const head = ((now / 1600) % 1) * mw;
      ctx.save();
      ctx.beginPath(); ctx.rect(x0, y0, mw, mh); ctx.clip();
      ctx.fillStyle = 'rgba(0, 30, 15, 0.9)'; ctx.fillRect(x0, y0, mw, mh);
      ctx.strokeStyle = '#3dff8a'; ctx.lineWidth = 2; ctx.shadowColor = '#3dff8a'; ctx.shadowBlur = 8;
      ctx.beginPath();
      for (let px = 0; px <= mw; px += 2) {
        const ph = (px / mw) * 2 % 1; // two beats across the screen
        const beat = ph > 0.42 && ph < 0.5 ? Math.sin(((ph - 0.42) / 0.08) * TAU) * (ph < 0.46 ? 1 : 0.4) : 0;
        const y = mid - beat * mh * 0.42;
        px ? ctx.lineTo(x0 + px, y) : ctx.moveTo(x0 + px, y);
      }
      ctx.globalAlpha = 0.9; ctx.stroke();
      ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(0, 20, 10, 1)'; ctx.fillRect(x0 + head, y0, mw * 0.12, mh); // the gap ahead of the sweep
      ctx.restore();
    }
    // Hospital: every 45 s an ambulance pulls up outside for 8 s. Returns 0..1 through its visit, -1 when there is none.
    ambulance(now) { const t = (now + 15000) % 45000; return t < 8000 ? t / 8000 : -1; }
    // Its red and blue lights flash through the window and wash over the room (`strength`: how far).
    drawAmbulance(now, W, H, strength) {
      const k = this.ambulance(now), L = this.s.scene === 'ward13' ? this.wardLayout(W, H) : this.sceneLayer;
      if (k < 0 || !L || !L.sky) return;
      const [wx, wy, ww, wh] = L.sky, ctx = this.ctx;
      const env = Math.sin(Math.PI * k), p = (now % 640) / 640, red = p < 0.5, q = (p % 0.5) / 0.5;
      if (!(q < 0.24 || (q > 0.4 && q < 0.64))) return; // two quick flashes per colour
      const col = red ? '255, 35, 35' : '50, 110, 255';
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = `rgba(${col}, ${0.6 * env})`; ctx.fillRect(wx, wy + wh * 0.45, ww, wh * 0.55);
      ctx.fillStyle = `rgba(${col}, ${0.3 * env})`; ctx.fillRect(wx, wy, ww, wh * 0.45); // through the blinds
      const cx = wx + ww * (red ? 0.3 : 0.7), cy = wy + wh * 0.6;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, W * 0.6);
      g.addColorStop(0, `rgba(${col}, ${strength * env})`); g.addColorStop(1, `rgba(${col}, 0)`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
    // Hospital: now and then a hand presses on the ward curtain from behind (lit from the bed behind it) and slides down.
    drawCurtainHand(now, W, H, glow) {
      const L = this.sceneLayer;
      if (!L || !L.curtain) return;
      const t = (now % 23000) / 1000;
      if (t < 15 || t > 20) return;
      const k = (t - 15) / 5, a = Math.min(1, k * 6, (1 - k) * 4), ctx = this.ctx, u = W / 1200;
      const x = W * 0.885, y = H * (0.7 + 0.1 * Math.max(0, k - 0.35));
      ctx.save();
      if (glow) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, 90 * u);
        g.addColorStop(0, `rgba(150, 255, 200, ${0.1 * a})`); g.addColorStop(1, 'rgba(150, 255, 200, 0)');
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(x - 130 * u, y - 130 * u, 260 * u, 260 * u);
        ctx.globalCompositeOperation = 'source-over';
      }
      ctx.globalAlpha = a * (glow ? 0.85 : 0.6); ctx.fillStyle = 'rgba(5, 10, 8, 1)';
      ctx.beginPath(); ctx.ellipse(x, y, 20 * u, 24 * u, 0, 0, TAU); ctx.fill();
      for (let i = 0; i < 4; i++) {
        const fx = x - 15 * u + i * 10 * u, fy = y - 36 * u - (i === 1 || i === 2 ? 6 * u : 0);
        ctx.beginPath(); ctx.ellipse(fx, fy, 4.5 * u, 17 * u, -0.15 + i * 0.1, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.moveTo(fx - 3 * u, fy - 14 * u); ctx.lineTo(fx + (i - 1.5) * 2 * u, fy - 28 * u); ctx.lineTo(fx + 3 * u, fy - 14 * u); ctx.fill(); // claw
      }
      ctx.beginPath(); ctx.ellipse(x + 24 * u, y - 2 * u, 5 * u, 13 * u, 0.9, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // ---------- Ward 13: a photo scene behind the streamer ----------
    // The room is a painted picture (src/scenes/ward13). The streamer is cut out of the camera (MC.segment) and sits
    // in front of it; the beds and the stretcher are in the picture, so they are BEHIND the streamer.
    // Rats, the grab from behind and the lights are drawn on top, in front of the streamer.
    // The monster: the patient in the left bed sits up and glares with its red eyes, or two orderlies wheel a
    // strapped monster out of the door and across the back of the ward, its eyes sweeping the room. The one they
    // bring in is put in the empty bed on the right, and from then on it can sit up and glare too.
    photos(scene) {
      const P = PHOTO[scene];
      if (!P.img) {
        P.img = {};
        for (const f of P.files) { const im = new Image(); im.onerror = () => {}; im.src = P.dir + f; P.img[f.split('.')[0]] = im; }
      }
      return P.img;
    }
    // Where everything in the ward goes, in canvas pixels. Sprite numbers are fractions of their own picture:
    // `box` = the drawn part (left, top, right, bottom), `eye` = the middle between its eyes.
    wardLayout(W, H) {
      if (this.wardL && this.wardL.W === W) return this.wardL;
      const fit = (spr, x0, x1, bottom) => { // the drawn part spans x0..x1 (canvas px) and stands on `bottom`
        const iw = (x1 - x0) / (spr.box[2] - spr.box[0]), ih = iw * spr.ar;
        return { x: x0 - spr.box[0] * iw, y: bottom - spr.box[3] * ih, w: iw, h: ih };
      };
      const eye = (r, spr, mirror) => ({ x: mirror != null ? 2 * mirror - (r.x + spr.eye[0] * r.w) : r.x + spr.eye[0] * r.w, y: r.y + spr.eye[1] * r.h });
      // The two beds: the patient's on the left, and the empty one on the right (drawn mirrored, head to the right).
      const beds = [[-0.04 * W, 0.3 * W, 0.835 * H, null], [0.865 * W, 1.06 * W, 0.715 * H, 0.9625 * W]].map(([x0, x1, bottom, mirror]) => {
        const lie = fit(WARD.bedLying, x0, x1, bottom), sit = fit(WARD.bedSitting, x0, x1, bottom);
        return { lie, sit, mirror, span: [x0, x1], lieEye: eye(lie, WARD.bedLying, mirror), sitEye: eye(sit, WARD.bedSitting, mirror), size: (x1 - x0) / W };
      });
      const ch = (0.29 * H) / (WARD.stretcher.box[3] - WARD.stretcher.box[1]); // the orderlies are this tall
      this.wardL = {
        W, beds,
        cart: { h: ch, w: ch / WARD.stretcher.ar, floor: 0.62 * H },
        door: [0.247 * W, 0.293 * H, 0.095 * W, 0.322 * H], // the open doorway to the corridor
        curtain: 0.755 * W, curtainEnd: 0.875 * W, // the stretcher goes behind the ward curtain here
        sky: [0.885 * W, 0.14 * H, 0.115 * W, 0.31 * H], // the window (the ambulance's lights)
        tube: [0.36 * W, 0, 0.32 * W, 0.13 * H], monitor: [0.07 * W, 0.4 * H, 0.1 * W, 0.11 * H], iv: [0.13 * W, 0.27 * H, 0.04 * W, 0.12 * H],
      };
      return this.wardL;
    }
    // Is this point of the canvas (px) covered by the streamer? Then what is there is behind them: it can't see out.
    hiddenAt(x, y, W, H) {
      const c = this.crop, m = MC.segment;
      if (m && m.at && c && this.video && this.video.srcObject) {
        const a = m.at(c.sx + (1 - x / W) * c.sw, c.sy + (y / H) * c.sh);
        if (a != null) return a > 0.5;
      }
      const b = this.screenBox(this.lastFace || {}); // no cut-out yet: the face and below it
      return !!b && x > (b.x - b.w * 0.3) * W && x < (b.x + b.w * 1.3) * W && y > b.y * H;
    }

    makeWardPlan(hunting) {
      const k = this.intensity || 0, W = this.cv.width, H = this.cv.height, beds = this.ward.beds;
      const feasting = (i) => this.feast && this.feast.bed === i, locked = this.nowT < this.shieldUntil;
      // A viewer's hunt: their own patient walks out at the streamer.
      if (hunting && this.walkerReady()) return this.makeWalker(locked);
      const full = beds.map((b, i) => i).filter((i) => beds[i].in && !feasting(i));
      const empty = beds.map((b, i) => i).filter((i) => !beds[i].in && !feasting(i));
      // Orderlies come only for an empty bed (less often on a hunt, when someone can sit up instead).
      if (empty.length && !this.cart && !locked && (!full.length || Math.random() < (hunting ? 0.35 : 0.8))) {
        const bed = empty[Math.floor(Math.random() * empty.length)];
        this.cart = this.makeCart(bed, this.nowT);
        const legs = this.cart.legs, upTo = legs.findIndex((l) => l.drop) + 1;
        return { trick: 'deliver', dur: legs.slice(0, upTo).reduce((a, l) => a + l.dur, 0), hunting, g0: 0.03, g1: 0.99 };
      }
      if (!full.length) return { trick: 'none', dur: 600 };
      // A patient sits up (0.4 s), glares, lies back (0.5 s). Late in the round twice; any of them, at random.
      const rises = [];
      let t = 300;
      for (let i = 0; i < (k > 0.7 ? 2 : 1); i++) {
        const glare = rand(1500, 2400) * (1 - 0.3 * k) + (hunting ? 500 : 0);
        rises.push({ t0: t, glare, bed: full[Math.floor(Math.random() * full.length)] });
        t += 400 + glare + 500 + rand(700, 1400);
      }
      return { trick: 'bed', rises, dur: t };
    }
    walkerReady() { const img = this.photos('ward13'), ok = (im) => im && im.complete && im.naturalWidth; return ok(img['walker-1']) && ok(img['walker-2']) && ok(img['walker-3']); }
    // The viewer's patient: out of the door (or, the door locked, from behind the curtain), a broken walk towards
    // the camera to one side of the streamer, then it lunges at them. [x, floor line, height] as fractions.
    makeWalker(locked) {
      const k = this.intensity || 0, walk = rand(5200, 6400) * (1 - 0.2 * k), lunge = 1400, out = 600;
      const from = locked ? [0.82, 0.68, 0.34] : [0.295, 0.615, 0.3], to = [Math.random() < 0.5 ? 0.25 : 0.75, 1.03, 0.98];
      return { trick: 'walker', walk, lunge, out, from, to, by: this.by, dur: walk + lunge + out };
    }
    // Where the walker is at time t of its plan: { x, fl, h (px), frame 0..2, alpha, lunge }.
    walkerNow(P, t, W, H) {
      if (t < 0 || t > P.dur) return null;
      const p = Math.min(1, t / P.walk), q = p ** 1.7; // slow far away, closing in fast
      let frame = Math.floor(t / 420) % 2, h = lerp(P.from[2], P.to[2], q), alpha = 1, lunge = 0;
      if (t > P.walk) { frame = 2; lunge = Math.min(1, (t - P.walk) / 250); h *= 1 + 0.08 * lunge; }
      if (t > P.walk + P.lunge) alpha = Math.max(0, 1 - (t - P.walk - P.lunge) / P.out);
      const A = WARD.walker, ih = (h * H) / (A.bottom - A.top), iw = ih / A.ar;
      const x = lerp(P.from[0], P.to[0], q) * W, fl = lerp(P.from[1], P.to[1], q) * H;
      const jx = frame === 2 ? Math.sin(t / 30) * 3 : 0;
      const r = { x: x - A.cx[frame] * iw + jx, y: fl - A.bottom * ih, w: iw, h: ih };
      return { ...r, fl: fl / H, frame, alpha, lunge, eye: { x: r.x + A.eye[frame][0] * iw, y: r.y + A.eye[frame][1] * ih }, head: { x: r.x + A.eye[frame][0] * iw, y: r.y + A.top * ih } };
    }
    // The lockdown (the streamer is chained = safe): the door slams shut with a chain, the patients are strapped
    // down and only strain at the straps. 0..1, in and out.
    lockK(now) {
      if (now < this.shieldUntil) return Math.min(1, (now - (this.lockAt || now)) / 250);
      return Math.max(0, 1 - (now - (this.unlockAt || 0)) / 400);
    }
    // The orderlies' trip to an empty bed, as legs of { dur, cx0, cx1, f (facing), fl0/fl1 (floor line, fraction
    // of H), sc0/sc1 (size), stare, drop, empty }: roll out of the door and STOP in the doorway while the strapped
    // monster stares at the streamer, roll on to the bed, put the patient in, go away. cx = the stretcher's middle.
    makeCart(bed, now) {
      const k = this.intensity || 0, stare = rand(2200, 3000) * (1 - 0.2 * k);
      const leg = (dur, cx0, cx1, f, more) => ({ dur, cx0, cx1, f, fl0: 0.62, fl1: 0.62, sc0: 1, sc1: 1, ...more });
      const img = this.photos('ward13'), ok = (im) => im && im.complete && im.naturalWidth;
      const clean = ok(img['bg-empty']) && ok(img['bed-empty']); // no bed painted in the room: they can go right up to it
      if (bed === 1) { // right bed: across the back of the ward behind the streamer, then forward to the bed
        const roll = rand(6500, 8000) * (1 - 0.25 * k);
        if (clean) {
          const near = { fl0: 0.7, fl1: 0.7, sc0: 1.12, sc1: 1.12 };
          return { bed, t0: now, legs: [leg(roll * 0.35, 0.1, 0.38, 1), leg(stare, 0.38, 0.38, 1, { stare: true }), leg(roll * 0.35, 0.38, 0.6, 1),
            leg(roll * 0.3, 0.6, 0.76, 1, { fl1: 0.7, sc1: 1.12 }), leg(1700, 0.76, 0.76, 1, { drop: true, ...near }),
            leg(1500, 0.76, 0.6, -1, { empty: true, fl0: 0.7, sc0: 1.12 }), leg(2200, 0.6, 0.3, -1, { empty: true, out: true })] };
        }
        return { bed, t0: now, legs: [leg(roll * 0.4, 0.1, 0.38, 1), leg(stare, 0.38, 0.38, 1, { stare: true }), leg(roll * 0.6, 0.38, 0.8, 1),
          leg(1700, 0.8, 0.8, 1, { drop: true }), leg(2400, 0.8, 1.3, 1, { empty: true })] };
      }
      // left bed: out of the door, stop in it, then (room without painted beds) forward along the far side of the
      // bed, which hides the wheels; put the patient in; back into the corridor
      if (clean) {
        const near = { fl0: 0.7, fl1: 0.7, sc0: 1.14, sc1: 1.14 };
        return { bed, t0: now, legs: [leg(rand(1500, 1900), 0.46, 0.24, -1), leg(stare, 0.24, 0.24, -1, { stare: true }),
          leg(rand(1300, 1700), 0.24, 0.14, -1, { fl1: 0.7, sc1: 1.14 }), leg(1700, 0.14, 0.14, -1, { drop: true, ...near }),
          leg(2800, 0.14, 0.46, 1, { empty: true, out: true, fl0: 0.7, sc0: 1.14 })] };
      }
      return { bed, t0: now, legs: [leg(rand(1500, 1900), 0.46, 0.24, -1), leg(stare, 0.24, 0.24, -1, { stare: true }),
        leg(1700, 0.24, 0.24, -1, { drop: true }), leg(2400, 0.24, 0.46, 1, { empty: true, out: true })] };
    }
    // Where the stretcher is now: { cx, f, moving, empty, alpha, leg }, or null when there is none.
    cartNow(now) {
      const c = this.cart;
      if (!c) return null;
      let t = now - c.t0;
      for (const leg of c.legs) {
        if (t <= leg.dur) {
          const p = leg.dur ? t / leg.dur : 1;
          return { cx: lerp(leg.cx0, leg.cx1, p), f: leg.f, fl: lerp(leg.fl0 || 0.62, leg.fl1 || 0.62, p), sc: lerp(leg.sc0 || 1, leg.sc1 || 1, p),
            moving: leg.cx0 !== leg.cx1, empty: !!leg.empty || (leg.drop && t > 500), alpha: leg.out ? Math.min(1, (1 - p) * 2.5) : 1, leg, p, t };
        }
        t -= leg.dur;
      }
      return null;
    }
    // The stretcher's picture rect (unmirrored; drawn flipped round cx when f < 0) and its monster's eyes.
    cartRect({ cx, f, fl = 0.62, sc = 1 }, W, H) {
      const L = this.wardLayout(W, H), S = WARD.stretcher, iw = L.cart.w * sc, ih = L.cart.h * sc, cw = (S.box[2] - S.box[0]) * iw;
      const k = this.cartLook || 0, e = [lerp(S.eye[0], S.lookEye[0], k), lerp(S.eye[1], S.lookEye[1], k)]; // its eyes move as it turns its head
      const x = cx * W - cw / 2 - S.box[0] * iw, y = fl * H - S.box[3] * ih, ex = x + e[0] * iw;
      return { x, y, w: iw, h: ih, cx: cx * W, eye: { x: f < 0 ? 2 * cx * W - ex : ex, y: y + e[1] * ih } };
    }
    // Where the stretcher can be seen: the doorway, and the ward on its side of the door (not behind the curtain).
    cartClip(c, W, H, bed, st) {
      const L = this.wardLayout(W, H), [dx, dy, dw, dh] = L.door;
      if (st && st.fl > 0.64) return; // come forward into the room, in front of the wall
      c.beginPath(); if (this.lockK(this.nowT) < 0.5) c.rect(dx, dy, dw, dh);
      if (bed === 1) { c.rect(dx + dw, 0, L.curtain - dx - dw, H); c.rect(L.curtainEnd, 0, W - L.curtainEnd, H); }
      else c.rect(0, 0, dx, H);
      c.clip();
    }
    cartSeen(x, y, W, H, bed) {
      const L = this.wardLayout(W, H), [dx, dy, dw, dh] = L.door;
      if (x >= dx && x <= dx + dw && y >= dy && y <= dy + dh) return true;
      return bed === 1 ? (x > dx + dw && x < L.curtain) || x > L.curtainEnd : x < dx;
    }
    // The stretcher's own life, whatever the round is doing: rolls, puts the patient in, goes. Its wheels squeak.
    updateCart(now) {
      const st = this.cartNow(now);
      if (!st) { if (this.cart) this.cart = null; return; }
      if (st.leg.drop && !st.leg.done && st.t > 450) {
        st.leg.done = true; // the patient goes into the bed
        const b = this.ward.beds[this.cart.bed];
        b.in = true; b.since = b.inAt = now;
        MC.sfx.thud(0.6); MC.sfx.groan(1, 0.8);
      }
      if (st.moving && now >= this.stepAt) {
        const len = MC.sfx.wheel(0.8); // a recorded wheel plays to its end before the next
        if (!len && Math.random() < 0.4) MC.sfx.footstep(0.25);
        this.stepAt = now + (len ? len - 150 : rand(380, 520));
      }
    }
    updateWard(now, face) {
      const W = this.cv.width, H = this.cv.height, P = this.wardPlan, t = now - this.t0;
      const L = this.wardLayout(W, H), box = this.screenBox(face);
      if (box) this.faceX = box.x + box.w / 2;
      const aim = (ox, oy, lock) => { // from (ox, oy) px towards the face, searching first, then locked on
        const fx = box ? (box.x + box.w / 2) * W : W / 2, fy = box ? (box.y + box.h / 2) * H : H / 2;
        return Math.atan2(fx - ox, fy - oy) + (1 - lock) * Math.sin(now / 210) * 0.65;
      };
      // Their eyes are not torches: a gaze, a dim red patch where they look (see drawDarkness).
      const gaze = (e, lock) => ({ ox: e.x / W, oy: e.y / H, angle: aim(e.x, e.y, lock), half: 0.16, tint: '255,60,50', gaze: true });
      this.beam = null;
      const pose = { sit: 0, bed: 0, glare: 0 };
      if (P.trick === 'bed') {
        for (const r of P.rises) {
          const l = t - r.t0;
          if (l < 0 || l > 900 + r.glare || !this.ward.beds[r.bed].in) continue;
          pose.bed = r.bed;
          pose.sit = l < 400 ? l / 400 : l < 400 + r.glare ? 1 : 1 - (l - 400 - r.glare) / 500;
          if (!r.sounded) { r.sounded = true; MC.sfx.thud(0.5); MC.sfx.groan(1.2, 1); MC.sfx.growl(0.7, 0.9); }
          if (now < this.shieldUntil) { pose.strain = pose.sit; pose.sit = 0; continue; } // strapped down: it can only pull at the straps
          const e = L.beds[r.bed].sitEye;
          if (l > 400 && l < 400 + r.glare && !this.hiddenAt(e.x, e.y, W, H)) {
            pose.glare = Math.min(1, (l - 400) / 200, (400 + r.glare - l) / 200);
            this.beam = gaze(e, Math.min(1, (l - 400) / 600));
          }
        }
      } else if (P.trick === 'walker') {
        const w = this.walkerNow(P, t, W, H);
        if (w) {
          if (!P.sounded) { P.sounded = true; MC.sfx.groan(1.6, 1); }
          if (w.frame < 2 && now >= this.stepAt) { MC.sfx.footstep(0.25 + 0.5 * w.fl); this.stepAt = now + 420; }
          if (w.frame === 2 && !P.lunged) { P.lunged = true; MC.sfx.growl(1.2, 1); MC.sfx.thud(0.7); }
          pose.walker = w;
          if (w.alpha > 0.5 && !this.hiddenAt(w.eye.x, w.eye.y, W, H)) {
            pose.glare = 1;
            this.beam = gaze(w.eye, w.frame === 2 ? 1 : Math.min(1, t / 2200));
          }
        }
      } else if (P.trick === 'deliver') {
        // The strapped monster lifts its head and looks round the room while it's wheeled in, whenever its eyes
        // can be seen (not behind the curtain, the wall or the streamer); on a hunt it finds the streamer.
        const st = this.cartNow(now);
        let looking = false;
        if (st && !st.empty) {
          const r = this.cartRect(st, W, H), p = Math.min(1, t / P.dur);
          const seen = (st.fl > 0.64 || this.cartSeen(r.eye.x, r.eye.y, W, H, this.cart.bed)) && !this.hiddenAt(r.eye.x, r.eye.y, W, H);
          if (st.leg.stare && !st.leg.growled) { st.leg.growled = true; MC.sfx.growl(1, 1); }
          if (p > P.g0 && p < P.g1 && seen) {
            if (!this.cartGrowl) { this.cartGrowl = true; MC.sfx.growl(0.8, 0.8); }
            const k = (p - P.g0) / (P.g1 - P.g0);
            pose.glare = Math.min(1, k * 8, (1 - k) * 8, st.leg.stare ? 1 : 0.7);
            // Stopped in the doorway it finds the streamer and holds them; rolling, its eyes stay on them too, only
            // less steadily. It turns its head to the camera (stretcher-look) and its stare lights the face more.
            looking = true;
            this.beam = { ...gaze(r.eye, st.leg.stare ? Math.min(1, st.t / 700) : P.hunting ? 0.8 : 0.6), strength: 1 + 0.8 * (this.cartLook || 0) };
          }
        }
        const dt = Math.min(100, now - (this.cartLookT || now)); this.cartLookT = now;
        this.cartLook = Math.max(0, Math.min(1, (this.cartLook || 0) + (looking ? 1 : -1) * dt / 200));
      }
      this.wardPose = pose;
      if (now >= this.end) {
        this.beam = null; this.wardPose = null; this.cartGrowl = false; this.cartLook = 0;
        this.set('idle', now);
        this.nextAt = now + this.gap();
      }
    }
    // Cut short (the streamer was caught): the patient lies back down (the stretcher goes on by itself).
    relaxWard(now) {
      const p = this.wardPose;
      if (!p || this.phase === 'sweep') { this.relaxAt = now; return; }
      const dt = now - (this.relaxAt || now);
      this.relaxAt = now;
      p.glare = 0;
      p.sit = Math.max(0, p.sit - dt / 500);
      if (!p.sit) this.wardPose = null;
    }
    // Rats: the sign that something is coming. They run across the floor BEHIND the streamer, both ways: out
    // of the doorway and off to the right, or in from the right and off to the left (some into the left bed).
    // The streamer hides them as they pass. Drawn from rat-1 / rat-2 (two frames of a run, facing right).
    spawnRats(ms, now = this.nowT) {
      const n = Math.round(8 + 6 * (this.intensity || 0)), left = this.ward.beds[0].in;
      for (let i = 0; i < n; i++) {
        const at = now + rand(0, ms * 0.8), y = rand(0.7, 0.84), s = lerp(0.62, 0.85, (y - 0.7) / 0.14);
        if (Math.random() < 0.5 && now >= this.shieldUntil) this.addRat(at, [1.12, y + rand(-0.02, 0.02), s], rand(1750, 2600), false, [rand(0.265, 0.33), 0.615, 0.3]);
        else if (left && Math.random() < 0.35) this.addRat(at, [rand(0.08, 0.2), rand(0.6, 0.66), 0.6], rand(1750, 2500), true, [1.12, y, s]);
        else this.addRat(at, [-0.12, y + rand(-0.02, 0.02), s], rand(1750, 2600), false, [1.12, y, s]);
      }
    }
    // A cursing viewer's rat (Ward 13): it runs in along the floor right in front of the camera, stops at the
    // streamer's feet, jumps at them twice (a bite), and runs off the other way, with the viewer's name over it. One
    // per viewer at a time; a busy live only queues them (RATS_MAX at once, one every RATS_EVERY ms, the latest RATS_QUEUE).
    namedRat(name) {
      if (this.s.monster !== 'patient' || this.phase === 'off' || !name) return;
      name = String(name).replace(/^@/, '');
      const q = this.ratQ || (this.ratQ = []);
      if (q.includes(name) || (this.namedRats || []).some((r) => r.name === name)) return;
      q.push(name);
      if (q.length > RATS_QUEUE) q.splice(0, q.length - RATS_QUEUE);
    }
    releaseRats(now) {
      const q = this.ratQ, live = (this.namedRats = (this.namedRats || []).filter((r) => now - r.at < r.dur));
      if (!q || !q.length || now < (this.ratAt || 0) || live.length >= RATS_MAX) return;
      // Three lanes at the streamer's feet, clear of the feed (left) and the curse cards (right); the middle one's
      // name rides higher, so neighbouring names never overlap.
      const lanes = [0, 1, 2].filter((i) => !live.some((r) => r.lane === i));
      if (!lanes.length) return;
      const lane = lanes[Math.floor(Math.random() * lanes.length)], ltr = Math.random() < 0.5, x = [0.36, 0.5, 0.64][lane] + rand(-0.01, 0.01);
      const r = { name: q.shift(), at: now, ltr, x, lane, y: rand(0.94, 0.97), s: rand(1.1, 1.25), run: rand(900, 1200), bite: 750, off: rand(800, 1050), ph: rand(0, TAU) };
      r.dur = r.run + r.bite + r.off;
      live.push(r);
      this.ratAt = now + RATS_EVERY;
    }
    drawNamedRats(now, W, H) {
      this.releaseRats(now);
      const img = this.photos('ward13'), ok = (im) => im && im.complete && im.naturalWidth;
      if (!this.namedRats.length || !ok(img['rat-1'])) return;
      const ctx = this.ctx, frames = [img['rat-1'], ok(img['rat-2']) ? img['rat-2'] : img['rat-1']], fs = Math.max(12, W * 0.017);
      for (const r of this.namedRats) {
        const t = now - r.at, from = r.ltr ? -0.1 : 1.1, to = r.ltr ? 1.1 : -0.1, w = W * 0.12 * r.s, h = w * WARD.rat.ar;
        let x, y = r.y * H, moving = true, f = r.ltr ? 1 : -1, a = 1;
        if (t < r.run) x = lerp(from, r.x, 1 - (1 - t / r.run) ** 2);
        else if (t < r.run + r.bite) { // the bite: two quick jumps at the streamer
          const b = (t - r.run) / r.bite; x = r.x; moving = false;
          y -= Math.abs(Math.sin(b * Math.PI * 2)) * H * 0.045;
          if (!r.bit) { r.bit = true; MC.sfx.squeaks(0.5, 0.45); }
        } else { const p = (t - r.run - r.bite) / r.off; x = lerp(r.x, to, p * p); a = Math.min(1, (1 - p) * 5); }
        const run = moving ? Math.abs(Math.sin(t / 60 + r.ph)) * 4 * r.s : 0;
        ctx.save(); ctx.globalAlpha = a; ctx.translate(x * W, y - run); ctx.scale(f, 1);
        if (!moving) ctx.rotate(-0.25); // nose up, at the streamer
        ctx.drawImage(frames[moving ? Math.floor(now / 70 + r.ph) % 2 : 0], -w / 2, -WARD.rat.box[3] * h, w, h);
        ctx.restore();
        // The name, small and pale, riding over the rat.
        ctx.save(); ctx.globalAlpha = 0.85 * a; ctx.font = `800 ${fs}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = fs * 0.25; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.fillStyle = '#ffe0d8'; ctx.shadowColor = '#ff5a40'; ctx.shadowBlur = 10;
        const ny = y - run - WARD.rat.box[3] * h * 0.75 - fs * (r.lane === 1 ? 1.8 : 0.4);
        ctx.strokeText('@' + r.name, x * W, ny); ctx.fillText('@' + r.name, x * W, ny); ctx.restore();
      }
    }
    // From the door by default; every ward rat stays behind the streamer.
    addRat(at, [x1, y1, s1], dur, fade, [x0, y0, s0] = [rand(0.265, 0.33), 0.615, 0.3]) {
      (this.rats = this.rats || []).push({ at, dur, fade, x0, y0, s0, x1, y1, s1, ph: rand(0, TAU), back: true });
    }
    // Both beds full and one patient has been there a while: between attacks, the rats come for the older one.
    // They run from the door to its bed and swarm over it; when they scatter the bed is empty, and only then do
    // the orderlies bring the next one. Feast times (ms): rats running there 0–1.6 s, the heap 1.2–6 s, gone by 7 s.
    wardLife(now) {
      this.updateCart(now);
      const locked = now < this.shieldUntil;
      if (locked !== !!this.wardLocked) {
        this.wardLocked = locked;
        if (locked) { this.lockAt = now + 600; MC.sfx.metal(1); setTimeout(() => MC.sfx.door(1), 600); } // the straps click, then the door slams
        else { this.unlockAt = now; MC.sfx.click(); }
      }
      if (this.feast) {
        const F = this.feast, t = now - F.t0;
        // Rats keep scrambling over the heap, and at the end they scatter off the bed.
        if (t > 1300 && t < 5600 && now >= (F.crawlAt || 0)) { F.crawlAt = now + rand(160, 340); this.feastRat(now, false); }
        if (t > 5600 && !F.scattered) { F.scattered = true; for (let i = 0; i < 12; i++) this.feastRat(now + i * 60, true); }
        if (t > 7000) { this.ward.beds[F.bed].in = false; this.feast = null; }
        return;
      }
      const beds = this.ward.beds, old = beds[0].since <= beds[1].since ? 0 : 1;
      if (this.phase === 'idle' && !this.cart && !this.pending.length && beds[0].in && beds[1].in && now - beds[old].since > 30000) {
        this.feast = { t0: now, bed: old };
        this.nextAt = Math.max(this.nextAt, now + 4500); // let it be seen before the next attack
        MC.sfx.squeaks(3); setTimeout(() => MC.sfx.squeaks(2.5, 0.8), 2600);
        const target = old === 1 ? () => [rand(0.88, 1.0), 0.6, 0.55] : () => [rand(0.05, 0.22), 0.64, 0.65];
        for (let i = 0; i < 10; i++) this.addRat(now + i * 110, target(), rand(1400, 1900), true);
      }
    }
    // One rat of the feast: across the top of the heap, or (scatter) off the bed to the floor and away.
    feastRat(at, scatter) {
      const W = this.cv.width, H = this.cv.height, L = this.wardLayout(W, H), i = this.feast.bed, b = L.beds[i], F = WARD.feast;
      const x0 = Math.max(0, b.span[0]) / W, x1 = Math.min(W, b.span[1]) / W, s = b.size * 3.2; // as big as the heap's own rats
      const bottom = (b.lie.y + b.lie.h * 0.62) / H, hh = ((b.span[1] - b.span[0]) * 1.05 / (F.box[2] - F.box[0])) * F.ar * (F.box[3] - F.box[1]) / H;
      const y = bottom - hh * rand(0.35, 0.8), xa = rand(x0 + 0.02, x1 - 0.02);
      if (scatter) {
        const away = Math.random() < 0.6 || this.nowT < this.shieldUntil ? (i === 0 ? -0.15 : 1.15) : rand(0.26, 0.32), door = away > 0 && away < 1;
        this.addRat(at, [away, door ? 0.615 : rand(0.8, 0.9), door ? 0.3 : s * 1.3], rand(700, 1100), door, [xa, y, s]);
      } else {
        const dir = Math.random() < 0.5 ? 1 : -1, len = rand(0.25, 0.6) * (x1 - x0);
        const xs = Math.min(x1, Math.max(x0, xa - dir * len / 2));
        this.addRat(at, [xs + dir * len, y + rand(-0.015, 0.015), s], rand(500, 900), true, [xs, y + rand(-0.015, 0.015), s]);
      }
    }
    // 0..1: how much of the heap of rats is on the bed now.
    feastK(now) {
      if (!this.feast) return 0;
      const t = now - this.feast.t0;
      return Math.max(0, Math.min(1, (t - 1200) / 600, (7000 - t) / 1000));
    }
    // `far`: the rats still near the door (behind the streamer), or the ones close to the camera (in front).
    drawRats(now, W, H, far) {
      const img = this.photos('ward13'), ok = (im) => im && im.complete && im.naturalWidth;
      if (!this.rats || !this.rats.length || !ok(img['rat-1'])) return;
      const ctx = this.ctx, frames = [img['rat-1'], ok(img['rat-2']) ? img['rat-2'] : img['rat-1']];
      this.rats = this.rats.filter((r) => now - r.at < r.dur);
      for (const r of this.rats) {
        const p = (now - r.at) / r.dur;
        if (p < 0 || p >= 1) continue;
        const q = r.y0 === 0.615 ? p ** 1.25 : p, s = lerp(r.s0, r.s1, q); // out of the door they speed up as they come closer
        if ((r.back || s < 0.7) !== !!far) continue;
        const x = lerp(r.x0, r.x1, q) * W, y = lerp(r.y0, r.y1, q) * H - Math.abs(Math.sin(p * 14 + r.ph)) * 5 * s;
        const f = r.x1 >= r.x0 ? 1 : -1, tilt = Math.max(-0.55, Math.min(0.55, Math.atan2((r.y1 - r.y0) * H, Math.abs(r.x1 - r.x0) * W + 1)));
        const im = frames[Math.floor(now / 85 + r.ph) % 2], w = W * 0.12 * s, h = w * WARD.rat.ar;
        ctx.save(); ctx.translate(x, y); ctx.scale(f, 1); ctx.rotate(tilt);
        if (r.fade) ctx.globalAlpha = Math.min(1, p * 6, (1 - p) * 4);
        ctx.drawImage(im, -w / 2, -WARD.rat.box[3] * h, w, h);
        ctx.restore();
      }
    }

    // Behind the streamer: the picture, the stretcher, the beds (nearer than it), the rats' heap; then the
    // streamer is cut out of it.
    drawPhotoScene(now, W, H) {
      if (this.s.scene === 'basement') return this.drawCellarScene(now, W, H);
      const img = this.photos('ward13'), ok = (im) => im && im.complete && im.naturalWidth;
      if (!ok(img.bg)) return;
      if (this.video && this.video.srcObject && MC.segment) MC.segment.update(this.video, now);
      const cv = this.photoCv || (this.photoCv = document.createElement('canvas'));
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const c = cv.getContext('2d'), L = this.wardLayout(W, H), pose = this.wardPose || { sit: 0, bed: 0 };
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      // With the room photographed without its beds (and an empty bed of its own), every bed is a sprite: no
      // bed painted in the room to show double, and an eaten patient leaves its bed behind.
      const clean = ok(img['bg-empty']) && ok(img['bg-locked-empty']) && ok(img['bed-empty']);
      c.drawImage(clean ? img['bg-empty'] : img.bg, 0, 0, W, H);
      const lk = this.lockK(now), locked = clean ? img['bg-locked-empty'] : img['bg-locked'];
      if (lk > 0 && ok(locked)) { c.globalAlpha = lk; c.drawImage(locked, 0, 0, W, H); c.globalAlpha = 1; }
      // The stretcher with the orderlies walking (two frames of their steps, when there are two pictures).
      const st = this.cartNow(now);
      if (st) {
        const frame = st.moving && Math.floor(now / 300) % 2 ? 2 : 1;
        const pick = (base) => (frame === 2 && ok(img[base + '-2']) ? img[base + '-2'] : img[base]);
        let im = st.empty && !st.leg.drop && ok(img['stretcher-empty']) ? pick('stretcher-empty') : pick('stretcher');
        // Without a picture of the empty stretcher the orderlies just fade away once they've put the patient in.
        const alpha = st.alpha * (st.empty && !ok(img['stretcher-empty']) ? Math.max(0, 1 - (st.leg.drop ? (st.p - 0.4) * 2 : 1)) : 1);
        if (ok(im) && alpha > 0) {
          const r = this.cartRect(st, W, H), bob = st.moving ? Math.abs(Math.sin(now / 150)) * -2.5 : 0;
          c.save(); this.cartClip(c, W, H, this.cart.bed, st); c.globalAlpha = alpha;
          if (st.f < 0) { c.translate(2 * r.cx, 0); c.scale(-1, 1); }
          c.drawImage(im, r.x, r.y + bob, r.w, r.h);
          const look = !st.empty && this.cartLook > 0 ? (frame === 2 && ok(img['stretcher-2-look']) ? img['stretcher-2-look'] : img['stretcher-look']) : null; // the head turned to the camera
          if (ok(look)) { c.globalAlpha = alpha * this.cartLook; c.drawImage(look, r.x, r.y + bob, r.w, r.h); }
          // Putting the patient in: it fades off the stretcher while it fades into the bed (never two of it).
          if (st.leg.drop && ok(img['stretcher-empty'])) {
            const x = Math.max(0, Math.min(1, (st.t - 450) / 500));
            if (x > 0) { c.globalAlpha = alpha * x; c.drawImage(pick('stretcher-empty'), r.x, r.y + bob, r.w, r.h); }
          }
          c.restore();
          // The left bed is in the picture too (empty): put it back over the stretcher, which is behind it.
          if (this.cart.bed === 0 && ok(img['bed-lying']) && !clean) c.drawImage(this.bedFront(img, L, W, H), 0, 0);
        }
      }
      const wk = pose.walker, drawWalker = () => {
        const im = img['walker-' + (wk.frame + 1)];
        if (ok(im)) { c.globalAlpha = wk.alpha; c.drawImage(im, wk.x, wk.y, wk.w, wk.h); c.globalAlpha = 1; }
      };
      if (wk && wk.fl < 0.84) drawWalker();
      // The beds: lying, or sitting bolt upright (with a jolt); a new patient fades in as it's put down. In the
      // lockdown they are strapped down, and the one that wants to get up pulls at the straps.
      L.beds.forEach((b, i) => {
        const bed = this.ward.beds[i];
        if (clean) { // the bed itself, under whoever lies in it
          c.save(); if (b.mirror != null) { c.translate(2 * b.mirror, 0); c.scale(-1, 1); }
          c.drawImage(img['bed-empty'], b.lie.x, b.lie.y, b.lie.w, b.lie.h); c.restore();
        }
        if (!bed.in) return;
        const gone = this.feast && this.feast.bed === i && now - this.feast.t0 > 4500 ? Math.min(1, (now - this.feast.t0 - 4500) / 1500) : 0;
        const arrive = bed.inAt ? Math.min(1, (now - bed.inAt) / 500) : 1;
        if (gone >= 1) return;
        const sit = pose.bed === i ? pose.sit : 0, strain = pose.bed === i ? pose.strain || 0 : 0;
        const jolt = (sit > 0 && sit < 1) || strain > 0.3 ? rand(-4, 4) * b.size * 3 : 0, a = (1 - gone) * arrive;
        const strapped = ok(img['bed-strapped']) ? lk : 0;
        c.save();
        if (b.mirror != null) { c.translate(2 * b.mirror, 0); c.scale(-1, 1); }
        const lieA = (sit > 0.35 ? (0.65 - sit) / 0.3 : 1) * a;
        if (ok(img['bed-lying']) && sit < 0.65 && strapped < 1) { c.globalAlpha = lieA * (1 - strapped); c.drawImage(img['bed-lying'], b.lie.x + jolt, b.lie.y + (1 - arrive) * -6, b.lie.w, b.lie.h); }
        if (strapped > 0 && sit < 0.65) { c.globalAlpha = lieA * strapped; c.drawImage(img['bed-strapped'], b.lie.x + jolt, b.lie.y - (strain > 0.3 ? Math.abs(jolt) : 0), b.lie.w, b.lie.h); }
        if (ok(img['bed-sitting']) && sit > 0.35) { c.globalAlpha = (sit < 0.65 ? (sit - 0.35) / 0.3 : 1) * a; c.drawImage(img['bed-sitting'], b.sit.x + jolt, b.sit.y, b.sit.w, b.sit.h); }
        c.restore();
      });
      const fk = this.feastK(now);
      if (fk > 0 && ok(img['rats-feast'])) { // the heap of rats on the bed, heaving
        const b = L.beds[this.feast.bed], F = WARD.feast, [x0, x1] = b.span, iw = (x1 - x0) * 1.05 / (F.box[2] - F.box[0]), ih = iw * F.ar;
        const bottom = b.lie.y + b.lie.h * 0.62 + Math.sin(now / 70) * 1.5;
        const heave = ih * (1 + 0.03 * Math.sin(now / 95) + 0.015 * Math.sin(now / 37)); // writhing, not just bobbing
        const fr = ['rats-feast', 'rats-feast-2', 'rats-feast-3'].filter((n) => ok(img[n])), per = 240, i = Math.floor(now / per) % fr.length, k = (now % per) / per;
        const hx = x0 - F.box[0] * iw + Math.sin(now / 110) * 2, hy = bottom - F.box[3] * heave;
        c.globalAlpha = fk; c.drawImage(img[fr[i]], hx, hy, iw, heave);
        if (fr.length > 1) { c.globalAlpha = fk * k; c.drawImage(img[fr[(i + 1) % fr.length]], hx, hy, iw, heave); }
        c.globalAlpha = 1;
      }
      if (wk && wk.fl >= 0.84) drawWalker();
      this.cutStreamer(c, W, H);
      this.sceneLayer = { cv, key: 'ward13' + W };
      const ctx = this.ctx;
      ctx.save(); ctx.globalAlpha = this.s.sceneOpacity == null ? 0.9 : this.s.sceneOpacity; ctx.drawImage(cv, 0, 0); ctx.restore();
      // The ambulance's siren as it pulls up (its lights: drawAmbulance, through the window).
      const cyc = Math.floor((now + 15000) / 45000), k = this.ambulance(now);
      if (k >= 0 && k < 0.05 && this.sirenCycle !== cyc && this.phase !== 'off') { this.sirenCycle = cyc; if (MC.sfx.siren) MC.sfx.siren(8); }
      if (this.flicker(now) < 1) { ctx.fillStyle = 'rgba(0,10,5,0.35)'; ctx.fillRect(0, 0, W, H); }
    }
    // The picture's own left bed, cut out along the bed sprite: drawn over what passes behind the bed.
    bedFront(img, L, W, H) {
      if (this.bedFrontCv && this.bedFrontCv.width === W && this.bedFrontCv.height === H) return this.bedFrontCv;
      const cv = this.bedFrontCv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const c = cv.getContext('2d'), b = L.beds[0].lie;
      c.drawImage(img['bed-lying'], b.x, b.y, b.w, b.h);
      // The empty bed painted in the room picture sits a little higher than the sprite: its outline too.
      c.beginPath();
      [[0, 0.45], [0.075, 0.455], [0.088, 0.52], [0.19, 0.54], [0.2, 0.528], [0.293, 0.528], [0.298, 0.815], [0.2, 0.83], [0.19, 0.6], [0, 0.59]]
        .forEach(([x, y], i) => (i ? c.lineTo(x * W, y * H) : c.moveTo(x * W, y * H)));
      c.closePath(); c.fill();
      c.globalCompositeOperation = 'source-in'; c.drawImage(img.bg, 0, 0, W, H);
      return cv;
    }
    // Erase the streamer from a scene layer, so it lies behind them. Without the cut-out (it's still loading, or no
    // camera) a soft hole round the face and shoulders.
    cutStreamer(c, W, H) {
      const m = MC.segment && MC.segment.mask, crop = this.crop;
      c.save(); c.globalCompositeOperation = 'destination-out';
      if (m && crop && this.video && this.video.srcObject) {
        c.translate(W, 0); c.scale(-1, 1);
        c.drawImage(m, crop.sx * m.width, crop.sy * m.height, crop.sw * m.width, crop.sh * m.height, 0, 0, W, H);
      } else {
        const b = this.screenBox(this.lastFace || {});
        if (b) {
          const cx = (b.x + b.w / 2) * W, cy = (b.y + b.h / 2) * H, r = b.w * W * 1.1;
          const g = c.createRadialGradient(cx, cy, r * 0.5, cx, cy, r);
          g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
          c.fillStyle = g; c.fillRect(cx - r, cy - r, r * 2, r * 2);
          c.fillStyle = 'rgba(0,0,0,1)'; c.fillRect(cx - r * 1.1, cy + r * 0.6, r * 2.2, H);
        }
      }
      c.restore();
    }
    // Draw `fn` on a layer that the streamer is cut out of (things behind them glowing through the dark), then add
    // it to the picture with `op`.
    behind(W, H, op, fn) {
      const cv = this.behindCv || (this.behindCv = document.createElement('canvas'));
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const c = cv.getContext('2d'), main = this.ctx;
      c.clearRect(0, 0, W, H);
      this.ctx = c;
      try { fn(c); } finally { this.ctx = main; }
      this.cutStreamer(c, W, H);
      main.save(); main.globalCompositeOperation = op; main.drawImage(cv, 0, 0); main.restore();
    }
    // After the dark: the lights of the ward (corridor, window, monitor, the tube), the glaring monster, the rats.
    drawWardGlow(now, W, H) {
      const cv = this.photoCv, L = this.wardLayout(W, H), ctx = this.ctx, pose = this.wardPose || { sit: 0, bed: 0, glare: 0 };
      if (!cv) return;
      const f = this.flicker(now);
      ctx.save();
      const relit = (r, a) => { if (a > 0) { ctx.globalAlpha = a; ctx.drawImage(cv, r[0], r[1], r[2], r[3], r[0], r[1], r[2], r[3]); } };
      relit(L.door, 0.55 * f * (1 - 0.6 * this.lockK(now))); relit(L.sky, 0.35); relit(L.monitor, 0.55); relit(L.iv, 0.5); relit(L.tube, 0.5 * f);
      const b = L.beds[pose.bed || 0];
      if (pose.sit > 0.35) { // the patient lit by its own red glare
        const s = b.sit, x0 = b.mirror != null ? 2 * b.mirror - s.x - s.w : s.x;
        relit([Math.max(0, x0), s.y, Math.min(s.w, W - Math.max(0, x0)), s.h], 0.5 * Math.min(1, (pose.sit - 0.35) / 0.3));
      }
      const fk = this.feastK(now);
      if (fk > 0) { const fb = L.beds[this.feast.bed]; relit([Math.max(0, fb.span[0]), fb.lie.y, Math.min(W, fb.span[1]) - Math.max(0, fb.span[0]), fb.lie.h], 0.5 * fk); }
      const st = this.cartNow(now);
      if (st) { // the stretcher, lit by the corridor behind it
        const r = this.cartRect(st, W, H), cw = r.w * (WARD.stretcher.box[2] - WARD.stretcher.box[0]);
        ctx.save(); this.cartClip(ctx, W, H, this.cart.bed, st);
        relit([Math.max(0, r.cx - cw / 2), r.y, cw, r.h], (0.35 + 0.25 * pose.glare) * st.alpha);
        ctx.restore();
      }
      ctx.restore();
      // Behind the streamer: eyes glowing on the monster's own eyes, and the rats still near the door.
      this.behind(W, H, 'lighter', () => {
        if (pose.sit > 0.35) this.glowEyes(b.sitEye.x, b.sitEye.y, W * 0.013 * b.size / 0.34, 0.5 + 0.5 * pose.glare, W);
        if (pose.strain > 0.3) this.glowEyes(b.lieEye.x, b.lieEye.y, W * 0.009 * b.size / 0.34, 0.8, W);
        if (pose.walker) { // the viewer's patient, lit out of the dark (just its own shape); its eyes are red already
          const w = pose.walker, im = this.photos('ward13')['walker-' + (w.frame + 1)];
          if (im && im.complete && im.naturalWidth) { this.ctx.globalAlpha = 0.3 * w.alpha; this.ctx.drawImage(im, w.x, w.y, w.w, w.h); this.ctx.globalAlpha = 1; }
        }
        if (st && !st.empty && pose.glare > 0) { const r = this.cartRect(st, W, H); this.glowEyes(r.eye.x, r.eye.y, W * 0.006, pose.glare, W); }
        // Now and then a patient opens its eyes while lying there, and watches.
        L.beds.forEach((bd, i) => {
          if (!this.ward.beds[i].in || (pose.bed === i && pose.sit > 0)) return;
          const e = ((now + i * 5000) % 13000) / 1000;
          if (this.phase !== 'off' && e > 7 && e < 9.5 && !((now % 2300) < 110)) this.glowEyes(bd.lieEye.x, bd.lieEye.y, W * 0.008 * bd.size / 0.34, 0.6, W);
        });
      });
      this.behind(W, H, 'source-over', () => this.drawRats(now, W, H, true));
      ctx.save();
      this.drawAmbulance(now, W, H, 0.26);
      if (f < 1) { // sparks from the failing tube light
        ctx.fillStyle = '#e8ffd0'; ctx.shadowColor = '#c8ffb0'; ctx.shadowBlur = 8;
        for (let i = 0; i < 5; i++) { ctx.beginPath(); ctx.arc(W * (0.42 + Math.random() * 0.2), H * (0.08 + Math.random() * 0.04), 1.6, 0, TAU); ctx.fill(); }
      }
      ctx.restore();
      this.drawRats(now, W, H, false);
      this.drawNamedRats(now, W, H); // cursing viewers' rats, at the streamer's feet
      // The viewer who sent it: their name over its head.
      const wk = pose.walker, P = this.wardPlan;
      if (wk && P && P.by && wk.alpha > 0.05) {
        const fs = Math.max(14, Math.min(W * 0.04, wk.h * 0.07)), y = Math.max(fs + 4, wk.head.y - fs * 0.6);
        ctx.save(); ctx.globalAlpha = wk.alpha; ctx.font = `800 ${fs}px system-ui, sans-serif`; ctx.textAlign = 'center';
        ctx.lineWidth = fs * 0.22; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.fillStyle = '#ff4a3a'; ctx.shadowColor = '#ff2010'; ctx.shadowBlur = 12;
        const name = '@' + String(P.by).replace(/^@/, '');
        ctx.strokeText(name, wk.head.x, y); ctx.fillText(name, wk.head.x, y);
        ctx.restore();
      }
    }
    // The monster's own eyes lit up from inside (drawn with 'lighter' on top of the picture's eyes, so they stay
    // its eyes): a red halo and a hot core across both eyes (`r` = about half the gap between them).
    glowEyes(x, y, r, k, W) {
      const ctx = this.ctx;
      ctx.save();
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 9);
      g.addColorStop(0, `rgba(255, 40, 30, ${0.32 * k})`); g.addColorStop(1, 'rgba(255, 40, 30, 0)');
      ctx.fillStyle = g; ctx.fillRect(x - r * 9, y - r * 9, r * 18, r * 18);
      const core = ctx.createRadialGradient(x, y, 0, x, y, r * 2.4);
      core.addColorStop(0, `rgba(255, 90, 60, ${0.8 * k})`); core.addColorStop(1, 'rgba(255, 40, 30, 0)');
      ctx.fillStyle = core; ctx.beginPath(); ctx.ellipse(x, y, r * 2.4, r * 1.1, 0, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // Caught in Ward 13: a hand clamps on the streamer's shoulder from behind and the patient's face leans in
    // right next to theirs, grinning at them from a few centimetres.
    drawWardGrab(now, face, W, H, img = this.photos('ward13'), SPR = WARD) {
      const ok = (im) => im && im.complete && im.naturalWidth;
      const ctx = this.ctx, t = now - this.t0, IN = 260;
      const p = this.facePoints(face, W, H) || this.grabP || (() => {
        const b = this.eatBox ? { x: 1 - this.eatBox.x - this.eatBox.w, y: this.eatBox.y, w: this.eatBox.w, h: this.eatBox.h } : { x: 0.38, y: 0.25, w: 0.24, h: 0.35 };
        return { cx: (b.x + b.w / 2) * W, eyesY: (b.y + b.h * 0.4) * H, w: b.w * W, h: b.h * H };
      })();
      this.grabP = p;
      if (t > IN && !this.hitDone) { this.hitDone = true; MC.sfx.growl(0.9, 1); }
      const fw = Math.max(p.w, W * 0.12), fh = Math.max(p.h, fw * 1.25), side = p.cx < W / 2 ? 1 : -1; // the face leans in from the roomier side
      const k = 1 - (1 - Math.min(1, t / IN)) ** 3, fade = Math.min(1, (1600 - t) / 300);
      ctx.save();
      ctx.globalAlpha = Math.max(0, fade);
      if (t > IN && t < IN + 250) ctx.translate(rand(-8, 8), rand(-8, 8));
      ctx.fillStyle = `rgba(60, 0, 0, ${0.35 * k})`; ctx.fillRect(-20, -20, W + 40, H + 40);
      if (ok(img['grab-hand'])) { // the hand, from above onto the far shoulder
        const S = SPR.grabHand, ih = (fh * 1.7) / (S.box[3] - S.box[1]), iw = ih / S.ar;
        const sx = p.cx - side * fw * 0.8, sy = p.eyesY + fh * 1.2 - (1 - k) * fh * 1.2;
        // The arm fades into the dark above the hand (the picture's arm is cut off at its top).
        const hc = this.handCv || (this.handCv = document.createElement('canvas'));
        if (hc.width !== Math.round(iw) || hc.from !== img['grab-hand']) { hc.from = img['grab-hand']; hc.width = Math.round(iw); hc.height = Math.round(ih); const c = hc.getContext('2d');
          c.drawImage(img['grab-hand'], 0, 0, hc.width, hc.height);
          const g = c.createLinearGradient(0, 0, 0, hc.height * 0.45); g.addColorStop(0, 'rgba(0,0,0,1)'); g.addColorStop(1, 'rgba(0,0,0,0)');
          c.globalCompositeOperation = 'destination-out'; c.fillStyle = g; c.fillRect(0, 0, hc.width, hc.height); }
        ctx.save(); ctx.translate(sx, sy); ctx.scale(-side, 1 + 0.03 * Math.sin(t / 60));
        ctx.drawImage(hc, -((S.box[0] + S.box[2]) / 2) * iw, -S.box[3] * ih, iw, ih);
        ctx.restore();
      }
      if (ok(img['grab-face'])) { // the face, in profile, its grin at the streamer's cheek
        const S = SPR.grabFace, ih = (fh * 1.8) / (S.box[3] - S.box[1]), iw = ih / S.ar;
        const snout = p.cx + side * (fw * 0.55 + (1 - k) * fw * 1.4);
        ctx.save(); ctx.translate(snout, p.eyesY - fh * 0.05); ctx.scale(side, 1); ctx.rotate(-0.06 * Math.sin(t / 120));
        ctx.drawImage(img['grab-face'], -S.box[0] * iw, -S.eye[1] * ih, iw, ih);
        ctx.restore();
      }
      ctx.restore();
      if (t > IN && t < IN + 200) { ctx.fillStyle = `rgba(255, 40, 40, ${0.45 * (1 - (t - IN) / 200)})`; ctx.fillRect(0, 0, W, H); }
    }

    // ---------- scenes: an atmosphere over the streamer's own room ----------
    // Static parts are drawn once into a layer; light and flicker are added per frame.
    sceneLight(now) {
      const flick = this.flicker(now);
      switch (this.s.scene) {
        case 'basement': return PHOTO.basement ? { x: 0.498 + 0.006 * Math.sin(now / 1400), y: 0.13, r: 0.42, a: 0.45 * flick * (0.88 + 0.12 * Math.sin(now / 900)) } // the bulb, swaying a little
          : { x: 0.5, y: 0.05, r: 0.45, a: 0.45 * (0.85 + 0.15 * Math.sin(now / 900)) }; // swinging bulb
        case 'forest': return { x: 0.3, y: 0.2, r: 0.6, a: 0.3 }; // moonlight from the moon (top left)
        case 'hospital': return { x: 0.5, y: 0.0, r: 0.55, a: 0.5 * flick }; // flickering tube
        case 'ward13': return { x: 0.52, y: 0.06, r: 0.5, a: 0.45 * flick };
        case 'winter': return { x: 0.1, y: 0.6, r: 0.45, a: 0.3 * (0.8 + 0.2 * Math.sin(now / 700)) }; // the tree's string lights
        default: return null;
      }
    }
    // Hospital tube: mostly on, with short random drop-outs.
    flicker(now) {
      if (now > (this.flickUntil || 0)) {
        this.flickOn = Math.random() < 0.9;
        this.flickUntil = now + (this.flickOn ? rand(400, 2500) : rand(60, 220));
      }
      return this.flickOn === false ? 0.15 : 1;
    }
    drawScene(now, W, H) {
      const scene = this.s.scene;
      if (!scene || scene === 'none') return;
      if (PHOTO[scene]) return this.drawPhotoScene(now, W, H);
      if (!this.sceneLayer || this.sceneLayer.key !== scene + W) this.sceneLayer = this.buildScene(scene, W, H);
      const ctx = this.ctx;
      ctx.drawImage(this.sceneLayer.cv, 0, 0);
      if (scene === 'hospital') {
        // The ambulance's siren as it pulls up (its lights: drawAmbulance), only in a round.
        const cyc = Math.floor((now + 15000) / 45000), k = this.ambulance(now);
        if (k >= 0 && k < 0.05 && this.sirenCycle !== cyc && this.phase !== 'off') { this.sirenCycle = cyc; if (MC.sfx.siren) MC.sfx.siren(8); }
        this.drawCurtainHand(now, W, H, false);
        this.drawAmbulance(now, W, H, 0.12);
        if (this.flicker(now) < 1) { ctx.fillStyle = 'rgba(0,10,5,0.35)'; ctx.fillRect(0, 0, W, H); }
      }
      if (scene === 'forest') {
        // Drifting fog low down and a few fireflies.
        ctx.save();
        for (let i = 0; i < 3; i++) {
          const fx = ((now / (9000 + i * 2500) + i * 0.33) % 1.4 - 0.2) * W, fy = H * (0.8 + i * 0.06);
          const fog = ctx.createRadialGradient(fx, fy, 0, fx, fy, W * 0.3);
          fog.addColorStop(0, 'rgba(190, 210, 220, 0.18)'); fog.addColorStop(1, 'rgba(190, 210, 220, 0)');
          ctx.fillStyle = fog; ctx.fillRect(fx - W * 0.3, fy - W * 0.3, W * 0.6, W * 0.6);
        }
        ctx.fillStyle = '#d8ff7a'; ctx.shadowColor = '#d8ff7a'; ctx.shadowBlur = 12;
        for (let i = 0; i < 9; i++) {
          const side = i % 2 ? 0.08 : 0.88, t = now / 1000 + i * 7.3;
          const x = (side + 0.06 * Math.sin(t * 0.7 + i) + 0.03 * Math.sin(t * 1.9)) * W, y = (0.35 + 0.45 * ((i * 0.13) % 1) + 0.04 * Math.sin(t * 1.1)) * H;
          ctx.globalAlpha = 0.35 + 0.65 * Math.max(0, Math.sin(t * 2.3 + i));
          ctx.beginPath(); ctx.arc(x, y, 3, 0, TAU); ctx.fill();
        }
        ctx.restore();
      }
      if (scene === 'winter') {
        // String lights on the trees, blinking out of step (one bulb is failing), and snow falling.
        const COLORS = ['#ff3b3b', '#3bff7a', '#ffd23b', '#5ab4ff'];
        ctx.save();
        this.sceneLayer.lights.forEach(([lx, ly], i) => {
          const on = i === 5 ? this.flicker(now) === 1 && Math.sin(now / 90) > -0.2 : Math.sin(now / 600 + i * 2.1) > -0.4;
          ctx.globalAlpha = on ? 0.95 : 0.25;
          ctx.fillStyle = ctx.shadowColor = COLORS[i % COLORS.length]; ctx.shadowBlur = on ? 14 : 0;
          ctx.beginPath(); ctx.arc(lx, ly, 4, 0, TAU); ctx.fill();
        });
        // The reindeer: glowing red eyes that blink now and then, and breath steaming in the cold.
        const u = W / 1200;
        this.sceneLayer.eyes.forEach(([ex, ey], i) => {
          const blink = (now / 1000 + i * 1.7) % 4.3 < 0.12;
          ctx.globalAlpha = blink ? 0.15 : 0.75 + 0.25 * Math.sin(now / 400 + i);
          ctx.fillStyle = ctx.shadowColor = '#ff2a1a'; ctx.shadowBlur = 12;
          ctx.beginPath(); ctx.ellipse(ex, ey, 3.2 * u, 2 * u, -0.25, 0, TAU); ctx.fill();
        });
        ctx.shadowBlur = 0;
        this.sceneLayer.breath.forEach(([bx, by], i) => {
          const t = ((now / 2600) + i * 0.45) % 1; // a puff every 2.6 s, drifting out and up as it fades
          const r = (6 + 22 * t) * u;
          const g = ctx.createRadialGradient(bx - 30 * t * u, by - 14 * t * u, 0, bx - 30 * t * u, by - 14 * t * u, r);
          g.addColorStop(0, `rgba(225, 235, 250, ${0.4 * (1 - t)})`); g.addColorStop(1, 'rgba(225, 235, 250, 0)');
          ctx.globalAlpha = 1; ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(bx - 30 * t * u, by - 14 * t * u, r, 0, TAU); ctx.fill();
        });
        ctx.shadowBlur = 0; ctx.fillStyle = '#f2f6ff';
        for (let i = 0; i < 80; i++) {
          const speed = 0.04 + ((i * 37) % 10) / 160, size = 1 + ((i * 53) % 3);
          const y = ((now / 1000) * speed + ((i * 0.618) % 1)) % 1.05 - 0.03;
          const x = (((i * 0.381) % 1) + 0.02 * Math.sin(now / 1300 + i)) * W;
          ctx.globalAlpha = 0.35 + size * 0.15;
          ctx.beginPath(); ctx.arc(x, y * H, size, 0, TAU); ctx.fill();
        }
        ctx.restore();
      }
      const L = this.sceneLayer;
      if (scene === 'basement' && L.drip) {
        // a drop every 1.8 s from the leaking joint, splashing in the puddle; dust drifting in the bulb's light
        const t = (now % 1800) / 1800, [dx, dy] = L.drip, floor = H * 0.97;
        ctx.save(); ctx.fillStyle = 'rgba(170, 200, 220, 0.8)';
        if (t < 0.15) { ctx.beginPath(); ctx.arc(dx, dy + 3, 2 + t * 20, 0, TAU); ctx.fill(); }
        else if (t < 0.55) { const k = (t - 0.15) / 0.4; ctx.beginPath(); ctx.ellipse(dx, dy + (floor - dy) * k * k, 2.5, 4, 0, 0, TAU); ctx.fill(); }
        else { const k = (t - 0.55) / 0.45; ctx.strokeStyle = 'rgba(170, 200, 220, ' + (0.6 * (1 - k)) + ')'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(dx, floor, 6 + 40 * k, 2 + 6 * k, 0, 0, TAU); ctx.stroke(); }
        ctx.fillStyle = 'rgba(255, 230, 180, 0.5)';
        for (let i = 0; i < 24; i++) {
          const x = W * (0.38 + 0.24 * ((i * 0.618 + now / 40000 * (1 + (i % 3))) % 1)), y = H * (0.12 + 0.5 * ((i * 0.371 + now / 60000 * (1 + (i % 2))) % 1));
          ctx.globalAlpha = 0.25 + 0.35 * Math.sin(now / 900 + i) ** 2;
          ctx.beginPath(); ctx.arc(x, y, 1.3, 0, TAU); ctx.fill();
        }
        ctx.restore();
      }
      if (scene === 'hospital' && L.iv) {
        // the IV dripping, a drop every 1.4 s
        const t = (now % 1400) / 1400, [ix, iy] = L.iv;
        ctx.save(); ctx.fillStyle = 'rgba(220, 70, 70, 0.8)';
        ctx.beginPath(); ctx.arc(ix, iy + 4 + t * 16, 2.2, 0, TAU); ctx.fill();
        ctx.restore();
      }
      if (scene === 'forest') {
        // now and then a few bats flap across the top
        const t = (now % 14000) / 14000;
        if (t < 0.3) {
          const k = t / 0.3;
          ctx.save(); ctx.fillStyle = 'rgba(5, 6, 8, 0.95)';
          for (let i = 0; i < 3; i++) {
            const bx = W * (1.1 - 1.3 * k - i * 0.05), by = H * (0.12 + i * 0.04 + 0.02 * Math.sin(now / 150 + i)), flap = Math.sin(now / 60 + i * 2);
            ctx.beginPath(); ctx.moveTo(bx, by);
            ctx.quadraticCurveTo(bx - 10, by - 10 * flap, bx - 20, by + 2); ctx.quadraticCurveTo(bx - 10, by - 2, bx, by + 4);
            ctx.quadraticCurveTo(bx + 10, by - 2, bx + 20, by + 2); ctx.quadraticCurveTo(bx + 10, by - 10 * flap, bx, by);
            ctx.fill();
          }
          ctx.restore();
        }
      }
      if (scene === 'basement') {
        // the bulb, swinging a little on its cord
        const sw = Math.sin(now / 900) * W * 0.02, bx = W / 2 + sw, by = H * 0.09;
        ctx.save();
        ctx.strokeStyle = '#111'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(bx, by); ctx.stroke();
        ctx.fillStyle = '#ffe2a0'; ctx.shadowColor = '#ffcf70'; ctx.shadowBlur = 30;
        ctx.beginPath(); ctx.arc(bx, by + 6, 9, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }
    buildScene(scene, W, H) {
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
      const c = cv.getContext('2d');
      const vignette = (color) => {
        const g = c.createRadialGradient(W / 2, H * 0.55, H * 0.3, W / 2, H * 0.55, W * 0.75);
        g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, color);
        c.fillStyle = g; c.fillRect(0, 0, W, H);
      };
      let seed = 7;
      const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280); // same picture every time
      const u = W / 1200; // sizes in pixels at 1200 wide
      const extra = {}; // places the per-frame drawing needs (drips, eyes, glows)
      // A cobweb in a top corner (side -1 = left, 1 = right).
      const cobweb = (side, size) => {
        const x0 = side < 0 ? 0 : W;
        c.strokeStyle = 'rgba(200, 200, 200, 0.22)'; c.lineWidth = 1;
        const rays = 6;
        for (let i = 0; i <= rays; i++) {
          const a = (Math.PI / 2) * (i / rays);
          c.beginPath(); c.moveTo(x0, 0); c.lineTo(x0 - side * Math.cos(a) * size, Math.sin(a) * size); c.stroke();
        }
        for (let r = size * 0.25; r < size; r += size * 0.2) {
          c.beginPath();
          for (let i = 0; i <= rays; i++) {
            const a = (Math.PI / 2) * (i / rays), sag = i % 2 ? 0.9 : 1;
            const px = x0 - side * Math.cos(a) * r * sag, py = Math.sin(a) * r * sag;
            if (i) c.lineTo(px, py); else c.moveTo(px, py);
          }
          c.stroke();
        }
      };
      if (scene === 'basement') {
        c.fillStyle = 'rgba(60, 35, 15, 0.18)'; c.fillRect(0, 0, W, H); // warm, dusty
        // brick walls at the sides
        for (const x0 of [0, W * 0.86]) {
          for (let y = 0, row = 0; y < H; y += 26, row++) {
            for (let x = x0 - (row % 2) * 30; x < x0 + W * 0.14; x += 60) {
              c.fillStyle = `rgba(${90 + rnd() * 40}, ${40 + rnd() * 20}, 25, 0.55)`;
              c.fillRect(Math.max(x0, x) + 2, y + 2, 56 - Math.max(0, x0 - x), 22);
            }
          }
        }
        // pipes along the ceiling, with a valve wheel and a joint that drips
        c.strokeStyle = 'rgba(40, 40, 45, 0.9)'; c.lineCap = 'round';
        for (const [y, wdt] of [[H * 0.03, 14], [H * 0.07, 9]]) { c.lineWidth = wdt; c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); }
        c.strokeStyle = 'rgba(120, 40, 30, 0.8)'; c.lineWidth = 3 * u;
        c.beginPath(); c.arc(W * 0.3, H * 0.03, 14 * u, 0, TAU); c.stroke();
        for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; c.beginPath(); c.moveTo(W * 0.3, H * 0.03); c.lineTo(W * 0.3 + Math.cos(a) * 14 * u, H * 0.03 + Math.sin(a) * 14 * u); c.stroke(); }
        c.fillStyle = 'rgba(55, 55, 60, 0.95)'; c.fillRect(W * 0.62 - 8 * u, H * 0.07 - 9 * u, 16 * u, 18 * u);
        extra.drip = [W * 0.62, H * 0.07 + 9 * u];
        // wooden stairs coming down on the left, with a rail
        c.fillStyle = 'rgba(28, 18, 11, 0.95)';
        for (let i = 0; i < 9; i++) {
          const x = W * (i * 0.024), y = H * (0.5 + i * 0.056);
          c.fillRect(x, y, W * 0.07, H * 0.018);
          c.fillRect(x + W * 0.005, y + H * 0.018, W * 0.008, H - y);
        }
        c.strokeStyle = 'rgba(28, 18, 11, 0.95)'; c.lineWidth = 5 * u;
        c.beginPath(); c.moveTo(0, H * 0.4); c.lineTo(W * 0.215, H * 0.86); c.stroke();
        for (let i = 0; i < 5; i++) { const x = W * (0.02 + i * 0.045), y = H * (0.43 + i * 0.096); c.beginPath(); c.moveTo(x, y); c.lineTo(x, y + H * 0.1); c.stroke(); }
        // shelves on the right wall: jars and bottles
        for (const sy of [0.3, 0.46]) {
          c.fillStyle = 'rgba(35, 22, 12, 0.95)'; c.fillRect(W * 0.8, H * sy, W * 0.19, H * 0.014);
          for (let i = 0; i < 5; i++) {
            const jx = W * (0.81 + i * 0.036), jh = H * (0.05 + rnd() * 0.04), jw = W * (0.018 + rnd() * 0.01);
            c.fillStyle = 'rgba(' + Math.round(60 + rnd() * 40) + ',' + Math.round(55 + rnd() * 30) + ',' + Math.round(45 + rnd() * 20) + ',0.75)';
            if (rnd() < 0.5) { c.beginPath(); c.roundRect(jx, H * sy - jh, jw, jh, 3 * u); c.fill(); }
            else { c.fillRect(jx + jw * 0.25, H * sy - jh, jw * 0.5, jh * 0.3); c.beginPath(); c.roundRect(jx, H * sy - jh * 0.75, jw, jh * 0.75, 4 * u); c.fill(); }
          }
        }
        // an old furnace in the corner, its grate glowing (drawn per frame, through the dark)
        const fx = W * 0.84, fy = H * 0.66, fw = W * 0.15, fh = H * 0.34;
        c.fillStyle = 'rgba(22, 20, 20, 0.97)'; c.beginPath(); c.roundRect(fx, fy, fw, fh, 10 * u); c.fill();
        c.fillRect(fx + fw * 0.35, H * 0.1, fw * 0.18, fy - H * 0.1); // its flue up to the ceiling
        c.fillStyle = 'rgba(8, 6, 6, 1)'; c.fillRect(fx + fw * 0.2, fy + fh * 0.4, fw * 0.6, fh * 0.28);
        extra.grate = [fx + fw * 0.2, fy + fh * 0.4, fw * 0.6, fh * 0.28];
        // a puddle under the drip and cobwebs up in the corners
        c.fillStyle = 'rgba(20, 30, 40, 0.35)'; c.beginPath(); c.ellipse(W * 0.62, H * 0.975, W * 0.07, H * 0.018, 0, 0, TAU); c.fill();
        cobweb(-1, W * 0.12); cobweb(1, W * 0.1);
        extra.rat = [W * 0.27, H * 0.955];
        vignette('rgba(20, 10, 0, 0.75)');
      } else if (scene === 'forest') {
        // A night forest round the streamer: moon top left, tree trunks at the sides, grass and ferns at the bottom.
        c.fillStyle = 'rgba(10, 40, 60, 0.26)'; c.fillRect(0, 0, W, H); // cold night
        // the moon with its halo (top left: the gift list is top right)
        const mx = W * 0.3, my = H * 0.2; // clear of the HUD pills at the top left
        const halo = c.createRadialGradient(mx, my, 10, mx, my, W * 0.16);
        halo.addColorStop(0, 'rgba(220, 235, 255, 0.45)'); halo.addColorStop(1, 'rgba(220, 235, 255, 0)');
        c.fillStyle = halo; c.fillRect(mx - W * 0.16, 0, W * 0.32, my + W * 0.16);
        c.fillStyle = 'rgba(235, 242, 255, 0.95)'; c.beginPath(); c.arc(mx, my, W * 0.03, 0, TAU); c.fill();
        c.fillStyle = 'rgba(180, 195, 215, 0.6)';
        for (const [dx, dy, rr] of [[-0.008, -0.006, 0.006], [0.01, 0.008, 0.004], [0.002, 0.014, 0.003]]) { c.beginPath(); c.arc(mx + dx * W, my + dy * W, rr * W, 0, TAU); c.fill(); }
        // far trees in the haze behind (none right behind the streamer), then a band of mist
        const farTree = (x, base, h, color) => {
          c.strokeStyle = color; c.lineCap = 'round';
          c.lineWidth = h * 0.035; c.beginPath(); c.moveTo(x, base); c.lineTo(x + h * 0.02, base - h); c.stroke();
          for (let i = 0; i < 5; i++) {
            const y = base - h * (0.35 + i * 0.13), dir = i % 2 ? 1 : -1, len = h * (0.22 - i * 0.03);
            c.lineWidth = h * 0.012; c.beginPath(); c.moveTo(x + h * 0.01, y); c.quadraticCurveTo(x + dir * len * 0.5, y - h * 0.02, x + dir * len, y - h * 0.08); c.stroke();
          }
        };
        for (let x = W * 0.02; x < W; x += W * (0.05 + rnd() * 0.04)) {
          if (x > W * 0.34 && x < W * 0.66) continue;
          farTree(x, H * (0.82 + rnd() * 0.05), H * (0.45 + rnd() * 0.2), 'rgba(25, 40, 50, 0.45)');
        }
        const mist = c.createLinearGradient(0, H * 0.6, 0, H * 0.95);
        mist.addColorStop(0, 'rgba(150, 175, 190, 0)'); mist.addColorStop(0.6, 'rgba(150, 175, 190, 0.16)'); mist.addColorStop(1, 'rgba(150, 175, 190, 0.05)');
        c.fillStyle = mist; c.fillRect(0, H * 0.6, W, H * 0.4);
        // trunks with bark and bare branches, near the edges
        const dark = 'rgba(6, 10, 9, 0.95)';
        c.lineCap = 'round';
        for (const [x, wdt] of [[W * 0.035, W * 0.075], [W * 0.14, W * 0.035], [W * 0.96, W * 0.085], [W * 0.85, W * 0.032]]) {
          c.fillStyle = dark; c.beginPath();
          c.moveTo(x - wdt / 2, H); c.lineTo(x - wdt * 0.42, 0); c.lineTo(x + wdt * 0.42, 0); c.lineTo(x + wdt / 2, H); c.closePath(); c.fill();
          // roots spreading at the bottom
          c.beginPath(); c.moveTo(x - wdt * 1.2, H); c.quadraticCurveTo(x - wdt * 0.4, H * 0.93, x - wdt * 0.4, H * 0.86); c.lineTo(x + wdt * 0.4, H * 0.86); c.quadraticCurveTo(x + wdt * 0.4, H * 0.93, x + wdt * 1.2, H); c.fill();
          // bark lines
          c.strokeStyle = 'rgba(60, 70, 65, 0.35)'; c.lineWidth = 1.5;
          for (let i = 0; i < 7; i++) {
            const bx = x + (rnd() - 0.5) * wdt * 0.6, y0 = rnd() * H;
            c.beginPath(); c.moveTo(bx, y0); c.lineTo(bx + (rnd() - 0.5) * 4, y0 + H * (0.05 + rnd() * 0.1)); c.stroke();
          }
          // branches
          c.strokeStyle = dark;
          for (let i = 0; i < 4; i++) {
            const y = H * (0.06 + rnd() * 0.4), dir = x < W / 2 ? 1 : -1, len = W * (0.09 + rnd() * 0.08);
            c.lineWidth = wdt * 0.22; c.beginPath(); c.moveTo(x, y);
            c.quadraticCurveTo(x + dir * len * 0.6, y - H * 0.03, x + dir * len, y - H * (0.07 + rnd() * 0.06)); c.stroke();
          }
        }
        // a dead branch reaching in from the left with an owl on it (its eyes glow, per frame), moss hanging down
        c.strokeStyle = dark; c.lineWidth = 9 * u;
        c.beginPath(); c.moveTo(W * 0.14, H * 0.3); c.quadraticCurveTo(W * 0.2, H * 0.28, W * 0.26, H * 0.31); c.stroke();
        c.fillStyle = dark;
        const ox = W * 0.215, oy = H * 0.255;
        c.beginPath(); c.ellipse(ox, oy, 15 * u, 22 * u, 0, 0, TAU); c.fill();
        c.beginPath(); c.arc(ox, oy - 22 * u, 13 * u, 0, TAU); c.fill();
        for (const d of [-1, 1]) { c.beginPath(); c.moveTo(ox + d * 6 * u, oy - 31 * u); c.lineTo(ox + d * 12 * u, oy - 42 * u); c.lineTo(ox + d * 12 * u, oy - 28 * u); c.fill(); }
        extra.owl = [ox, oy - 23 * u];
        c.strokeStyle = 'rgba(40, 60, 45, 0.6)'; c.lineWidth = 2 * u;
        for (const [mx0, my0] of [[W * 0.17, H * 0.295], [W * 0.245, H * 0.305], [W * 0.88, H * 0.22], [W * 0.82, H * 0.3]]) {
          for (let i = 0; i < 4; i++) { c.beginPath(); c.moveTo(mx0 + i * 4 * u, my0); c.quadraticCurveTo(mx0 + i * 4 * u + 6 * u, my0 + H * 0.05, mx0 + i * 3 * u, my0 + H * (0.07 + rnd() * 0.06)); c.stroke(); }
        }
        // an old wooden cross leaning in the grass, right
        c.save(); c.translate(W * 0.74, H * 0.97); c.rotate(0.18);
        c.fillStyle = 'rgba(20, 18, 14, 0.95)'; c.fillRect(-5 * u, -H * 0.17, 10 * u, H * 0.17); c.fillRect(-26 * u, -H * 0.13, 52 * u, 9 * u);
        c.restore();
        // grass and ferns along the bottom
        c.fillStyle = 'rgba(4, 12, 8, 0.95)';
        c.beginPath(); c.moveTo(0, H);
        for (let x = 0; x <= W; x += 7) {
          const tall = (x < W * 0.25 || x > W * 0.75 ? 0.07 : 0.035) * H * (0.5 + rnd());
          c.lineTo(x + 3, H - tall); c.lineTo(x + 7, H - tall * 0.25);
        }
        c.lineTo(W, H); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(4, 12, 8, 0.95)'; c.lineWidth = 3;
        for (const [fx, dir] of [[W * 0.2, 1], [W * 0.8, -1], [W * 0.07, 1], [W * 0.93, -1]]) {
          for (let i = 0; i < 5; i++) {
            const a = -Math.PI / 2 + dir * (0.25 + i * 0.22);
            c.beginPath(); c.moveTo(fx, H); c.quadraticCurveTo(fx + Math.cos(a) * W * 0.05, H + Math.sin(a) * H * 0.12, fx + Math.cos(a) * W * 0.09, H + Math.sin(a) * H * 0.1); c.stroke();
          }
        }
        vignette('rgba(0, 10, 18, 0.75)');
      } else if (scene === 'hospital') {
        // A hospital ward round the streamer (who sits in the middle). Left: the side wall with the door the monsters
        // come in by (ajar, the corridor lit behind it), a window onto the night (an ambulance's lights flash through
        // it now and then) and a bed with a monster patient wired to a heart monitor and a drip. Right: a second bed
        // half behind the ward curtain, feet with a toe tag sticking out; now and then a hand presses on the curtain.
        // The heart line, drip, lights, eyes and hand are drawn per frame (drawScene, drawSceneGlow).
        c.fillStyle = 'rgba(60, 110, 95, 0.22)'; c.fillRect(0, 0, W, H); // sick green
        const floorY = H * 0.9;
        // the back wall: tiles up to a rail, the floor below
        c.fillStyle = 'rgba(210, 240, 225, 0.07)'; c.fillRect(0, H * 0.6, W, floorY - H * 0.6);
        c.strokeStyle = 'rgba(210, 240, 225, 0.16)'; c.lineWidth = 1;
        for (const [a, b] of [[0.075, 0.3], [0.7, 1]]) {
          for (let x = W * a; x <= W * b; x += 28 * u) { c.beginPath(); c.moveTo(x, H * 0.6); c.lineTo(x, floorY); c.stroke(); }
          for (let y = H * 0.6; y <= floorY; y += 28 * u) { c.beginPath(); c.moveTo(W * a, y); c.lineTo(W * b, y); c.stroke(); }
        }
        c.strokeStyle = 'rgba(25, 45, 40, 0.6)'; c.lineWidth = 4 * u; c.beginPath(); c.moveTo(0, H * 0.6); c.lineTo(W, H * 0.6); c.stroke();
        c.fillStyle = 'rgba(12, 22, 20, 0.3)'; c.fillRect(0, floorY, W, H - floorY);
        c.fillStyle = 'rgba(80, 45, 25, 0.25)'; c.beginPath(); c.ellipse(W * 0.2, H * 0.96, 60 * u, 12 * u, 0, 0, TAU); c.fill(); // a stain

        // The side wall on the left, seen at an angle. wall(t, v): t 0 = the near edge, 1 = the corner; v 0 = floor, 1 = ceiling.
        const sw = W * 0.075;
        const wall = (t, v) => { const top = H * 0.08 * t, bottom = H - (H - floorY) * t; return [sw * t, bottom - v * (bottom - top)]; };
        const quad = (t0, t1, v0, v1) => [wall(t0, v0), wall(t1, v0), wall(t1, v1), wall(t0, v1)];
        const poly = (pts) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); };
        c.fillStyle = 'rgba(30, 52, 48, 0.65)'; poly(quad(0, 1, 0, 1)); c.fill();
        c.strokeStyle = 'rgba(12, 22, 20, 0.85)'; c.lineWidth = 2 * u; c.beginPath(); c.moveTo(sw, H * 0.08); c.lineTo(sw, floorY); c.stroke();
        // The door: the corridor glows through the gap and the door's small window (per frame); the leaf is a little open.
        extra.doorGap = quad(0.62, 0.86, 0, 0.72);
        c.fillStyle = 'rgba(5, 12, 10, 1)'; poly(extra.doorGap); c.fill();
        c.fillStyle = 'rgba(55, 75, 72, 0.95)'; poly(quad(0.16, 0.62, 0, 0.72)); c.fill();
        c.strokeStyle = 'rgba(15, 25, 22, 0.95)'; c.lineWidth = 3 * u; poly(quad(0.14, 0.88, 0, 0.74)); c.stroke();
        extra.window = quad(0.28, 0.5, 0.44, 0.62);
        c.fillStyle = 'rgba(5, 12, 10, 1)'; poly(extra.window); c.fill();
        { const [hx, hy] = wall(0.56, 0.36); c.fillStyle = 'rgba(160, 170, 170, 0.9)'; c.fillRect(hx - 2 * u, hy, 4 * u, 12 * u); } // handle

        // A window onto the night, blinds half down (the ambulance flashes through it: drawn per frame).
        const wx = W * 0.105, wy = H * 0.07, ww = W * 0.165, wh = H * 0.22;
        extra.sky = [wx, wy, ww, wh];
        c.fillStyle = 'rgba(8, 14, 30, 0.95)'; c.fillRect(wx, wy, ww, wh);
        c.fillStyle = 'rgba(60, 70, 90, 0.5)'; // far buildings, a few lit windows
        for (let i = 0; i < 6; i++) { const bw = ww * (0.12 + rnd() * 0.1), bh = wh * (0.2 + rnd() * 0.35), bx = wx + (ww * i) / 6; c.fillRect(bx, wy + wh - bh, bw, bh); }
        c.fillStyle = 'rgba(255, 220, 140, 0.55)';
        for (let i = 0; i < 7; i++) c.fillRect(wx + ww * rnd(), wy + wh * (0.7 + rnd() * 0.25), 3 * u, 3 * u);
        c.fillStyle = 'rgba(200, 215, 210, 0.85)';
        for (let y = wy; y < wy + wh * 0.45; y += wh * 0.05) c.fillRect(wx, y, ww, wh * 0.03); // blinds
        c.fillStyle = 'rgba(200, 215, 210, 0.9)'; c.fillRect(wx, wy + wh * 0.45, ww, wh * 0.03);
        c.strokeStyle = 'rgba(190, 205, 200, 0.95)'; c.lineWidth = 5 * u; c.strokeRect(wx, wy, ww, wh);
        c.lineWidth = 3 * u; c.beginPath(); c.moveTo(wx + ww / 2, wy + wh * 0.45); c.lineTo(wx + ww / 2, wy + wh); c.stroke();

        // A hospital bed seen from the side: head end at `head` (-1 = left), mattress top at y.
        const bed = (x0, x1, y, head) => {
          const metal = 'rgba(170, 185, 190, 0.9)';
          c.fillStyle = metal;
          for (const lx of [x0 + 10 * u, x1 - 14 * u]) { c.fillRect(lx, y, 5 * u, floorY - y - 8 * u); c.beginPath(); c.arc(lx + 2.5 * u, floorY - 4 * u, 6 * u, 0, TAU); c.fill(); }
          c.fillRect(x0, y + H * 0.05, x1 - x0, 6 * u); // the frame under the mattress
          const hx = head < 0 ? x0 : x1, fx = head < 0 ? x1 : x0;
          c.fillRect(hx - 6 * u, H * 0.47, 7 * u, y + H * 0.06 - H * 0.47); // headboard: tall
          c.fillRect(fx - 3 * u, H * 0.58, 7 * u, y + H * 0.06 - H * 0.58); // footboard: low
          c.strokeStyle = metal; c.lineWidth = 3 * u;
          c.beginPath(); c.moveTo(hx, H * 0.48); c.lineTo(hx + (fx - hx) * 0.04, H * 0.48); c.stroke();
          c.beginPath(); c.moveTo(fx, H * 0.585); c.lineTo(fx + (hx - fx) * 0.04, H * 0.585); c.stroke();
          c.fillStyle = 'rgba(205, 222, 218, 0.85)'; c.beginPath(); c.roundRect(Math.min(x0, x1), y, Math.abs(x1 - x0), H * 0.045, 6 * u); c.fill();
        };

        // The left bed and its patient: back raised, a monster's head on the pillow, a clawed arm hanging down.
        const bx0 = W * 0.085, bx1 = W * 0.27, by = H * 0.665;
        // the drip stand behind the bed's foot
        const ivx = W * 0.285;
        c.strokeStyle = 'rgba(190, 200, 205, 0.9)'; c.lineWidth = 4 * u; c.lineCap = 'round';
        c.beginPath(); c.moveTo(ivx, H * 0.3); c.lineTo(ivx, floorY); c.stroke();
        c.beginPath(); c.moveTo(ivx - W * 0.025, H * 0.3); c.lineTo(ivx + W * 0.01, H * 0.3); c.stroke();
        for (const d of [-1, 1]) { c.beginPath(); c.moveTo(ivx, floorY - 6 * u); c.lineTo(ivx + d * W * 0.03, floorY + 6 * u); c.stroke(); }
        c.fillStyle = 'rgba(225, 240, 245, 0.5)'; c.strokeStyle = 'rgba(225, 240, 245, 0.9)'; c.lineWidth = 2;
        c.beginPath(); c.roundRect(ivx - W * 0.032, H * 0.31, W * 0.026, H * 0.1, 7 * u); c.fill(); c.stroke();
        c.fillStyle = 'rgba(200, 40, 40, 0.55)'; c.fillRect(ivx - W * 0.03, H * 0.35, W * 0.022, H * 0.055); // blood bag
        extra.iv = [ivx - W * 0.019, H * 0.41];
        bed(bx0, bx1, by, -1);
        // the raised back and the pillow
        c.fillStyle = 'rgba(205, 222, 218, 0.85)';
        c.beginPath(); c.moveTo(bx0, by + H * 0.01); c.lineTo(bx0 + W * 0.06, by + H * 0.01); c.lineTo(bx0 + W * 0.028, H * 0.5); c.lineTo(bx0 - W * 0.002, H * 0.505); c.closePath(); c.fill();
        c.fillStyle = 'rgba(235, 242, 240, 0.9)'; c.beginPath(); c.ellipse(bx0 + W * 0.018, H * 0.525, W * 0.022, H * 0.03, -0.9, 0, TAU); c.fill();
        // under the blanket: chest, knees, feet
        c.fillStyle = 'rgba(120, 165, 160, 0.9)';
        c.beginPath(); c.moveTo(bx0 + W * 0.03, H * 0.55);
        c.quadraticCurveTo(bx0 + W * 0.07, H * 0.585, bx0 + W * 0.085, by - H * 0.015);
        c.quadraticCurveTo(bx0 + W * 0.13, by - H * 0.06, bx0 + W * 0.15, by - H * 0.01);
        c.quadraticCurveTo(bx1 - W * 0.02, by - H * 0.035, bx1 - W * 0.008, by + H * 0.005);
        c.lineTo(bx1 - W * 0.006, by + H * 0.045); c.lineTo(bx0 + W * 0.05, by + H * 0.045); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(70, 110, 105, 0.6)'; c.lineWidth = 2 * u;
        for (const k of [0.4, 0.6, 0.8]) { c.beginPath(); c.moveTo(bx0 + W * 0.18 * k, by - H * 0.02); c.lineTo(bx0 + W * 0.18 * k + W * 0.01, by + H * 0.04); c.stroke(); }
        // the head: grey-green, pointed ears, stitches across the skull, a lipless mouth of teeth
        const hx = bx0 + W * 0.03, hy = H * 0.5, hr = W * 0.021, SKIN = 'rgba(78, 98, 82, 0.97)';
        c.fillStyle = SKIN;
        c.beginPath(); c.moveTo(hx - hr * 0.7, hy - hr * 0.4); c.lineTo(hx - hr * 1.5, hy - hr * 1.7); c.lineTo(hx - hr * 0.1, hy - hr * 0.9); c.fill();
        c.beginPath(); c.moveTo(hx + hr * 0.4, hy - hr * 0.8); c.lineTo(hx + hr * 1.3, hy - hr * 1.9); c.lineTo(hx + hr * 0.9, hy - hr * 0.2); c.fill();
        c.beginPath(); c.ellipse(hx, hy, hr, hr * 1.2, 0.5, 0, TAU); c.fill();
        c.strokeStyle = 'rgba(25, 30, 25, 0.9)'; c.lineWidth = 1.5 * u;
        c.beginPath(); c.moveTo(hx - hr * 0.6, hy - hr * 0.75); c.quadraticCurveTo(hx, hy - hr * 1.05, hx + hr * 0.7, hy - hr * 0.6); c.stroke();
        for (let i = 0; i < 4; i++) { const k = i / 3, sx = hx - hr * 0.5 + hr * 1.1 * k, sy = hy - hr * 0.85 - Math.sin(k * Math.PI) * hr * 0.12; c.beginPath(); c.moveTo(sx, sy - 4 * u); c.lineTo(sx, sy + 4 * u); c.stroke(); }
        c.fillStyle = 'rgba(20, 10, 10, 0.95)'; c.fillRect(hx - hr * 0.2, hy + hr * 0.45, hr * 0.9, hr * 0.28);
        c.fillStyle = 'rgba(230, 225, 200, 0.9)'; for (let i = 0; i < 5; i++) c.fillRect(hx - hr * 0.17 + i * hr * 0.18, hy + hr * 0.46, hr * 0.08, hr * 0.12);
        extra.patient = [hx + hr * 0.15, hy - hr * 0.1]; // its eyes open now and then (per frame)
        // the arm over the bed's side, claws down
        const ax = bx0 + W * 0.095, ay = by - H * 0.005;
        c.strokeStyle = SKIN; c.lineWidth = 9 * u; c.lineCap = 'round';
        c.beginPath(); c.moveTo(ax - W * 0.02, ay - H * 0.02); c.quadraticCurveTo(ax, ay, ax + W * 0.004, ay + H * 0.11); c.stroke();
        c.lineWidth = 2.5 * u; c.strokeStyle = 'rgba(30, 30, 25, 0.95)';
        for (let i = 0; i < 4; i++) { const cx = ax - 6 * u + i * 4.5 * u; c.beginPath(); c.moveTo(cx, ay + H * 0.115); c.quadraticCurveTo(cx + 2 * u, ay + H * 0.14, cx - 3 * u, ay + H * 0.16); c.stroke(); }
        // the drip's tube to the arm
        c.strokeStyle = 'rgba(220, 230, 235, 0.65)'; c.lineWidth = 2;
        c.beginPath(); c.moveTo(extra.iv[0], extra.iv[1]); c.bezierCurveTo(extra.iv[0], H * 0.6, ax + W * 0.04, H * 0.62, ax + 2 * u, ay + H * 0.06); c.stroke();
        // the heart monitor on a wall arm above the bed, wired to the patient (its screen is drawn per frame)
        const mx = W * 0.15, my = H * 0.33, mw = W * 0.11, mh = H * 0.11;
        c.strokeStyle = 'rgba(40, 45, 48, 0.95)'; c.lineWidth = 5 * u; c.beginPath(); c.moveTo(sw + 4 * u, my + mh * 0.5); c.lineTo(mx, my + mh * 0.5); c.stroke();
        c.fillStyle = 'rgba(25, 30, 32, 0.97)'; c.beginPath(); c.roundRect(mx, my, mw, mh, 7 * u); c.fill();
        extra.monitor = [mx + mw * 0.07, my + mh * 0.12, mw * 0.86, mh * 0.76];
        c.fillStyle = 'rgba(0, 20, 10, 0.95)'; c.fillRect(...extra.monitor);
        c.strokeStyle = 'rgba(30, 35, 38, 0.9)'; c.lineWidth = 2 * u;
        for (const [ex, ey] of [[0.06, 0.58], [0.075, 0.6]]) { c.beginPath(); c.moveTo(mx + mw * 0.3, my + mh); c.bezierCurveTo(mx + mw * 0.2, H * 0.5, bx0 + W * ex - W * 0.03, H * 0.53, bx0 + W * ex, H * ey); c.stroke(); }

        // the next bed's foot end, out from under the curtain: two grey feet, a toe tag on one
        const fy = H * 0.68;
        bed(W * 0.83, W * 0.715, fy, -1); // head end under the curtain
        c.fillStyle = 'rgba(120, 165, 160, 0.9)'; c.fillRect(W * 0.74, fy - H * 0.012, W * 0.09, H * 0.05);
        c.fillStyle = 'rgba(150, 160, 150, 0.95)';
        for (const [ox, oy] of [[0.732, -0.035], [0.74, -0.022]]) {
          c.beginPath(); c.ellipse(W * ox, fy + H * oy, W * 0.008, H * 0.03, 0.15, 0, TAU); c.fill();
        }
        c.strokeStyle = 'rgba(200, 200, 190, 0.9)'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(W * 0.732, fy - H * 0.06); c.lineTo(W * 0.727, fy - H * 0.01); c.stroke();
        c.fillStyle = 'rgba(235, 228, 205, 0.95)'; c.save(); c.translate(W * 0.727, fy - H * 0.01); c.rotate(0.2); c.fillRect(-W * 0.009, 0, W * 0.018, H * 0.03); c.restore();
        // The ward curtain on the right, drawn round the next bed: rail, rings, soft folds.
        c.fillStyle = 'rgba(190, 200, 205, 0.9)'; c.fillRect(W * 0.72, H * 0.02, W * 0.28, 5);
        const cx0 = W * 0.8;
        extra.curtain = [cx0, W];
        for (let i = 0; i < 9; i++) {
          const x = cx0 + (i * (W - cx0)) / 9, wdt = (W - cx0) / 9;
          const fold = c.createLinearGradient(x, 0, x + wdt, 0);
          fold.addColorStop(0, 'rgba(120, 170, 175, 0.75)'); fold.addColorStop(0.5, 'rgba(175, 215, 215, 0.8)'); fold.addColorStop(1, 'rgba(95, 140, 145, 0.75)');
          c.fillStyle = fold;
          c.beginPath(); c.moveTo(x, H * 0.035); c.lineTo(x + wdt + 1, H * 0.035);
          c.lineTo(x + wdt + 1, H * (0.86 + (i % 2) * 0.02)); c.quadraticCurveTo(x + wdt / 2, H * (0.885 + (i % 2) * 0.015), x, H * (0.86 + ((i + 1) % 2) * 0.02)); c.closePath(); c.fill();
          c.strokeStyle = 'rgba(200, 205, 210, 0.95)'; c.lineWidth = 2; c.beginPath(); c.arc(x + wdt / 2, H * 0.03, 5, 0, TAU); c.stroke();
        }
        // blood on the floor by the curtain
        c.fillStyle = 'rgba(110, 12, 12, 0.5)'; c.beginPath(); c.ellipse(W * 0.9, floorY + H * 0.05, 40 * u, 9 * u, 0, 0, TAU); c.fill();
        c.fillRect(W * 0.895, H * 0.86, 4 * u, floorY + H * 0.04 - H * 0.86);

        // the tube light on the ceiling
        c.fillStyle = 'rgba(70, 80, 80, 0.9)'; c.fillRect(W * 0.37, H * 0.004, W * 0.26, 14);
        c.fillStyle = 'rgba(225, 255, 240, 0.9)'; c.fillRect(W * 0.38, H * 0.01, W * 0.24, 7);
        vignette('rgba(0, 18, 10, 0.72)');
      } else if (scene === 'winter') {
        // Christmas Pack: a frozen winter night round the streamer. Dark pine trees with string lights at the sides
        // (the bulbs are drawn per frame), snow drifts along the bottom, frost creeping in from the corners.
        c.fillStyle = 'rgba(40, 70, 115, 0.24)'; c.fillRect(0, 0, W, H); // cold blue
        const tree = (x, top, wdt) => {
          const bottom = H * 0.95, tiers = 5, pts = [];
          c.fillStyle = 'rgba(20, 12, 8, 0.95)'; c.fillRect(x - wdt * 0.06, bottom - H * 0.02, wdt * 0.12, H * 0.06); // trunk
          for (let i = 0; i < tiers; i++) {
            const t0 = top + ((bottom - top) * i) / (tiers + 0.6), t1 = top + ((bottom - top) * (i + 1.6)) / (tiers + 0.6);
            const half = (wdt / 2) * (0.35 + (0.65 * (i + 1)) / tiers);
            c.fillStyle = 'rgba(6, 18, 13, 0.97)';
            c.beginPath(); c.moveTo(x, t0); c.lineTo(x + half, t1); c.lineTo(x - half, t1); c.closePath(); c.fill();
            // snow lying on each tier's lower edge
            c.strokeStyle = 'rgba(235, 242, 255, 0.85)'; c.lineWidth = 3; c.lineCap = 'round';
            c.beginPath(); c.moveTo(x - half * 0.95, t1 - 2); c.quadraticCurveTo(x, t1 - (t1 - t0) * 0.18, x + half * 0.95, t1 - 2); c.stroke();
            // bulbs along a sagging wire across the tier
            for (let k = 1; k < 4; k++) pts.push([x - half * 0.75 + (half * 1.5 * k) / 4, t1 - (t1 - t0) * (0.12 + 0.12 * Math.sin((k / 4) * Math.PI))]);
          }
          return pts;
        };
        // A forest behind the two big trees, so the scene feels wide and deep: a row of small far trees in the haze
        // (paler, see-through), then a few middle ones, darker. Kept to the sides: the streamer is in the middle.
        const farTree = (x, base, h, color) => {
          const wdt = h * 0.42, tiers = 4;
          for (let i = 0; i < tiers; i++) {
            const t0 = base - h + (h * i) / (tiers + 0.5), t1 = base - h + (h * (i + 1.5)) / (tiers + 0.5);
            const half = (wdt / 2) * (0.4 + (0.6 * (i + 1)) / tiers);
            c.fillStyle = color;
            c.beginPath(); c.moveTo(x, t0); c.lineTo(x + half, t1); c.lineTo(x - half, t1); c.closePath(); c.fill();
            c.strokeStyle = 'rgba(225, 235, 250, 0.4)'; c.lineWidth = Math.max(1, h / 90);
            c.beginPath(); c.moveTo(x - half * 0.85, t1 - 1); c.quadraticCurveTo(x, t1 - (t1 - t0) * 0.15, x + half * 0.85, t1 - 1); c.stroke();
          }
        };
        const haze = c.createLinearGradient(0, H * 0.55, 0, H); // mist low over the far trees
        haze.addColorStop(0, 'rgba(150, 175, 215, 0)'); haze.addColorStop(1, 'rgba(150, 175, 215, 0.16)');
        c.fillStyle = haze; c.fillRect(0, H * 0.55, W, H * 0.45);
        for (let x = W * 0.01; x < W; x += W * (0.028 + rnd() * 0.02)) {
          if (x > W * 0.36 && x < W * 0.64) continue;
          farTree(x, H * (0.9 + rnd() * 0.02), H * (0.13 + rnd() * 0.09), 'rgba(28, 42, 66, 0.6)');
        }
        for (const [fx, fh] of [[0.2, 0.36], [0.27, 0.27], [0.33, 0.2], [0.7, 0.24], [0.79, 0.33], [0.86, 0.38]]) {
          farTree(W * (fx + (rnd() - 0.5) * 0.01), H * 0.93, H * fh, 'rgba(22, 36, 46, 0.82)');
        }
        const lights = [...tree(W * 0.09, H * 0.28, W * 0.2), ...tree(W * 0.935, H * 0.45, W * 0.13)];
        // Krampus's ride, bottom right: a rusty old sleigh and two gaunt monster reindeer harnessed to it,
        // waiting in the snow (their legs sink into the drift drawn next). Their eyes glow and their breath
        // steams per frame (drawScene).
        const u = W / 1200, ground = H * 0.945;
        const eyes = [], breath = [];
        const FUR = 'rgba(14, 10, 12, 0.97)', RIM = 'rgba(170, 200, 240, 0.28)', RUST = '#7a3a17';
        // One reindeer facing left, feet at (x, ground). Drawn in units: body ~80 long, ~150 tall with the antlers.
        const deer = (x, s) => {
          const P = (px, py) => [x - px * s, ground + py * s]; // facing left: +px goes left
          const path = (pts) => { c.beginPath(); pts.forEach(([px, py], i) => (i ? c.lineTo : c.moveTo).call(c, ...P(px, py))); };
          c.lineCap = 'round'; c.lineJoin = 'round';
          // legs: long and bony, backward knees, split hooves
          c.strokeStyle = FUR; c.lineWidth = 4.5 * s;
          for (const [lx, back] of [[-30, 1], [-20, 1], [22, 0], [31, 0]]) {
            path([[lx, -52], [lx + (back ? -7 : 5), -30], [lx + (back ? 1 : -1), -12], [lx, 0]]); c.stroke();
          }
          // body: sunken belly, sharp spine and hip bones
          c.fillStyle = FUR;
          path([[-40, -60], [-36, -72], [-20, -76], [-6, -73], [10, -76], [28, -80], [38, -72], [36, -56], [24, -50], [6, -54], [-14, -50], [-34, -52]]);
          c.closePath(); c.fill();
          c.strokeStyle = RIM; c.lineWidth = 1.5 * s;
          path([[-36, -72], [-20, -76], [-6, -73], [10, -76], [28, -80]]); c.stroke(); // moonlight on the back
          for (let i = 0; i < 4; i++) { path([[2 + i * 7, -74], [-1 + i * 7, -56]]); c.stroke(); } // ribs showing
          // stubby tail
          c.strokeStyle = FUR; c.lineWidth = 4 * s; path([[-40, -64], [-48, -70]]); c.stroke();
          // neck stretched forward, then a long skull with an open jaw and teeth
          c.lineWidth = 11 * s; path([[30, -70], [44, -92], [52, -102]]); c.stroke();
          c.fillStyle = FUR;
          path([[46, -112], [58, -114], [82, -104], [86, -98], [70, -97], [62, -96]]); c.closePath(); c.fill(); // skull and snout
          path([[60, -96], [84, -92], [80, -86], [58, -90]]); c.closePath(); c.fill(); // lower jaw hanging open
          c.fillStyle = 'rgba(230, 225, 205, 0.85)';
          for (const tx of [68, 74, 80]) { path([[tx, -97], [tx + 2.5, -93], [tx + 5, -97]]); c.closePath(); c.fill(); }
          c.strokeStyle = RIM; c.lineWidth = 1.2 * s; path([[46, -112], [58, -114], [82, -104]]); c.stroke();
          // ears and big jagged antlers, sweeping back
          c.fillStyle = FUR; path([[48, -110], [36, -118], [44, -106]]); c.closePath(); c.fill();
          c.strokeStyle = FUR;
          for (const side of [0, 1]) {
            const o = side ? 7 : 0; // the far antler a little ahead
            c.lineWidth = 3.2 * s;
            path([[52 + o, -112], [46 + o, -130], [36 + o, -146], [24 + o, -154]]); c.stroke();
            c.lineWidth = 2.2 * s;
            for (const [bx, by, ex, ey] of [[47, -128, 56, -142], [41, -138, 44, -156], [33, -147, 30, -162], [49, -122, 34, -124], [27, -152, 14, -150]]) {
              path([[bx + o, by], [ex + o, ey]]); c.stroke();
            }
          }
          // harness: collar and a strap round the chest
          c.strokeStyle = 'rgba(70, 30, 18, 0.95)'; c.lineWidth = 3.5 * s;
          path([[34, -82], [40, -66]]); c.stroke();
          path([[24, -78], [22, -52]]); c.stroke();
          c.fillStyle = 'rgba(150, 110, 50, 0.9)'; c.beginPath(); c.arc(...P(38, -70), 2.5 * s, 0, TAU); c.fill(); // a dull bell on the collar
          eyes.push(P(57, -106));
          breath.push(P(86, -95));
          return { collar: P(36, -70), rump: P(-38, -62) };
        };
        // the sleigh, partly in front of the right tree, sitting on the snow drift (drawn after it)
        const sx = W * 0.79, sw = W * 0.2, sg = H * 0.905, v = u * 1.2;
        const sleigh = () => {
          const runner = (dy, alpha) => {
            c.strokeStyle = `rgba(105, 50, 22, ${alpha})`; c.lineWidth = 5 * v; c.lineCap = 'round';
            c.beginPath(); c.moveTo(sx + sw, sg - (8 + dy) * v); c.lineTo(sx + sw * 0.12, sg - (8 + dy) * v);
            c.bezierCurveTo(sx - sw * 0.06, sg - (8 + dy) * v, sx - sw * 0.1, sg - (40 + dy) * v, sx + sw * 0.02, sg - (46 + dy) * v); // front curl
            c.stroke();
          };
          runner(6, 0.7); // the far runner
          c.fillStyle = RUST;
          c.beginPath();
          c.moveTo(sx + sw * 0.1, sg - 26 * v); c.lineTo(sx + sw * 0.98, sg - 26 * v); c.lineTo(sx + sw * 1.02, sg - 112 * v);
          c.quadraticCurveTo(sx + sw * 0.86, sg - 120 * v, sx + sw * 0.8, sg - 84 * v); // the high seat back
          c.lineTo(sx + sw * 0.3, sg - 70 * v); c.quadraticCurveTo(sx + sw * 0.12, sg - 68 * v, sx + sw * 0.06, sg - 92 * v); // the curled front
          c.quadraticCurveTo(sx + sw * 0.02, sg - 50 * v, sx + sw * 0.1, sg - 26 * v);
          c.closePath(); c.fill();
          // rust: lighter flakes, dark holes, a broken slat, streaks running down
          for (let i = 0; i < 26; i++) {
            c.fillStyle = rnd() < 0.6 ? `rgba(${170 + rnd() * 40}, ${80 + rnd() * 30}, 30, ${0.35 + rnd() * 0.4})` : 'rgba(20, 8, 4, 0.8)';
            c.beginPath(); c.ellipse(sx + sw * (0.15 + rnd() * 0.8), sg - (30 + rnd() * 50) * v, (2 + rnd() * 6) * v, (1.5 + rnd() * 3) * v, rnd() * 3, 0, TAU); c.fill();
          }
          c.strokeStyle = 'rgba(40, 15, 6, 0.9)'; c.lineWidth = 2 * v;
          for (const k of [0.35, 0.55, 0.75]) { c.beginPath(); c.moveTo(sx + sw * k, sg - 72 * v); c.lineTo(sx + sw * k, sg - 28 * v); c.stroke(); }
          c.beginPath(); c.moveTo(sx + sw * 0.45, sg - 48 * v); c.lineTo(sx + sw * 0.52, sg - 40 * v); c.lineTo(sx + sw * 0.6, sg - 50 * v); c.stroke(); // crack
          c.strokeStyle = 'rgba(150, 70, 30, 0.45)'; c.lineWidth = 1.5 * v;
          for (let i = 0; i < 6; i++) { const rx = sx + sw * (0.2 + rnd() * 0.7); c.beginPath(); c.moveTo(rx, sg - 66 * v); c.lineTo(rx + 2 * v, sg - (36 + rnd() * 20) * v); c.stroke(); }
          // struts down to the near runner, then the runner itself
          c.strokeStyle = 'rgba(95, 45, 20, 0.95)'; c.lineWidth = 4 * v;
          for (const k of [0.25, 0.6, 0.9]) { c.beginPath(); c.moveTo(sx + sw * k, sg - 26 * v); c.lineTo(sx + sw * k, sg - 8 * v); c.stroke(); }
          runner(0, 0.95);
        };
        // the reindeer, one behind the other (legs sinking into the drift drawn next)
        const s = u * 1.3;
        const back = deer(sx - 44 * s, s);
        const front = deer(sx - 44 * s - 130 * s, s);
        // snow drifts along the bottom
        const snow = c.createLinearGradient(0, H * 0.86, 0, H);
        snow.addColorStop(0, 'rgba(225, 235, 250, 0.75)'); snow.addColorStop(1, 'rgba(170, 190, 220, 0.9)');
        c.fillStyle = snow; c.beginPath(); c.moveTo(0, H);
        for (let x = 0; x <= W; x += 20) c.lineTo(x, H * (0.93 - 0.03 * Math.sin(x / 70) - (x < W * 0.2 || x > W * 0.8 ? 0.03 : 0)));
        c.lineTo(W, H); c.closePath(); c.fill();
        sleigh();
        // the reindeer's traces back to the sleigh: frayed rope and a rusty chain
        c.lineWidth = 2.2 * u; c.strokeStyle = 'rgba(90, 40, 20, 0.95)'; c.setLineDash([5 * u, 3 * u]);
        for (const d of [back, front]) {
          c.beginPath(); c.moveTo(...d.collar);
          c.quadraticCurveTo((d.collar[0] + sx) / 2, Math.max(d.collar[1], sg - 40 * v) + 14 * u, sx + sw * 0.08, sg - 40 * v); c.stroke();
        }
        c.setLineDash([]);
        // frost in the corners: a pale glow and branching ice crystals
        for (const [fx, fy] of [[0, 0], [W, 0], [0, H], [W, H]]) {
          const fr = c.createRadialGradient(fx, fy, 0, fx, fy, W * 0.22);
          fr.addColorStop(0, 'rgba(220, 235, 255, 0.4)'); fr.addColorStop(1, 'rgba(220, 235, 255, 0)');
          c.fillStyle = fr; c.fillRect(fx - W * 0.22, fy - W * 0.22, W * 0.44, W * 0.44);
          c.strokeStyle = 'rgba(235, 245, 255, 0.45)'; c.lineWidth = 1.2;
          const crystal = (x, y, a, len, depth) => {
            const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
            c.beginPath(); c.moveTo(x, y); c.lineTo(x2, y2); c.stroke();
            if (depth > 0) for (const da of [-0.6, 0.6]) crystal(x + (x2 - x) * 0.5, y + (y2 - y) * 0.5, a + da, len * 0.45, depth - 1);
            if (depth > 0) crystal(x2, y2, a + (rnd() - 0.5) * 0.6, len * 0.6, depth - 1);
          };
          const base = Math.atan2(H / 2 - fy, W / 2 - fx);
          for (let i = 0; i < 4; i++) crystal(fx, fy, base + (i - 1.5) * 0.35, W * (0.06 + rnd() * 0.04), 3);
        }
        vignette('rgba(0, 8, 25, 0.75)');
        return { cv, key: scene + W, lights: lights.filter(([lx, ly]) => !(lx > sx && ly > sg - 135 * v)), eyes, breath }; // no bulbs over the sleigh
      }
      return { cv, key: scene + W, ...extra };
    }

    // Void: dark swirling holes in the room. Before a creature comes out its hole pulses; then it opens wide,
    // a head with glowing eyes rises to the lip and holds a lantern at the streamer.
    drawVoid(now, W, H) {
      const ctx = this.ctx, warn = this.phase === 'warn';
      for (const h of this.holes || []) {
        if (!(h.open > 0)) continue; // closed portals are invisible
        const x = h.x * W, y = h.y * H, o = h.open;
        // Spins fast while it opens (the warning), slower once it's open.
        const rot = h.spin + now / (warn ? 180 : 420);
        const r = W * 0.105 * o * (1 + (warn ? 0.04 * Math.sin(now / 70) : 0));
        ctx.save();
        const tear = h.tear || 0; // claws pulling it wider (late in the round)
        ctx.translate(x, y); ctx.scale(1 + 0.4 * tear, 0.82 * (1 - 0.12 * tear)); // seen a little from the side
        // Glow round the portal.
        const glow = ctx.createRadialGradient(0, 0, r * 0.6, 0, 0, r * 1.6);
        glow.addColorStop(0, 'rgba(150, 70, 255, 0.55)'); glow.addColorStop(1, 'rgba(90, 30, 200, 0)');
        ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, r * 1.6, 0, TAU); ctx.fill();
        // Black core with a violet rim.
        const core = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
        core.addColorStop(0, '#000'); core.addColorStop(0.62, 'rgba(6, 0, 14, 0.98)'); core.addColorStop(0.9, 'rgba(120, 50, 220, 0.9)'); core.addColorStop(1, 'rgba(200, 150, 255, 0.95)');
        ctx.fillStyle = core; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
        // Spiral arms turning into the middle.
        ctx.lineCap = 'round';
        for (let a = 0; a < 4; a++) {
          ctx.beginPath();
          for (let i = 0; i <= 24; i++) {
            const k = i / 24, th = rot + (a * TAU) / 4 + k * 4.2, rr = r * (0.95 - 0.8 * k);
            i ? ctx.lineTo(Math.cos(th) * rr, Math.sin(th) * rr) : ctx.moveTo(Math.cos(th) * rr, Math.sin(th) * rr);
          }
          ctx.strokeStyle = `rgba(${a % 2 ? '190, 130, 255' : '120, 170, 255'}, 0.55)`; ctx.lineWidth = Math.max(1.5, r * 0.05);
          ctx.stroke();
        }
        // Sparks being sucked in.
        ctx.fillStyle = 'rgba(225, 200, 255, 0.85)';
        for (let i = 0; i < 10; i++) {
          const k = ((now / 900 + i * 0.137 + h.spin) % 1);
          const th = i * 2.4 + rot * 1.5 + k * 3, rr = r * (1.45 - 1.3 * k);
          ctx.beginPath(); ctx.arc(Math.cos(th) * rr, Math.sin(th) * rr, Math.max(1, r * 0.035 * (1 - k)), 0, TAU); ctx.fill();
        }
        // Claws: two dark hands grip the upper rim from inside and pull the portal apart, four bony fingers
        // curled over the edge with pale talons hooked outside.
        if (tear > 0) {
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          for (const side of [-1, 1]) {
            const th = side > 0 ? -0.75 : Math.PI + 0.75; // upper right / upper left of the rim
            const shake = Math.sin(now / 40 + side) * r * 0.025 * tear;
            ctx.save(); ctx.globalAlpha = Math.min(1, tear * 2.5);
            ctx.translate(Math.cos(th) * r * 0.93 + shake, Math.sin(th) * r * 0.93);
            ctx.rotate(th); // +x points out of the portal
            ctx.fillStyle = '#0d0812';
            ctx.beginPath(); ctx.ellipse(-r * 0.2, 0, r * 0.2, r * 0.17, 0, 0, TAU); ctx.fill(); // the hand, inside
            for (let f = 0; f < 4; f++) {
              const fy = (f - 1.5) * r * 0.1;
              // finger: from the hand, over the rim, bending back down outside
              ctx.strokeStyle = '#0d0812'; ctx.lineWidth = r * 0.07;
              ctx.beginPath(); ctx.moveTo(-r * 0.15, fy * 0.6);
              ctx.quadraticCurveTo(r * 0.08, fy - r * 0.02, r * 0.16, fy * 1.15);
              ctx.stroke();
              // talon: a pale hook pointing back towards the outside wall
              ctx.strokeStyle = '#e9e1cf'; ctx.lineWidth = r * 0.03;
              ctx.beginPath(); ctx.moveTo(r * 0.16, fy * 1.15);
              ctx.quadraticCurveTo(r * 0.26, fy * 1.2, r * 0.25, fy * 1.25 + r * 0.06 * Math.sign(fy || 1));
              ctx.stroke();
            }
            ctx.restore();
          }
        }
        ctx.restore();
        ctx.save();
        if (h.out > 0) {
          // the creature: a head rising out of the hole, eyes, a claw holding the lantern
          const hr = r * 0.55 * h.out;
          ctx.fillStyle = '#100a16'; ctx.shadowColor = 'rgba(255,205,120,0.5)'; ctx.shadowBlur = 18;
          ctx.beginPath(); ctx.ellipse(x, y - hr * 0.3, hr, hr * 0.9, 0, 0, TAU); ctx.fill();
          ctx.fillStyle = '#ffe36b'; ctx.shadowColor = '#ffcf3a'; ctx.shadowBlur = 16;
          for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(x + side * hr * 0.38, y - hr * 0.35, hr * 0.16, hr * 0.1, 0, 0, TAU); ctx.fill(); }
        }
        ctx.restore();
      }
      // lanterns at the start of each beam
      for (const b of this.voidBeams || []) {
        ctx.save();
        ctx.fillStyle = '#fff2c4'; ctx.shadowColor = '#ffd27a'; ctx.shadowBlur = 30;
        ctx.beginPath(); ctx.arc(b.ox * W, b.oy * H, W * 0.011, 0, TAU); ctx.fill();
        ctx.restore();
      }
    }

    // The hunter: a tall, thin creature walking through the room on long legs, lantern in one hand.
    // Seen from behind (`back`) it has no eyes and the lantern is hidden.
    drawHunter(now, W, H) {
      if (this.phase !== 'sweep') return;
      if (this.s.monster === 'krampus') return this.drawKrampus(now, W, H);
      if (this.s.monster === 'santa') return this.drawSanta(now, W, H);
      if (this.s.monster === 'rudolf') return this.drawRudolf(now, W, H);
      if (this.s.monster === 'zombie') return this.drawZombie(now, W, H);
      if (this.s.monster === 'patient' || this.s.monster === 'crawler') return; // part of the photo scene (drawPhotoScene)
      const ctx = this.ctx, m = this.monster;
      const x = m.x * W, f = m.facing;
      const walkT = now / 260;
      const stride = m.moving ? Math.sin(walkT) : 0;
      const bob = m.moving ? Math.abs(Math.cos(walkT)) * H * 0.012 : Math.sin(now / 500) * H * 0.004; // breathing when still
      const hipY = H * 0.62 - bob, shoulderY = H * 0.27 - bob, headY = H * 0.17 - bob;
      ctx.save();
      ctx.fillStyle = ctx.strokeStyle = '#11131b';
      ctx.shadowColor = 'rgba(255, 205, 120, 0.5)';
      ctx.shadowBlur = m.back ? 10 : 22;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // legs: thigh + shin with a backwards knee, swinging when walking
      for (const side of [-1, 1]) {
        const sw = stride * side;
        const hip = x + side * W * 0.022;
        const knee = { x: hip + sw * W * 0.05 + f * W * 0.012, y: H * 0.8 };
        const foot = { x: hip + sw * W * 0.09, y: H * 1.0 };
        ctx.lineWidth = W * 0.022;
        ctx.beginPath(); ctx.moveTo(hip, hipY); ctx.lineTo(knee.x, knee.y); ctx.lineTo(foot.x, foot.y); ctx.stroke();
      }
      // body: hunched, thin torso
      ctx.beginPath();
      ctx.moveTo(x - W * 0.05, shoulderY);
      ctx.quadraticCurveTo(x - W * 0.065, H * 0.42, x - W * 0.03, hipY);
      ctx.lineTo(x + W * 0.03, hipY);
      ctx.quadraticCurveTo(x + W * 0.065, H * 0.42, x + W * 0.05, shoulderY);
      ctx.closePath(); ctx.fill();
      // head, pushed forward, with horns
      const hx = x + f * W * 0.015;
      ctx.beginPath(); ctx.ellipse(hx, headY, W * 0.04, H * 0.065, 0, 0, TAU); ctx.fill();
      // horns: curling out and down like a ram's, thick at the root
      ctx.lineWidth = W * 0.012;
      for (const side of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(hx + side * W * 0.02, headY - H * 0.05);
        ctx.bezierCurveTo(hx + side * W * 0.06, headY - H * 0.12, hx + side * W * 0.11, headY - H * 0.06, hx + side * W * 0.085, headY + H * 0.01);
        ctx.stroke();
      }
      // arms: long, the lantern arm reaching forward, the other hanging (swinging when walking)
      // jaw: a pale grin under the eyes when facing the streamer
      if (!m.back) {
        ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(230, 220, 200, 0.75)';
        for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(hx + i * W * 0.008 - W * 0.003, headY + H * 0.03); ctx.lineTo(hx + i * W * 0.008 + W * 0.003, headY + H * 0.03); ctx.lineTo(hx + i * W * 0.008, headY + H * 0.045); ctx.fill(); }
        ctx.restore();
      }
      ctx.lineWidth = W * 0.014;
      const lx = (m.x + 0.075 * f) * W, ly = H * 0.42;
      if (!m.back) {
        ctx.beginPath(); ctx.moveTo(x + f * W * 0.045, shoulderY + H * 0.02); ctx.quadraticCurveTo(x + f * W * 0.08, H * 0.3, lx, ly); ctx.stroke();
      }
      const hang = x - f * W * 0.045;
      ctx.beginPath(); ctx.moveTo(hang, shoulderY + H * 0.02); ctx.quadraticCurveTo(hang - f * W * 0.02, H * 0.4, hang - stride * W * 0.03, H * 0.62); ctx.stroke();
      if (!m.back) {
        // glowing eyes and the lantern
        ctx.fillStyle = '#ffe36b'; ctx.shadowColor = '#ffcf3a'; ctx.shadowBlur = 18;
        for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(hx + side * W * 0.015 + f * W * 0.006, headY, W * 0.008, H * 0.007, 0, 0, TAU); ctx.fill(); }
        ctx.shadowBlur = 30; ctx.fillStyle = '#fff2c4';
        ctx.beginPath(); ctx.arc(lx, ly, W * 0.012, 0, TAU); ctx.fill();
      } else {
        // Back turned: just a faint glow of the hidden lantern on the far side.
        const g = ctx.createRadialGradient(x - f * W * 0.06, H * 0.42, 0, x - f * W * 0.06, H * 0.42, W * 0.05);
        g.addColorStop(0, 'rgba(255,214,140,0.35)'); g.addColorStop(1, 'rgba(255,214,140,0)');
        ctx.shadowBlur = 0; ctx.fillStyle = g; ctx.fillRect(x - W * 0.2, H * 0.3, W * 0.4, H * 0.25);
      }
      ctx.restore();
    }

    // Christmas Pack: Krampus walks the room like the Hunter (same lantern, same rules). Shaggy black fur, goat legs
    // with hooves, tall goat horns, a long red tongue, chains across the chest, bells on the belt, birch rods in one hand.
    drawKrampus(now, W, H) {
      const ctx = this.ctx, m = this.monster;
      const x = m.x * W, f = m.facing;
      const walkT = now / 260;
      const stride = m.moving ? Math.sin(walkT) : 0;
      const bob = m.moving ? Math.abs(Math.cos(walkT)) * H * 0.012 : Math.sin(now / 500) * H * 0.004;
      const hipY = H * 0.6 - bob, shoulderY = H * 0.28 - bob, headY = H * 0.18 - bob, hemY = hipY + H * 0.06;
      ctx.save();
      ctx.fillStyle = ctx.strokeStyle = KRAMPUS_FUR;
      ctx.shadowColor = 'rgba(255, 110, 70, 0.45)';
      ctx.shadowBlur = m.back ? 10 : 22;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // goat legs: furry thigh, thin shin bent backwards at the hock, black hoof
      for (const side of [-1, 1]) {
        const sw = stride * side, hip = x + side * W * 0.025;
        const knee = { x: hip + sw * W * 0.05 + f * W * 0.016, y: H * 0.77 };
        const hock = { x: hip + sw * W * 0.07 - f * W * 0.012, y: H * 0.89 };
        const foot = { x: hip + sw * W * 0.09, y: H * 0.985 };
        ctx.lineWidth = W * 0.034; ctx.beginPath(); ctx.moveTo(hip, hipY); ctx.lineTo(knee.x, knee.y); ctx.stroke();
        ctx.lineWidth = W * 0.013; ctx.beginPath(); ctx.moveTo(knee.x, knee.y); ctx.lineTo(hock.x, hock.y); ctx.lineTo(foot.x, foot.y); ctx.stroke();
        ctx.fillStyle = '#030303';
        ctx.beginPath(); ctx.moveTo(foot.x - W * 0.013, H); ctx.lineTo(foot.x - W * 0.008, foot.y - H * 0.022); ctx.lineTo(foot.x + W * 0.009, foot.y - H * 0.022); ctx.lineTo(foot.x + W * 0.015, H); ctx.closePath(); ctx.fill();
        ctx.fillStyle = KRAMPUS_FUR;
      }
      // shaggy body: jagged fur along the sides and a ragged hem over the hips
      const N = 12, edge = (side) => {
        const pts = [];
        for (let i = 0; i <= N; i++) {
          const t = i / N, y = shoulderY + (hemY - shoulderY) * t;
          const wdt = W * (0.05 + 0.025 * Math.sin(t * Math.PI));
          const shag = (i % 2 ? 1 : -0.3) * W * 0.011 * (1 + 0.25 * Math.sin(now / 280 + i * 1.7));
          pts.push([x + side * (wdt + shag), y]);
        }
        return pts;
      };
      ctx.beginPath();
      edge(-1).forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      for (let i = 0; i <= 8; i++) ctx.lineTo(x - W * 0.07 + (W * 0.14 * i) / 8, hemY + (i % 2 ? H * 0.035 : 0)); // ragged hem
      edge(1).reverse().forEach(([px, py]) => ctx.lineTo(px, py));
      ctx.closePath(); ctx.fill();
      // head: long goat face pushed forward, ears sticking out sideways, tall horns
      const hx = x + f * W * 0.015;
      ctx.beginPath(); ctx.ellipse(hx, headY, W * 0.036, H * 0.07, 0, 0, TAU); ctx.fill();
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(hx + side * W * 0.03, headY - H * 0.035); ctx.lineTo(hx + side * W * 0.07, headY - H * 0.02); ctx.lineTo(hx + side * W * 0.032, headY - H * 0.005); ctx.closePath(); ctx.fill();
      }
      this.krampusHorns(hx, headY - H * 0.05, W * 0.026, W * 0.011);
      // chains over the chest and bells on the belt
      ctx.save(); ctx.shadowBlur = 0;
      ctx.strokeStyle = 'rgba(150, 156, 168, 0.9)'; ctx.lineWidth = W * 0.003;
      for (let i = 0; i <= 9; i++) {
        const t = i / 9, cx = x - W * 0.05 + W * 0.1 * t, cy = shoulderY + H * 0.03 + (hipY - shoulderY - H * 0.06) * t + Math.sin(t * Math.PI) * H * 0.02;
        ctx.beginPath(); ctx.ellipse(cx, cy, W * 0.007, H * 0.007, i % 2 ? 0.6 : -0.6, 0, TAU); ctx.stroke();
      }
      ctx.fillStyle = '#c9a23a';
      for (let i = -1; i <= 1; i++) {
        const swing = m.moving ? Math.sin(walkT * 2 + i) * W * 0.004 : 0;
        ctx.beginPath(); ctx.arc(x + i * W * 0.025 + swing, hipY + H * 0.01, W * 0.006, 0, TAU); ctx.fill();
      }
      ctx.restore();
      // arms: the lantern arm reaching forward, the other hanging with a bundle of birch rods
      ctx.lineWidth = W * 0.016;
      const lx = (m.x + 0.075 * f) * W, ly = H * 0.42;
      if (!m.back) { ctx.beginPath(); ctx.moveTo(x + f * W * 0.045, shoulderY + H * 0.02); ctx.quadraticCurveTo(x + f * W * 0.08, H * 0.3, lx, ly); ctx.stroke(); }
      const hang = x - f * W * 0.05, hand = { x: hang - stride * W * 0.03, y: H * 0.6 };
      ctx.beginPath(); ctx.moveTo(hang, shoulderY + H * 0.02); ctx.quadraticCurveTo(hang - f * W * 0.025, H * 0.4, hand.x, hand.y); ctx.stroke();
      ctx.save(); ctx.shadowBlur = 0; ctx.strokeStyle = '#4a3523'; ctx.lineWidth = W * 0.0025;
      for (let i = 0; i < 7; i++) {
        const a = Math.PI / 2 + (i - 3) * 0.09 - f * 0.15;
        ctx.beginPath(); ctx.moveTo(hand.x, hand.y - H * 0.04); ctx.lineTo(hand.x + Math.cos(a) * H * 0.2, hand.y + Math.sin(a) * H * 0.2); ctx.stroke();
      }
      ctx.restore();
      if (!m.back) {
        // long red tongue lolling down to the chest
        const sway = Math.sin(now / 400) * W * 0.008;
        ctx.save(); ctx.shadowBlur = 0; ctx.strokeStyle = '#b01e2a'; ctx.lineWidth = W * 0.01;
        ctx.beginPath(); ctx.moveTo(hx + f * W * 0.004, headY + H * 0.045);
        ctx.quadraticCurveTo(hx + f * W * 0.02 + sway, headY + H * 0.1, hx + f * W * 0.008 + sway * 1.5, headY + H * 0.16); ctx.stroke();
        ctx.restore();
        // red glowing eyes and the lantern
        ctx.fillStyle = '#ff6a3a'; ctx.shadowColor = '#ff3a1a'; ctx.shadowBlur = 18;
        for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(hx + side * W * 0.014 + f * W * 0.006, headY - H * 0.012, W * 0.008, H * 0.006, side * 0.35, 0, TAU); ctx.fill(); }
        ctx.shadowBlur = 30; ctx.fillStyle = '#fff2c4';
        ctx.beginPath(); ctx.arc(lx, ly, W * 0.012, 0, TAU); ctx.fill();
      } else {
        const g = ctx.createRadialGradient(x - f * W * 0.06, H * 0.42, 0, x - f * W * 0.06, H * 0.42, W * 0.05);
        g.addColorStop(0, 'rgba(255,214,140,0.35)'); g.addColorStop(1, 'rgba(255,214,140,0)');
        ctx.shadowBlur = 0; ctx.fillStyle = g; ctx.fillRect(x - W * 0.2, H * 0.3, W * 0.4, H * 0.25);
      }
      ctx.restore();
    }
    // Eye colour of the finale's big head: Santa red, Rudolf pale, the zombie one green eye and one dead white one.
    eyeColor(side) {
      switch (this.s.monster) {
        case 'santa': return '#ff5a3a';
        case 'patient': return '#ff3a2a';
        case 'crawler': return '#9feaff';
        case 'rudolf': return '#f4f0dc';
        case 'zombie': return side < 0 ? '#c8ff9a' : '#e8e8e0';
        default: return '#ffe36b';
      }
    }
    // On top of the finale's head (top centre cx, top; size s): Santa's hat, Rudolf's antlers, the zombie's stringy
    // hair. Returns false for monsters that have horns instead.
    headTop(cx, top, s) {
      const ctx = this.ctx, mon = this.s.monster;
      ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      if (mon === 'santa') {
        ctx.fillStyle = SANTA_RED;
        ctx.beginPath(); ctx.moveTo(cx - s * 1.15, top + s * 0.35); ctx.quadraticCurveTo(cx - s * 0.2, top - s * 1.4, cx + s * 1.25, top - s * 0.7); ctx.lineTo(cx + s * 1.15, top + s * 0.35); ctx.closePath(); ctx.fill();
        ctx.fillStyle = SANTA_FUR;
        ctx.beginPath(); ctx.ellipse(cx, top + s * 0.32, s * 1.3, s * 0.24, 0, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(cx + s * 1.25, top - s * 0.7, s * 0.22, 0, TAU); ctx.fill();
      } else if (mon === 'rudolf') {
        ctx.strokeStyle = '#3a2c1e'; ctx.lineWidth = s * 0.13;
        for (const side of [-1, 1]) {
          const bx = cx + side * s * 0.5, by = top + s * 0.2, tx = cx + side * s * 1.9, ty = top - s * 1.3;
          ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(cx + side * s * 1.6, top, tx, ty); ctx.stroke();
          for (let i = 1; i <= 3; i++) {
            const q = i / 4, px = lerp(bx, tx, q) + side * s * 0.15, py = lerp(by, ty, q) + s * 0.1;
            ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - side * s * 0.05, py - s * 0.55); ctx.stroke();
          }
        }
      } else if (mon === 'patient') {
        ctx.strokeStyle = 'rgba(30, 10, 10, 0.85)'; ctx.lineWidth = Math.max(1.5, s * 0.03); // a stitched seam over the bald head
        ctx.beginPath(); ctx.moveTo(cx - s * 0.5, top + s * 0.9); ctx.quadraticCurveTo(cx + s * 0.1, top + s * 0.2, cx + s * 0.7, top + s * 0.7); ctx.stroke();
        for (let i = 0; i < 8; i++) { const q = i / 7, x0 = lerp(cx - s * 0.45, cx + s * 0.65, q), y0 = top + s * (0.85 - 0.6 * Math.sin(q * Math.PI)); ctx.beginPath(); ctx.moveTo(x0 - s * 0.03, y0 - s * 0.07); ctx.lineTo(x0 + s * 0.03, y0 + s * 0.07); ctx.stroke(); }
      } else if (mon === 'zombie') {
        ctx.strokeStyle = '#0c0c0c'; ctx.lineWidth = Math.max(1.5, s * 0.03);
        for (let i = 0; i < 9; i++) {
          const x0 = cx - s * 0.7 + i * s * 0.17;
          ctx.beginPath(); ctx.moveTo(x0, top + s * 0.15); ctx.quadraticCurveTo(x0 + s * 0.1, top + s * 0.5, x0 - s * 0.05, top + s * (0.7 + (i % 3) * 0.15)); ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(60, 15, 15, 0.8)'; ctx.lineWidth = Math.max(1.5, s * 0.025); // stitches across the forehead
        ctx.beginPath(); ctx.moveTo(cx - s * 0.6, top + s * 0.75); ctx.lineTo(cx + s * 0.3, top + s * 0.6); ctx.stroke();
        for (let i = 0; i < 6; i++) { const x0 = cx - s * 0.55 + i * s * 0.16, y0 = top + s * 0.74 - i * s * 0.027; ctx.beginPath(); ctx.moveTo(x0, y0 - s * 0.06); ctx.lineTo(x0, y0 + s * 0.06); ctx.stroke(); }
      } else { ctx.restore(); return false; }
      ctx.restore();
      return true;
    }
    // Krampus's goat horns: up from the top of the head (cx, y), out, back in and up to a point; `s` = head size.
    krampusHorns(cx, y, s, lw) {
      const ctx = this.ctx;
      ctx.save();
      ctx.lineCap = 'round';
      for (const side of [-1, 1]) {
        const p = [cx + side * s * 0.5, y, cx + side * s * 2.4, y - s * 0.6, cx + side * s * 1.4, y - s * 2.2, cx + side * s * 2.5, y - s * 2.7];
        for (const [w, color] of [[lw * 1.6, KRAMPUS_FUR], [lw * 0.7, '#3a2a1e']]) { // dark horn, a faint ridge along it
          ctx.strokeStyle = color; ctx.lineWidth = w;
          ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.bezierCurveTo(p[2], p[3], p[4], p[5], p[6], p[7]); ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Christmas Pack: a fat, evil Santa. Waddles slowly side to side, a big gift sack over his shoulder, a lantern in
    // the other hand, red glowing eyes over a white beard. When he catches you he swings the sack at you.
    drawSanta(now, W, H) {
      const ctx = this.ctx, m = this.monster, x = m.x * W, f = m.facing;
      const walkT = now / 340;
      const sway = m.moving ? Math.sin(walkT) * 0.06 : Math.sin(now / 700) * 0.015; // the waddle, around his feet
      const bob = m.moving ? Math.abs(Math.cos(walkT)) * H * 0.01 : Math.sin(now / 600) * H * 0.003;
      const lamp = this.pose(now), lx = lamp.x * W, ly = lamp.y * H;
      const bodyY = H * 0.63 - bob, shoulderY = H * 0.47 - bob, hx = x + f * W * 0.012, hy = H * 0.355 - bob;
      ctx.save();
      ctx.translate(x, H); ctx.rotate(sway); ctx.translate(-x, -H);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(255, 90, 70, 0.45)'; ctx.shadowBlur = m.back ? 10 : 22;
      const sack = () => {
        ctx.save();
        ctx.fillStyle = '#3b2a1a';
        ctx.beginPath(); ctx.ellipse(x - f * W * 0.08, H * 0.5 - bob, W * 0.07, H * 0.13, -f * 0.35, 0, TAU); ctx.fill();
        ctx.strokeStyle = '#6b5236'; ctx.lineWidth = W * 0.005; ctx.shadowBlur = 0; // the tie and a patch
        ctx.beginPath(); ctx.moveTo(x - f * W * 0.04, H * 0.39 - bob); ctx.lineTo(x - f * W * 0.06, H * 0.42 - bob); ctx.stroke();
        ctx.strokeRect(x - f * W * 0.11 - W * 0.012, H * 0.52 - bob, W * 0.024, H * 0.03);
        ctx.restore();
      };
      if (!m.back) sack(); // behind him, unless we see his back
      // short legs in black boots
      for (const side of [-1, 1]) {
        const step = m.moving ? Math.sin(walkT) * side * W * 0.018 : 0;
        const hip = x + side * W * 0.035, foot = x + side * W * 0.04 + step;
        ctx.strokeStyle = '#3a080c'; ctx.lineWidth = W * 0.036;
        ctx.beginPath(); ctx.moveTo(hip, H * 0.78 - bob); ctx.lineTo(foot, H * 0.95); ctx.stroke();
        ctx.fillStyle = '#050505';
        ctx.beginPath(); ctx.ellipse(foot + f * W * 0.008, H * 0.968, W * 0.03, H * 0.022, 0, 0, TAU); ctx.fill();
      }
      // the fat body
      ctx.fillStyle = SANTA_RED;
      ctx.beginPath(); ctx.ellipse(x, bodyY, W * 0.088, H * 0.19, 0, 0, TAU); ctx.fill();
      ctx.save();
      ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.ellipse(x, bodyY, W * 0.088, H * 0.19, 0, 0, TAU); ctx.clip();
      ctx.fillStyle = '#0b0607'; ctx.fillRect(x - W * 0.1, bodyY + H * 0.02, W * 0.2, H * 0.032); // belt
      if (!m.back) {
        ctx.fillStyle = '#c9a23a'; ctx.fillRect(x + f * W * 0.02 - W * 0.012, bodyY + H * 0.014, W * 0.024, H * 0.044); // buckle
        ctx.fillStyle = SANTA_FUR; ctx.fillRect(x + f * W * 0.025 - W * 0.008, bodyY - H * 0.2, W * 0.016, H * 0.21); // fur down the front
      }
      ctx.fillStyle = SANTA_FUR; ctx.fillRect(x - W * 0.1, bodyY + H * 0.16, W * 0.2, H * 0.04); // fur hem
      ctx.restore();
      // arms: one up holding the sack, the other out with the lantern (none while his back is turned)
      ctx.strokeStyle = SANTA_RED; ctx.lineWidth = W * 0.026;
      ctx.beginPath(); ctx.moveTo(x - f * W * 0.06, shoulderY); ctx.quadraticCurveTo(x - f * W * 0.085, H * 0.43 - bob, x - f * W * 0.045, H * 0.39 - bob); ctx.stroke();
      if (!m.back) {
        ctx.beginPath(); ctx.moveTo(x + f * W * 0.06, shoulderY); ctx.quadraticCurveTo(x + f * W * 0.09, H * 0.5, lx - f * W * 0.012, ly - H * 0.02); ctx.stroke();
        ctx.fillStyle = SANTA_FUR; ctx.beginPath(); ctx.arc(lx - f * W * 0.014, ly - H * 0.022, W * 0.012, 0, TAU); ctx.fill(); // cuff
      }
      // head
      ctx.fillStyle = '#2b1a16';
      ctx.beginPath(); ctx.arc(hx, hy, W * 0.034, 0, TAU); ctx.fill();
      ctx.save(); ctx.shadowBlur = 0;
      // beard (seen from the front) or white hair (from the back)
      ctx.fillStyle = SANTA_FUR;
      ctx.beginPath();
      if (!m.back) {
        ctx.moveTo(hx - W * 0.036, hy - H * 0.004);
        ctx.quadraticCurveTo(hx - W * 0.04, hy + H * 0.09, hx + f * W * 0.008, hy + H * 0.13);
        ctx.quadraticCurveTo(hx + W * 0.044, hy + H * 0.08, hx + W * 0.036, hy - H * 0.004);
        ctx.quadraticCurveTo(hx, hy + H * 0.02, hx - W * 0.036, hy - H * 0.004);
      } else ctx.ellipse(hx, hy + H * 0.01, W * 0.034, H * 0.03, 0, 0, Math.PI);
      ctx.fill();
      // hat: red, flopping back, white brim and pompom
      ctx.fillStyle = SANTA_RED;
      ctx.beginPath(); ctx.moveTo(hx - W * 0.036, hy - H * 0.03);
      ctx.quadraticCurveTo(hx - f * W * 0.01, hy - H * 0.13, hx - f * W * 0.07, hy - H * 0.06);
      ctx.lineTo(hx + W * 0.036, hy - H * 0.03); ctx.closePath(); ctx.fill();
      ctx.fillStyle = SANTA_FUR;
      ctx.beginPath(); ctx.ellipse(hx, hy - H * 0.032, W * 0.04, H * 0.014, 0, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(hx - f * W * 0.07, hy - H * 0.055, W * 0.011, 0, TAU); ctx.fill();
      if (!m.back) {
        // a crooked grin of teeth in the beard
        ctx.fillStyle = '#1a0606'; ctx.beginPath(); ctx.ellipse(hx + f * W * 0.006, hy + H * 0.035, W * 0.016, H * 0.008, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = '#e8dcc0';
        for (let i = -2; i <= 2; i++) { ctx.beginPath(); ctx.moveTo(hx + f * W * 0.006 + i * W * 0.006 - W * 0.002, hy + H * 0.03); ctx.lineTo(hx + f * W * 0.006 + i * W * 0.006 + W * 0.002, hy + H * 0.03); ctx.lineTo(hx + f * W * 0.006 + i * W * 0.006, hy + H * 0.04); ctx.fill(); }
      }
      ctx.restore();
      if (m.back) sack(); // seen from behind: the sack on his back
      if (!m.back) {
        ctx.fillStyle = '#ff5a3a'; ctx.shadowColor = '#ff2a1a'; ctx.shadowBlur = 18;
        for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(hx + side * W * 0.013 + f * W * 0.006, hy - H * 0.008, W * 0.008, H * 0.006, -side * 0.35, 0, TAU); ctx.fill(); }
      }
      ctx.restore();
      // The lantern, at exactly the beam's origin (outside the waddle).
      ctx.save();
      if (!m.back) {
        ctx.fillStyle = '#fff2c4'; ctx.shadowColor = 'rgba(255, 205, 120, 0.9)'; ctx.shadowBlur = 30;
        ctx.beginPath(); ctx.arc(lx, ly, W * 0.012, 0, TAU); ctx.fill();
      } else {
        const g = ctx.createRadialGradient(x - f * W * 0.07, H * 0.5, 0, x - f * W * 0.07, H * 0.5, W * 0.05);
        g.addColorStop(0, 'rgba(255,214,140,0.35)'); g.addColorStop(1, 'rgba(255,214,140,0)');
        ctx.fillStyle = g; ctx.fillRect(x - W * 0.2, H * 0.35, W * 0.4, H * 0.3);
      }
      ctx.restore();
    }

    // Christmas Pack: Rudolf, a monster reindeer. Gallops fast, jagged antlers, and his glowing red nose is the light.
    // Before a charge he stops and paws the floor, head down; then he runs across the room antlers first.
    drawRudolf(now, W, H) {
      const ctx = this.ctx, m = this.monster, x = m.x * W, f = m.facing;
      const bob = this.gallopBob(now) * H, t = now / 105, low = m.low ? H * 0.06 : 0;
      const nose = this.pose(now), nx = nose.x * W, ny = nose.y * H;
      const bodyY = H * 0.665 - bob, hipY = H * 0.69 - bob;
      ctx.save();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.fillStyle = ctx.strokeStyle = '#24180f';
      ctx.shadowColor = 'rgba(255, 70, 60, 0.4)'; ctx.shadowBlur = 18;
      // four thin legs: a gallop (front and back pairs out of step), or one front hoof pawing the floor
      const legs = [[0.062, 0], [0.05, 0.6], [-0.06, Math.PI], [-0.072, Math.PI + 0.6]];
      legs.forEach(([dx, ph], i) => {
        let a = m.moving ? Math.sin(t + ph) * 0.55 : 0;
        if (m.paw && i === 0) a = 0.5 + Math.sin(now / 110) * 0.5; // scraping forward and back
        const hx0 = x + f * W * dx, kx = hx0 + f * Math.sin(a) * H * 0.12, ky = hipY + Math.cos(a) * H * 0.12;
        const fx = kx + f * Math.sin(a * 0.4 - 0.2) * H * 0.15, fy = Math.min(H * 0.975, ky + H * 0.15 - (m.paw && i === 0 ? Math.max(0, Math.sin(now / 110)) * H * 0.03 : 0));
        ctx.lineWidth = W * 0.011;
        ctx.beginPath(); ctx.moveTo(hx0, hipY - H * 0.02); ctx.lineTo(kx, ky); ctx.lineTo(fx, fy); ctx.stroke();
        ctx.fillStyle = '#050403'; ctx.beginPath(); ctx.ellipse(fx, fy, W * 0.008, H * 0.008, 0, 0, TAU); ctx.fill();
      });
      // body, with ribs showing through the thin hide
      ctx.fillStyle = '#24180f';
      ctx.beginPath(); ctx.ellipse(x, bodyY, W * 0.085, H * 0.07, 0, 0, TAU); ctx.fill();
      ctx.save(); ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(120, 95, 70, 0.45)'; ctx.lineWidth = W * 0.003;
      for (let i = 0; i < 4; i++) { const rx = x + f * W * (0.0 + i * 0.015); ctx.beginPath(); ctx.arc(rx, bodyY - H * 0.01, H * 0.045, 0.4 * Math.PI, 0.85 * Math.PI); ctx.stroke(); }
      ctx.restore();
      // short tail
      ctx.lineWidth = W * 0.008; ctx.beginPath(); ctx.moveTo(x - f * W * 0.085, bodyY - H * 0.03); ctx.lineTo(x - f * W * 0.1, bodyY - H * 0.05 + Math.sin(t) * H * 0.01); ctx.stroke();
      // neck up to the head (lower when he's about to charge)
      const headX = nx - f * W * 0.028, headY = ny - H * 0.022;
      ctx.lineWidth = W * 0.03;
      ctx.beginPath(); ctx.moveTo(x + f * W * 0.06, bodyY - H * 0.03); ctx.quadraticCurveTo(x + f * W * 0.085, H * 0.56 - bob + low * 0.5, headX - f * W * 0.012, headY); ctx.stroke();
      // a collar with a bell
      ctx.save(); ctx.shadowBlur = 0; ctx.fillStyle = '#c9a23a';
      ctx.beginPath(); ctx.arc(x + f * W * 0.08, H * 0.6 - bob + low * 0.5, W * 0.006, 0, TAU); ctx.fill(); ctx.restore();
      // head: long, pointing at the nose
      ctx.beginPath(); ctx.ellipse(headX, headY, W * 0.032, H * 0.026, f * (m.low ? 0.6 : 0.35), 0, TAU); ctx.fill();
      // jagged antlers: up and back, or swung forward when the head is down
      ctx.save(); ctx.strokeStyle = '#3a2c1e'; ctx.lineWidth = W * 0.006; ctx.shadowBlur = 8;
      for (const off of [-0.006, 0.008]) {
        const bx = headX - f * W * 0.012 + off * W, by = headY - H * 0.022;
        const tipX = bx + f * W * (m.low ? 0.08 : -0.085), tipY = by - H * (m.low ? 0.08 : 0.12);
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(bx - f * W * 0.03, by - H * 0.08, tipX, tipY); ctx.stroke();
        for (let k = 1; k <= 3; k++) { // tines along the beam
          const q = k / 4, px = bx + (tipX - bx) * q - f * W * 0.012 * Math.sin(q * Math.PI), py = by + (tipY - by) * q;
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + f * W * (0.012 + k * 0.004), py - H * (0.05 - k * 0.008)); ctx.stroke();
        }
      }
      ctx.restore();
      // a pale mad eye, and the red nose: the light
      ctx.fillStyle = '#f4f0dc'; ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 10;
      ctx.beginPath(); ctx.arc(headX - f * W * 0.004, headY - H * 0.009, W * 0.005, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ff3b2f'; ctx.shadowColor = '#ff1a0a'; ctx.shadowBlur = 38;
      ctx.beginPath(); ctx.arc(nx, ny, W * 0.012, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd0c0'; ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(nx - W * 0.003, ny - H * 0.004, W * 0.004, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // A zombie crawling across the floor, dragging its legs, a miner's head lamp strapped on. Leaves a dark wet trail.
    // When it stops it rises up on its arms and stares; when it catches you it grabs you and you start turning.
    drawZombie(now, W, H) {
      const ctx = this.ctx, m = this.monster, x = m.x * W, f = m.facing, r = this.rise;
      const t = now / 420, ground = H * 0.975;
      const lamp = this.pose(now), lx = lamp.x * W, ly = lamp.y * H;
      const hip = { x: x - f * W * 0.07, y: H * 0.925 - r * H * 0.03 };
      const sh = { x: x + f * W * 0.03, y: H * 0.875 - r * H * 0.15 };
      const head = { x: lx - f * W * 0.016, y: ly + H * 0.004 };
      ctx.save();
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = 'rgba(170, 255, 150, 0.3)'; ctx.shadowBlur = 16;
      // legs dragged behind, limp, one twisted the wrong way
      ctx.strokeStyle = '#1b1d22'; ctx.lineWidth = W * 0.022;
      for (const [len, lift] of [[0.2, 0], [0.17, 0.015]]) {
        const drag = m.moving ? Math.sin(t * 0.5 + len * 20) * W * 0.004 : 0;
        ctx.beginPath(); ctx.moveTo(hip.x, hip.y); ctx.quadraticCurveTo(hip.x - f * W * len * 0.5, ground - H * 0.01 - lift * H, hip.x - f * W * len + drag, ground - lift * H * 0.5); ctx.stroke();
      }
      // torso in a torn shirt
      ctx.strokeStyle = '#25292b'; ctx.lineWidth = W * 0.05;
      ctx.beginPath(); ctx.moveTo(hip.x, hip.y); ctx.lineTo(sh.x, sh.y); ctx.stroke();
      ctx.save(); ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(70, 20, 20, 0.7)'; ctx.lineWidth = W * 0.004; // a bloody tear
      ctx.beginPath(); ctx.moveTo(lerp(hip.x, sh.x, 0.3), lerp(hip.y, sh.y, 0.3) - H * 0.01); ctx.lineTo(lerp(hip.x, sh.x, 0.55), lerp(hip.y, sh.y, 0.55) + H * 0.008); ctx.stroke();
      ctx.restore();
      // arms: pulling itself along (hands reaching forward in turn), or pushing up when it rises
      ctx.strokeStyle = ZOMBIE_SKIN; ctx.lineWidth = W * 0.014;
      for (const ph of [0, Math.PI]) {
        const reach = m.moving ? (Math.sin(t + ph) + 1) / 2 : 0.5;
        const hand = r > 0.05 ? { x: sh.x + f * W * (ph ? 0.05 : 0.02), y: ground - H * 0.005 }
          : { x: sh.x + f * W * (0.05 + 0.06 * reach), y: ground - H * 0.006 - (1 - reach) * H * 0.02 };
        const elbow = { x: (sh.x + hand.x) / 2 - f * W * 0.01, y: Math.min(sh.y, hand.y) - H * (r > 0.05 ? 0.01 : 0.035) };
        ctx.beginPath(); ctx.moveTo(sh.x, sh.y); ctx.lineTo(elbow.x, elbow.y); ctx.lineTo(hand.x, hand.y); ctx.stroke();
        ctx.save(); ctx.lineWidth = W * 0.004; // bony fingers clawing the floor
        for (let k = -1; k <= 1; k++) { ctx.beginPath(); ctx.moveTo(hand.x, hand.y); ctx.lineTo(hand.x + f * W * 0.014, hand.y + k * H * 0.006); ctx.stroke(); }
        ctx.restore();
      }
      // head, hanging jaw
      ctx.fillStyle = ZOMBIE_SKIN;
      ctx.beginPath(); ctx.ellipse(head.x, head.y, W * 0.027, H * 0.034, f * 0.3, 0, TAU); ctx.fill();
      ctx.save(); ctx.shadowBlur = 0;
      ctx.fillStyle = '#140808';
      ctx.beginPath(); ctx.ellipse(head.x + f * W * 0.012, head.y + H * 0.03, W * 0.011, H * 0.016 + Math.abs(Math.sin(now / 300)) * H * 0.006, f * 0.3, 0, TAU); ctx.fill();
      ctx.fillStyle = '#cfc6a4';
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(head.x + f * W * (0.006 + k * 0.006), head.y + H * 0.018); ctx.lineTo(head.x + f * W * (0.009 + k * 0.006), head.y + H * 0.028); ctx.lineTo(head.x + f * W * (0.012 + k * 0.006), head.y + H * 0.018); ctx.fill(); }
      // stringy hair
      ctx.strokeStyle = '#0c0c0c'; ctx.lineWidth = W * 0.002;
      for (let k = 0; k < 6; k++) { ctx.beginPath(); ctx.moveTo(head.x - f * W * 0.015 + k * W * 0.003, head.y - H * 0.03); ctx.lineTo(head.x - f * W * 0.03 + k * W * 0.002, head.y + H * 0.005 + (k % 2) * H * 0.01); ctx.stroke(); }
      // the head lamp strap
      ctx.strokeStyle = '#111'; ctx.lineWidth = W * 0.005;
      ctx.beginPath(); ctx.ellipse(head.x, head.y - H * 0.012, W * 0.028, H * 0.008, f * 0.3, 0, TAU); ctx.stroke();
      ctx.restore();
      // one glowing eye, one dead white eye
      ctx.fillStyle = '#c8ff9a'; ctx.shadowColor = '#9dff6a'; ctx.shadowBlur = 14;
      ctx.beginPath(); ctx.arc(head.x + f * W * 0.012, head.y + H * 0.002, W * 0.005, 0, TAU); ctx.fill();
      ctx.fillStyle = '#e8e8e0'; ctx.shadowBlur = 0;
      ctx.beginPath(); ctx.arc(head.x + f * W * 0.001, head.y + H * 0.004, W * 0.004, 0, TAU); ctx.fill();
      // the lamp: the light
      ctx.fillStyle = '#f2ffe8'; ctx.shadowColor = 'rgba(200, 255, 180, 0.9)'; ctx.shadowBlur = 28;
      ctx.beginPath(); ctx.arc(lx, ly, W * 0.008, 0, TAU); ctx.fill();
      ctx.restore();
    }

    // The zombie's trail on the floor: dark and wet, fading after about 12 s.
    drawTrail(now, W, H) {
      const ctx = this.ctx;
      this.trail = this.trail.filter((p) => now - p.t < 12000);
      ctx.save();
      for (const p of this.trail) {
        const a = 1 - (now - p.t) / 12000;
        ctx.fillStyle = `rgba(45, 8, 10, ${0.65 * a})`;
        ctx.beginPath(); ctx.ellipse(p.x * W, H * 0.972, W * 0.018 * p.w, H * 0.007, 0, 0, TAU); ctx.fill();
        ctx.fillStyle = `rgba(130, 180, 100, ${0.18 * a})`; // a slimy glisten
        ctx.beginPath(); ctx.ellipse(p.x * W, H * 0.97, W * 0.009 * p.w, H * 0.0025, 0, 0, TAU); ctx.fill();
      }
      ctx.restore();
    }

    // Caught by the zombie: the face turns a little greener with every bite, dark rings round the eyes, veins.
    drawZombified(now, face, W, H) {
      const p = this.facePoints(face, W, H);
      if (!p) return;
      const ctx = this.ctx, k = Math.min(3, this.zombified) / 3;
      const cy = (p.eyesY + p.mouthY) / 2;
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.fillStyle = `rgba(110, 170, 90, ${0.25 + 0.45 * k})`;
      ctx.beginPath(); ctx.ellipse(p.cx, cy, p.w * 0.62, p.h * 0.72, 0, 0, TAU); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(25, 35, 15, ${0.3 * k + 0.1})`;
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(p.cx + side * p.w * 0.2, p.eyesY, p.w * 0.12, p.h * 0.065, 0, 0, TAU); ctx.fill(); }
      ctx.strokeStyle = `rgba(40, 70, 30, ${0.5 * k})`; ctx.lineWidth = Math.max(1, p.w * 0.008);
      for (const side of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(p.cx + side * p.w * 0.38, p.mouthY);
        ctx.lineTo(p.cx + side * p.w * 0.3, (p.eyesY + p.mouthY) / 2); ctx.lineTo(p.cx + side * p.w * 0.34, p.eyesY + p.h * 0.05); ctx.stroke();
      }
      ctx.restore();
    }

    // Santa caught you: the gift sack swings in from the side and slams into your face, presents fly everywhere.
    drawSackSlam(now, W, H) {
      const ctx = this.ctx, t = now - this.t0, hit = 480;
      if (t > hit && !this.hitDone) { this.hitDone = true; MC.sfx.thud(); }
      const b = this.eatBox ? { x: 1 - this.eatBox.x - this.eatBox.w, y: this.eatBox.y, w: this.eatBox.w, h: this.eatBox.h } : { x: 0.3, y: 0.25, w: 0.4, h: 0.5 };
      const fx = (b.x + b.w / 2) * W, fy = (b.y + b.h / 2) * H;
      ctx.save();
      if (t > hit && t < hit + 350) ctx.translate(rand(-16, 16), rand(-16, 16));
      // the swing: from the top corner on an arc to the face, getting bigger
      const k = Math.min(1, t / hit), e = k * k;
      const from = fx < W / 2 ? W * 1.1 : -W * 0.1;
      const sx = lerp(from, fx, e), sy = lerp(-H * 0.2, fy, Math.sin(e * Math.PI / 2)), size = lerp(W * 0.12, W * 0.32, e);
      if (t > hit) { ctx.fillStyle = `rgba(200, 20, 30, ${Math.max(0, 0.5 - (t - hit) / 2200)})`; ctx.fillRect(-20, -20, W + 40, H + 40); }
      ctx.fillStyle = '#3b2a1a';
      ctx.beginPath(); ctx.ellipse(sx, sy, size, size * 0.85, k * 1.2, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#6b5236'; ctx.lineWidth = size * 0.05;
      ctx.beginPath(); ctx.moveTo(sx - size * 0.3, sy - size * 0.7); ctx.lineTo(sx + size * 0.2, sy - size * 0.95); ctx.stroke();
      // presents bursting out after the hit
      if (t > hit) {
        const u = (t - hit) / 1100;
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * TAU + 0.3, d = u * W * (0.3 + (i % 3) * 0.12), px = fx + Math.cos(a) * d, py = fy + Math.sin(a) * d + u * u * H * 0.6;
          const s = W * (0.025 + (i % 2) * 0.012);
          ctx.save(); ctx.translate(px, py); ctx.rotate(u * 6 + i);
          ctx.fillStyle = ['#b3121c', '#1e7a3a', '#c9a23a'][i % 3]; ctx.fillRect(-s / 2, -s / 2, s, s);
          ctx.fillStyle = '#efe6d2'; ctx.fillRect(-s * 0.08, -s / 2, s * 0.16, s); ctx.fillRect(-s / 2, -s * 0.08, s, s * 0.16);
          ctx.restore();
        }
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, 0.8 - (t - hit) / 250)})`; ctx.fillRect(-20, -20, W + 40, H + 40); // the impact
      }
      ctx.restore();
    }

    // Rudolf caught you: he charges straight at the camera, antlers first, red nose blazing; the screen cracks.
    drawAntlerCharge(now, W, H) {
      const ctx = this.ctx, t = now - this.t0, hit = 450;
      if (t > hit && !this.hitDone) { this.hitDone = true; MC.sfx.crack(); }
      const k = Math.min(1, t / hit), s = lerp(H * 0.08, H * 0.75, k * k * k), cx = W / 2, cy = H * 0.55;
      ctx.save();
      if (t > hit && t < hit + 400) ctx.translate(rand(-18, 18), rand(-18, 18));
      ctx.fillStyle = `rgba(160, 10, 10, ${Math.min(0.5, t / 900)})`; ctx.fillRect(-20, -20, W + 40, H + 40);
      // the head rushing in: face, two big antlers, the nose
      ctx.fillStyle = '#1c130c'; ctx.strokeStyle = '#2e2216'; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.ellipse(cx, cy, s * 0.42, s * 0.55, 0, 0, TAU); ctx.fill();
      ctx.lineWidth = s * 0.07;
      for (const side of [-1, 1]) {
        const bx = cx + side * s * 0.3, by = cy - s * 0.4, tx = cx + side * s * 1.3, ty = cy - s * 1.1;
        ctx.beginPath(); ctx.moveTo(bx, by); ctx.quadraticCurveTo(cx + side * s * 1.1, cy - s * 0.3, tx, ty); ctx.stroke();
        for (let i = 1; i <= 3; i++) {
          const q = i / 4, px = lerp(bx, tx, q) + side * s * 0.1, py = lerp(by, ty, q) + s * 0.05;
          ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + side * s * 0.05, py - s * 0.35); ctx.stroke();
        }
      }
      ctx.fillStyle = '#f4f0dc'; ctx.shadowColor = '#fff'; ctx.shadowBlur = 20;
      for (const side of [-1, 1]) { ctx.beginPath(); ctx.ellipse(cx + side * s * 0.2, cy - s * 0.12, s * 0.06, s * 0.035, side * 0.4, 0, TAU); ctx.fill(); }
      ctx.fillStyle = '#ff3b2f'; ctx.shadowColor = '#ff1a0a'; ctx.shadowBlur = 60;
      ctx.beginPath(); ctx.arc(cx, cy + s * 0.32, s * 0.13, 0, TAU); ctx.fill();
      ctx.shadowBlur = 0;
      // cracks in the "glass" where the antlers hit
      if (t > hit) {
        ctx.strokeStyle = `rgba(235, 235, 245, ${Math.min(0.85, (t - hit) / 120)})`; ctx.lineWidth = 2;
        for (const [ix, iy] of [[0.3, 0.3], [0.7, 0.28]]) {
          for (let i = 0; i < 9; i++) {
            const a = (i / 9) * TAU + ix * 7, len = W * (0.12 + ((i * 37) % 10) / 40);
            ctx.beginPath(); ctx.moveTo(ix * W, iy * H);
            ctx.lineTo(ix * W + Math.cos(a) * len * 0.5 + 6, iy * H + Math.sin(a) * len * 0.5 - 4); ctx.lineTo(ix * W + Math.cos(a) * len, iy * H + Math.sin(a) * len); ctx.stroke();
          }
        }
        ctx.fillStyle = `rgba(255, 255, 255, ${Math.max(0, 0.75 - (t - hit) / 250)})`; ctx.fillRect(-20, -20, W + 40, H + 40);
      }
      ctx.restore();
    }

    // The zombie caught you: rotting hands reach up from the bottom of the screen and grab your face; green flash.
    drawZombieGrab(now, W, H) {
      const ctx = this.ctx, t = now - this.t0, grab = 520;
      if (t > grab && !this.hitDone) { this.hitDone = true; MC.sfx.groan(0.9, 1); }
      const b = this.eatBox ? { x: 1 - this.eatBox.x - this.eatBox.w, y: this.eatBox.y, w: this.eatBox.w, h: this.eatBox.h } : { x: 0.3, y: 0.25, w: 0.4, h: 0.5 };
      const fx = (b.x + b.w / 2) * W, fy = (b.y + b.h / 2) * H, fw = Math.max(b.w * W, W * 0.2);
      const k = Math.min(1, t / grab), e = 1 - (1 - k) ** 3;
      ctx.save();
      if (t > grab && t < grab + 300) ctx.translate(rand(-10, 10), rand(-10, 10));
      ctx.fillStyle = `rgba(40, 90, 30, ${Math.min(0.45, t / 1200)})`; ctx.fillRect(-20, -20, W + 40, H + 40);
      for (const side of [-1, 1]) {
        const hx = lerp(fx + side * W * 0.35, fx + side * fw * 0.45, e), hy = lerp(H * 1.2, fy, e);
        // arm from the bottom edge
        ctx.strokeStyle = ZOMBIE_SKIN; ctx.lineWidth = W * 0.06; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(fx + side * W * 0.4, H * 1.1); ctx.quadraticCurveTo(fx + side * W * 0.42, (H + hy) / 2, hx, hy + H * 0.04); ctx.stroke();
        // palm and long fingers curling over the face
        ctx.fillStyle = ZOMBIE_SKIN;
        ctx.beginPath(); ctx.ellipse(hx, hy, W * 0.045, H * 0.06, side * 0.4, 0, TAU); ctx.fill();
        ctx.lineWidth = W * 0.013;
        for (let i = 0; i < 4; i++) {
          const a = -Math.PI / 2 - side * (0.2 + i * 0.25), len = W * (0.07 + (i === 1 || i === 2 ? 0.02 : 0)) * (0.6 + 0.4 * e);
          const mx = hx + Math.cos(a) * len * 0.6, my = hy + Math.sin(a) * len * 0.6;
          ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(mx, my); ctx.lineTo(mx - side * len * 0.35 * e, my + len * 0.25 * e); ctx.stroke();
        }
        ctx.save(); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(60, 15, 15, 0.8)'; // a wound on the back of the hand
        ctx.beginPath(); ctx.moveTo(hx - W * 0.015, hy + H * 0.01); ctx.lineTo(hx + W * 0.012, hy + H * 0.02); ctx.stroke(); ctx.restore();
      }
      if (t > grab) { ctx.fillStyle = `rgba(170, 255, 140, ${Math.max(0, 0.6 - (t - grab) / 300)})`; ctx.fillRect(-20, -20, W + 40, H + 40); }
      ctx.restore();
    }

    // Big gift: a huge face fills the frame and looks straight at the streamer.
    drawStare(now, W, H) {
      if (this.s.monster === 'crawler' && this.drawCellarStare && this.drawCellarStare(now, W, H)) return;
      if (this.s.monster === 'patient' && this.drawWardStare(now, W, H)) return;
      const ctx = this.ctx;
      const t = this.phase === 'stareWarn' ? Math.min(1, (now - this.t0) / 900) : 1;
      ctx.save();
      ctx.globalAlpha = t;
      // dark frame around the edges (the monster's head)
      const g = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.32, W / 2, H * 0.55, W * 0.62);
      g.addColorStop(0, 'rgba(7,8,11,0)'); g.addColorStop(1, 'rgba(7,8,11,0.97)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      // eyes at the top
      const blink = this.phase === 'stare' && (now - this.t0) % 2200 < 120 ? 0.15 : 1;
      ctx.fillStyle = '#ffe36b'; ctx.shadowColor = '#ffcf3a'; ctx.shadowBlur = 40;
      for (const ex of [0.3, 0.7]) {
        ctx.beginPath(); ctx.ellipse(W * ex, H * 0.12, W * 0.07, H * 0.06 * blink, 0, 0, TAU); ctx.fill();
      }
      ctx.shadowBlur = 0; ctx.fillStyle = '#07080b';
      for (const ex of [0.3, 0.7]) {
        ctx.beginPath(); ctx.ellipse(W * ex, H * 0.12, W * 0.012, H * 0.05 * blink, 0, 0, TAU); ctx.fill();
      }
      // teeth along the bottom
      this.teeth(0, W, H, H * 0.12, true);
      ctx.restore();
    }

    // Ward 13's big gift: the patient, huge, leans in behind the streamer and stares into the camera over their head,
    // its eyes glowing red. Drawn behind the streamer (the lunge picture, its head near the top).
    drawWardStare(now, W, H) {
      const im = this.photos('ward13')['walker-3'];
      if (!im || !im.complete || !im.naturalWidth) return false;
      const ctx = this.ctx, t = this.phase === 'stareWarn' ? Math.min(1, (now - this.t0) / 900) : 1, k = t * t * (3 - 2 * t);
      const g = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.32, W / 2, H * 0.55, W * 0.62);
      g.addColorStop(0, 'rgba(6,4,4,0)'); g.addColorStop(1, `rgba(6,4,4,${0.95 * k})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const head = [0.428, 0.012, 0.532, 0.25], eye = [0.48, 0.115]; // the middle between its eyes on the lunge picture
      const h = (H * 0.32) / (head[3] - head[1]), w = h / WARD.walker.ar; // the head 0.32 of the screen tall
      const x = W / 2 - ((head[0] + head[2]) / 2) * w + Math.sin(now / 1100) * W * 0.008;
      const y = lerp(-H * 0.45, H * 0.03, k) - head[1] * h;
      this.behind(W, H, 'source-over', (c) => { c.globalAlpha = 0.97; c.drawImage(im, x, y, w, h); });
      if (this.phase === 'stare' && (now - this.t0) % 2600 >= 140) {
        const ex = x + eye[0] * w, ey = y + eye[1] * h, r = w * 0.012;
        if (!this.hiddenAt(ex, ey, W, H)) {
          ctx.save(); ctx.globalCompositeOperation = 'lighter';
          for (const side of [-1, 1]) {
            const gx = ex + side * r * 1.25, gl = ctx.createRadialGradient(gx, ey, 0, gx, ey, r * 2.4);
            gl.addColorStop(0, 'rgba(255,70,50,0.95)'); gl.addColorStop(0.35, 'rgba(255,40,30,0.45)'); gl.addColorStop(1, 'rgba(255,40,30,0)');
            ctx.fillStyle = gl; ctx.fillRect(gx - r * 2.4, ey - r * 2.4, r * 4.8, r * 4.8);
          }
          ctx.restore();
        }
      }
      return true;
    }
    // Row of teeth; `up` = pointing up from the bottom edge at `y`, else pointing down from the top edge.
    teeth(y, W, H, size, up) {
      const ctx = this.ctx;
      const n = 9, w = W / n;
      ctx.fillStyle = '#f3ecd8';
      ctx.strokeStyle = '#6b5a44'; ctx.lineWidth = 2;
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        if (up) { ctx.moveTo(i * w, H - y); ctx.lineTo(i * w + w / 2, H - y - size); ctx.lineTo((i + 1) * w, H - y); }
        else { ctx.moveTo(i * w, y); ctx.lineTo(i * w + w / 2, y + size); ctx.lineTo((i + 1) * w, y); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    }

    // Helpers chained the monster: chains across the top and a cold glow around the frame.
    drawChains(now, W, H) {
      const ctx = this.ctx;
      const left = this.shieldUntil - now;
      ctx.save();
      ctx.globalAlpha = Math.min(1, left / 400);
      const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.35, W / 2, H / 2, W * 0.7);
      g.addColorStop(0, 'rgba(90,170,255,0)'); g.addColorStop(1, 'rgba(90,170,255,0.35)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      ctx.strokeStyle = '#c9d3e0'; ctx.lineWidth = W * 0.008;
      for (const y of [0.1, 0.16]) {
        for (let x = -0.02; x < 1.02; x += 0.045) {
          const sag = Math.sin(x * Math.PI) * 0.025;
          ctx.beginPath();
          ctx.ellipse(x * W, (y + sag) * H, W * 0.022, H * 0.016, ((x * 40) % 2 ? 0.3 : -0.3), 0, Math.PI * 2);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Caught: jaws close over the face, red flash.
    drawJaws(now, W, H) {
      const ctx = this.ctx;
      const t = now - this.t0;
      const close = Math.min(1, t / 450);
      const b = this.eatBox ? { x: 1 - this.eatBox.x - this.eatBox.w, y: this.eatBox.y, w: this.eatBox.w, h: this.eatBox.h } : { x: 0.3, y: 0.25, w: 0.4, h: 0.5 };
      const cy = (b.y + b.h / 2) * H;
      const gap = (1 - close) * H * 0.6;
      ctx.save();
      // red flash
      ctx.fillStyle = `rgba(200, 20, 30, ${Math.max(0, 0.55 - t / 2500)})`;
      ctx.fillRect(0, 0, W, H);
      // upper jaw coming down, lower jaw coming up, meeting at the face
      ctx.fillStyle = '#12090b';
      ctx.fillRect(0, 0, W, cy - gap / 2);
      ctx.fillRect(0, cy + gap / 2, W, H);
      ctx.save(); ctx.translate(0, cy - gap / 2); this.teeth(0, W, H, H * 0.11, false); ctx.restore();
      ctx.save(); ctx.translate(0, cy + gap / 2 - H); this.teeth(0, W, H, H * 0.11, true); ctx.restore();
      ctx.restore();
    }
  }

  MC.LightsOn = LightsOn;
  LightsOn.PHOTO = PHOTO; // basement.js adds its pictures
})(window.MC = window.MC || {});

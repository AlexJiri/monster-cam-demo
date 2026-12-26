// The Basement: The Crawler, a pale woman-like thing that moves like a spider. A photo scene like Ward 13
// (src/scenes/basement): the cellar is a painted picture, the streamer is cut out of the camera and sits in front of it.
// Spiders are the warning. Then it peeks out of the hole in the wall, clings to the ceiling, or comes down the stairs,
// stops at the bottom to stare and crawls across the back of the cellar into the hole. Its eyes are a pale blue gaze.
// A viewer's hunt: their own Crawler, with their @name, crawls out at the streamer and lunges, and their name is
// scratched into the brick wall. Chained (shield): the hole is boarded up and the door barred ("locked by @name");
// it only knocks behind the boards. A cursing viewer's name hangs on a spider's thread.
// Added to MC.LightsOn (lightson.js calls these for the monster 'crawler' / the scene 'basement').
(function (MC) {
  const L0 = MC.LightsOn, TAU = Math.PI * 2;
  const rand = (a, b) => a + Math.random() * (b - a);
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const ease = (k) => { k = clamp(k); return k * k * (3 - 2 * k); };
  const ok = (im) => im && im.complete && im.naturalWidth;

  L0.PHOTO.basement = {
    dir: 'src/scenes/basement/',
    files: ['bg.jpg', 'bg-locked.jpg', 'peek.webp', 'crawl-1.webp', 'crawl-2.webp', 'stairs-1.webp', 'stairs-2.webp', 'stare.webp', 'ceiling.webp',
      'walker-1.webp', 'walker-2.webp', 'walker-3.webp', 'grab-face.webp', 'grab-hand.webp', 'spider-1.webp', 'spider-2.webp', 'spider-hang.webp'],
  };
  // The pictures: `box` = the drawn part (left, top, right, bottom as fractions of the picture), `ar` = height / width,
  // `eye` = the middle between its eyes. The Crawler's sideways pictures (crawl, stairs, stare) face left.
  const AR = 652 / 869;
  const CELLAR = {
    peek: { box: [0.033, 0.032, 0.97, 0.968], eye: [0.506, 0.455] },
    crawl: { box: [0.013, 0.12, 0.968, 0.85], eye: [0.31, 0.43] },
    stairs: { box: [0.028, 0.035, 0.95, 0.977], eye: [0.245, 0.59] },
    stare: { box: [0.015, 0.12, 0.979, 0.847], eye: [0.3, 0.43] },
    ceiling: { box: [0.037, 0.018, 0.955, 0.982], eye: [0.509, 0.426] },
    // The viewer's Crawler coming at the camera: two steps, then the lunge. Per frame its eyes; all stand on `bottom`.
    walker: { ar: AR, top: 0.02, bottom: 0.985, cx: [0.5, 0.5, 0.5], eye: [[0.5, 0.443], [0.499, 0.442], [0.505, 0.307]] },
    grabFace: { box: [0.195, 0.018, 0.802, 0.979], ar: AR, eye: [0.3, 0.41] },
    grabHand: { box: [0.17, 0, 0.812, 0.976], ar: AR },
    spider: { box: [0.014, 0.11, 0.984, 0.883], ar: 326 / 434, eye: [0.79, 0.43] }, // running right
    hang: { box: [0.136, 0, 0.859, 0.969], ar: 326 / 434, eye: [0.5, 0.58] },
    // The ending: the lunge picture, its face this wide, the point between its eyes and mouth; its head for the face swap.
    finale: { headW: 0.11, ax: 0.505, ay: 0.36, head: [0.4, 0.14, 0.61, 0.52] },
  };
  // The cellar (fractions of the picture): the hole in the wall by the furnace, the door at the top of the stairs.
  const ROOM = {
    hole: [0.2375, 0.625], holeR: [0.05, 0.085],
    door: [0.804, 0.078, 0.108, 0.2], boards: [0.18, 0.53, 0.12, 0.19], padlock: [0.879, 0.228],
    bulb: [0.498, 0.128], candle: [0.779, 0.556], grate: [0.098, 0.588, 0.045, 0.062],
    wall: [0.268, 0.44], // the brick wall left of the middle, where hunting viewers' names get scratched
  };
  const CYAN = '140,230,255';
  const LOCK_DELAY = 600; // chained: the padlock clicks, this much later the door slams
  const NAMED_MAX = 4, NAMED_EVERY = 700, NAMED_QUEUE = 30; // cursing viewers' named spiders (see namedSpider)
  const P = L0.prototype;

  Object.assign(P, {
    isCellar() { return this.s.monster === 'crawler'; },
    cellarReset() { this.cellar = null; this.cellarPose = null; this.spiders = []; this.spiderQ = []; this.scratches = []; this.cellarLocked = false; },

    // ---------- the plan of one appearance ----------
    // Legs one after another: { kind, dur, ... }. Late in the round a second appearance follows the first.
    makeCellarPlan(hunting) {
      const k = this.intensity || 0, now = this.nowT, locked = now < this.shieldUntil;
      if (hunting && this.cellarWalkerReady()) {
        const walk = rand(5200, 6400) * (1 - 0.2 * k), lunge = 1400, out = 600;
        // It keeps to a side of the room (out of the hole on the left, or down the stairs on the right when chained),
        // so it isn't walking behind the streamer.
        const from = locked ? [0.88, 0.84, 0.2] : [ROOM.hole[0], 0.71, 0.13], to = locked ? [rand(0.8, 0.86), 1.03, 0.9] : [rand(0.12, 0.18), 1.03, 0.9];
        if (this.by) this.scratch(this.by, now);
        return this.legs([{ kind: 'walker', walk, lunge, out, from, to, dur: walk + lunge + out }], hunting);
      }
      // Chained: the hole is boarded up and the door barred. It knocks behind the boards or the door.
      if (locked) return this.legs([{ kind: 'blocked', at: Math.random() < 0.65 ? 'hole' : 'door', dur: rand(2600, 3600) }], hunting);
      const glare = () => rand(1600, 2400) * (1 - 0.3 * k) + (hunting ? 500 : 0);
      const one = (kind) => {
        if (kind === 'peek') { const g = glare(); return [{ kind: 'peek', g, dur: 450 + g + 450 }]; }
        if (kind === 'ceiling') { const g = glare(); return [{ kind: 'ceiling', x: Math.random() < 0.5 ? 0.27 : 0.73, g, dur: 650 + g + 700 }]; }
        // Down the stairs (now and then it stops halfway to look), a stare at the bottom, a dash across the back of the
        // cellar (behind the streamer, so quick), maybe a last look just before the hole, then into it.
        const down = rand(5200, 6400) * (1 - 0.2 * k), mid = Math.random() < 0.5 ? rand(0.4, 0.6) : 0;
        const stops = { foot: Math.random() < 0.35, hole: Math.random() < 0.6 };
        if (!mid && !stops.foot && !stops.hole) stops.hole = true; // it always stops somewhere to look
        const legs = mid ? [{ kind: 'stairs', q0: 0, q1: mid, dur: down * mid }, { kind: 'stairsLook', q: mid, dur: glare() },
          { kind: 'stairs', q0: mid, q1: 1, dur: down * (1 - mid) }] : [{ kind: 'stairs', q0: 0, q1: 1, dur: down }];
        if (stops.foot) legs.push({ kind: 'stare', dur: rand(1800, 2600) * (1 - 0.2 * k) + (hunting ? 500 : 0) });
        legs.push({ kind: 'crawl', x0: 0.9, x1: 0.15, f0: 0.88, f1: 0.79, w0: 0.22, w1: 0.17, dur: rand(1900, 2500) * (1 - 0.2 * k) });
        if (stops.hole) legs.push({ kind: 'holeLook', dur: glare() });
        legs.push({ kind: 'crawl', x0: 0.15, x1: ROOM.hole[0], f0: 0.79, f1: 0.71, w0: 0.17, w1: 0.12, into: true, dur: rand(1100, 1400) });
        return legs;
      };
      const pool = ['peek', 'peek', 'ceiling', 'stairs', 'stairs'];
      const first = pool[Math.floor(Math.random() * pool.length)];
      let legs = one(first);
      if (k > 0.7 && first !== 'stairs') legs = legs.concat([{ kind: 'gap', dur: rand(600, 1200) }], one(first === 'peek' ? 'ceiling' : 'peek'));
      return this.legs(legs, hunting);
    },
    legs(legs, hunting) { return { legs, hunting, dur: legs.reduce((t, l) => t + l.dur, 0) }; },
    cellarWalkerReady() { const img = this.photos('basement'); return ok(img['walker-1']) && ok(img['walker-2']) && ok(img['walker-3']); },
    // The leg we're in at time t: { leg, l (ms into it) }.
    cellarLeg(P, t) {
      for (const leg of P.legs) { if (t <= leg.dur) return { leg, l: Math.max(0, t) }; t -= leg.dur; }
      return null;
    },

    // Where the Crawler is in this leg, in canvas px: { im (picture name), x, y, w, h, flip, alpha, eye, glare, lock }.
    // glare: how much its eyes glow (0..1); lock: how surely its gaze has found the streamer (0..1).
    cellarRect(leg, l, W, H, hunting) {
      const fit = (spr, cx, cy, w) => { const h = w * AR; return { x: cx - ((spr.box[0] + spr.box[2]) / 2) * w, y: cy - ((spr.box[1] + spr.box[3]) / 2) * h, w, h }; };
      const eyeOf = (r, spr, flip) => ({ x: r.x + (flip ? 1 - spr.eye[0] : spr.eye[0]) * r.w, y: r.y + spr.eye[1] * r.h });
      const step = (ms) => Math.floor(l / ms) % 2 + 1;
      switch (leg.kind) {
        case 'peek': { // out of the dark of the hole, claws on its rim
          const a = Math.min(1, l / 450, (leg.dur - l) / 450), w = 0.155 * W, h = w * AR;
          const ex = ROOM.hole[0] * W, ey = (ROOM.hole[1] - 0.02 + 0.03 * (1 - ease(a))) * H;
          const r = { x: ex - CELLAR.peek.eye[0] * w, y: ey - CELLAR.peek.eye[1] * h, w, h };
          const hold = l > 450 && l < 450 + leg.g;
          return { im: 'peek', ...r, alpha: 0.5 * a, eyeA: 0.85 * a, eye: { x: ex, y: ey }, glare: hold ? Math.min(1, (l - 450) / 200, (450 + leg.g - l) / 200) : 0.4 * a, lock: hold ? Math.min(1, (l - 450) / 600) : 0 };
        }
        case 'ceiling': { // drops into sight from the beams, hangs there with its hair down, pulls back up
          const d = ease(Math.min(l / 650, (leg.dur - l) / 700)), w = 0.36 * W, h = w * AR;
          const r = { x: leg.x * W - 0.5 * w, y: lerp(-1.02 * h, -0.14 * h, d), w, h };
          const hold = l > 650 && l < 650 + leg.g;
          return { im: 'ceiling', ...r, alpha: 1, eye: eyeOf(r, CELLAR.ceiling, false), glare: hold ? Math.min(1, (l - 650) / 200, (650 + leg.g - l) / 200) : 0.3 * d, lock: hold ? Math.min(1, (l - 650) / 600) : 0 };
        }
        case 'stairs': case 'stairsLook': { // head first down the stairs, out of the doorway; stopped halfway, it looks
          const look = leg.kind === 'stairsLook', q = look ? leg.q : lerp(leg.q0, leg.q1, l / leg.dur), w = lerp(0.14, 0.24, q) * W;
          const r = fit(CELLAR.stairs, lerp(0.9, 0.93, q) * W, lerp(0.3, 0.72, q) * H, w);
          const g = look ? Math.min(1, l / 200, (leg.dur - l) / 200) : 0;
          return { im: look ? 'stairs-1' : 'stairs-' + step(480), ...r, alpha: leg.q0 === 0 ? Math.min(1, l / 500) : 1, eye: eyeOf(r, CELLAR.stairs, false),
            glare: look ? 0.7 + 0.3 * g : 0.7, lock: look ? Math.min(1, l / 600) : hunting ? 0.5 : 0.25 };
        }
        case 'holeLook': { // stopped just short of the hole, looking back at the streamer
          const w = 0.19 * W, h = w * AR, r = { x: 0.15 * W - 0.5 * w, y: 0.8 * H - CELLAR.stare.box[3] * h, w, h };
          return { im: 'stare', ...r, alpha: 1, eye: eyeOf(r, CELLAR.stare, false), glare: Math.min(1, l / 250, (leg.dur - l) / 250), lock: Math.min(1, l / 700) };
        }
        case 'stare': { // stopped at the foot of the stairs, looking straight at the streamer
          const w = 0.22 * W, h = w * AR, r = { x: 0.9 * W - 0.5 * w, y: 0.885 * H - CELLAR.stare.box[3] * h, w, h };
          return { im: 'stare', ...r, alpha: 1, eye: eyeOf(r, CELLAR.stare, false), glare: Math.min(1, l / 250), lock: Math.min(1, l / 700) };
        }
        case 'crawl': { // across the back of the cellar, behind the streamer, and into the hole
          const q = l / leg.dur, flip = leg.x1 > leg.x0, w = lerp(leg.w0, leg.w1, q) * W, h = w * AR, fl = lerp(leg.f0, leg.f1, q) * H;
          const into = leg.into ? clamp((l - leg.dur + 500) / 500) : 0, cx = lerp(leg.x0, leg.x1, q) * W;
          const r = { x: cx - 0.5 * w, y: fl - CELLAR.crawl.box[3] * h, w, h };
          return { im: 'crawl-' + step(300), ...r, flip, alpha: Math.min(1, 1 - into), eye: eyeOf(r, CELLAR.crawl, flip), glare: 0.6 * (1 - into), lock: hunting ? 0.45 : 0.2 };
        }
        case 'walker': return this.cellarWalker(leg, l, W, H);
        default: return null; // 'blocked', 'gap': nothing to see
      }
    },
    // The viewer's Crawler: slow far away, closing in fast; the last frame is the lunge.
    cellarWalker(P, t, W, H) {
      if (t < 0 || t > P.dur) return null;
      const p = Math.min(1, t / P.walk), q = p ** 1.7, A = CELLAR.walker;
      let frame = Math.floor(t / 400) % 2, h = lerp(P.from[2], P.to[2], q), alpha = Math.min(1, t / 500), lunge = 0;
      if (t > P.walk) { frame = 2; lunge = Math.min(1, (t - P.walk) / 250); h *= 1 + 0.08 * lunge; }
      if (t > P.walk + P.lunge) alpha = Math.max(0, 1 - (t - P.walk - P.lunge) / P.out);
      const ih = (h * H) / (A.bottom - A.top), iw = ih / A.ar, x = lerp(P.from[0], P.to[0], q) * W, fl = lerp(P.from[1], P.to[1], q) * H;
      const r = { x: x - A.cx[frame] * iw + (frame === 2 ? Math.sin(t / 30) * 3 : 0), y: fl - A.bottom * ih, w: iw, h: ih };
      const eye = { x: r.x + A.eye[frame][0] * iw, y: r.y + A.eye[frame][1] * ih };
      return { im: 'walker-' + (frame + 1), ...r, alpha, eye, head: { x: eye.x, y: r.y + A.top * ih }, frame, fl: fl / H, glare: 1, lock: frame === 2 ? 1 : Math.min(1, t / 2200), walker: true };
    },

    // ---------- each frame ----------
    // The cellar's own life, whatever the round is doing: the lock, drips and pipes, eyes in the hole now and then.
    cellarLife(now) {
      this.releaseSpiders(now);
      const locked = now < this.shieldUntil;
      if (locked !== !!this.cellarLocked) {
        this.cellarLocked = locked;
        // The padlock snaps shut, then the door slams and the cellar shows barred (LOCK_DELAY ms later).
        if (locked) { this.lockAt = now + LOCK_DELAY; MC.sfx.metal(1); setTimeout(() => MC.sfx.door(1), LOCK_DELAY); } else { this.unlockAt = now; MC.sfx.click(); this.lockedBy = null; }
      }
      if (this.phase !== 'off') {
        if (now >= (this.dripAt || 0)) { if (this.dripAt) MC.sfx.drip(0.6); this.dripAt = now + rand(4000, 9000); }
        if (now >= (this.pipesAt || 0)) { if (this.pipesAt) MC.sfx.pipes(0.5); this.pipesAt = now + rand(14000, 30000); }
      }
      // Caught (or the round ended) in the middle of an appearance: it fades back into the dark.
      if (this.phase !== 'sweep') { this.cellarLegNow = null; this.cellarLegLeg = null; }
      if (this.phase !== 'sweep' && this.cellarPose) {
        const p = this.cellarPose, dt = now - (this.cellarFadeAt || now);
        p.alpha = Math.max(0, p.alpha - dt / 400); p.glare = 0;
        if (!p.alpha) this.cellarPose = null;
      }
      this.cellarFadeAt = now;
    },
    updateCellar(now, face) {
      const W = this.cv.width, H = this.cv.height, P = this.cellar, t = now - this.t0, box = this.screenBox(face);
      if (box) this.faceX = box.x + box.w / 2;
      this.beam = null;
      const at = P && this.cellarLeg(P, t);
      let pose = null;
      if (at) {
        const { leg, l } = at;
        if (leg !== this.cellarLegNow) { this.cellarLegNow = leg; this.cellarEnter(leg); }
        pose = this.cellarRect(leg, l, W, H, P.hunting);
        if (leg.kind === 'blocked' && now >= (this.knockAt || 0)) { MC.sfx.thud(0.5 + 0.3 * Math.random()); this.knockAt = now + rand(380, 700); this.knockT = now; }
        if (leg.kind === 'stairs' && now >= this.stepAt) { const len = MC.sfx.creak(0.8, (leg.dur - l) / 1000); this.stepAt = now + (len ? len * 1000 + 100 : rand(520, 760)); }
        if ((leg.kind === 'crawl' || (pose && pose.walker && pose.frame < 2)) && now >= this.stepAt) { const len = MC.sfx.skitter(1.2, 0.5); this.stepAt = now + (len ? len * 1000 : 400); }
        if (pose && pose.walker && pose.frame === 2 && !leg.lunged) { leg.lunged = true; MC.sfx.growl(1.2, 1); MC.sfx.thud(0.7); }
        // Its eyes are not a torch: a gaze with a dim pale-blue patch where it looks (see drawDarkness). Hidden behind
        // the streamer, it can't see them.
        if (pose && pose.glare > 0.3 && (pose.eyeA == null ? pose.alpha : pose.eyeA) > 0.5 && !this.hiddenAt(pose.eye.x, pose.eye.y, W, H)) {
          const fx = box ? (box.x + box.w / 2) * W : W / 2, fy = box ? (box.y + box.h / 2) * H : H / 2;
          const angle = Math.atan2(fx - pose.eye.x, fy - pose.eye.y) + (1 - pose.lock) * Math.sin(now / 210) * 0.65;
          this.beam = { ox: pose.eye.x / W, oy: pose.eye.y / H, angle, half: 0.16, tint: CYAN, gaze: true };
        }
      }
      this.cellarPose = pose;
      this.cellarLegLeg = at ? at.leg : null;
      if (now >= this.end) {
        this.beam = null; this.cellarLegNow = null;
        this.set('idle', now);
        this.nextAt = now + this.gap();
      }
    },
    // The sound of each part of an appearance as it starts.
    cellarEnter(leg) {
      const s = MC.sfx;
      this.stepAt = 0; // its own steps start with the part
      if (leg.kind === 'peek') { s.breath(1.6, 0.8); } // the whisper ("I see you") is the peek's alone
      else if (leg.kind === 'ceiling') { s.skitter(0.8, 0.9); s.growl(0.7, 0.7); }
      else if (leg.kind === 'stairsLook' || leg.kind === 'holeLook') { s.growl(0.7, 0.6); }
      else if (leg.kind === 'stare') { s.growl(1, 0.9); }
      else if (leg.kind === 'walker') { s.growl(0.9, 0.8); }
      else if (leg.kind === 'blocked') { s.growl(0.8, 0.6); }
    },
    // A hunting viewer's name, scratched into the brick wall (a few of the newest stay for the round).
    scratch(name, now) {
      this.scratches = (this.scratches || []).filter((x) => x.name !== name).concat({ name, t: now }).slice(-3);
      MC.sfx.scratch(1);
    },
    // A cursing viewer's spider: it drops on its thread over the streamer with their name along the thread, hangs a
    // moment, falls to the floor and runs off with the name on it. A busy live (hundreds of gifters) only queues them:
    // at most NAMED_MAX at once, one more every NAMED_EVERY ms, the queue keeps the latest NAMED_QUEUE names.
    namedSpider(name) {
      if (!this.isCellar() || this.phase === 'off' || !name) return;
      name = String(name).replace(/^@/, '');
      const q = this.spiderQ || (this.spiderQ = []);
      if (q.includes(name) || (this.spiders || []).some((sp) => sp.name === name)) return;
      q.push(name);
      if (q.length > NAMED_QUEUE) q.splice(0, q.length - NAMED_QUEUE);
    },
    releaseSpiders(now) {
      const q = this.spiderQ;
      if (!q || !q.length || now < (this.namedAt || 0)) return;
      const live = (this.spiders || []).filter((sp) => sp.kind === 'named');
      if (live.length >= NAMED_MAX) return;
      // A free lane over the streamer, away from the others.
      const lanes = [0.34, 0.42, 0.5, 0.58, 0.66].filter((x) => !live.some((sp) => Math.abs(sp.x - x) < 0.05));
      const x = lanes[Math.floor(Math.random() * lanes.length)] + rand(-0.015, 0.015), right = Math.random() < 0.5;
      this.addSpider({ kind: 'named', name: q.shift(), at: now, x, y: rand(0.42, 0.58), floor: rand(0.86, 0.93), right, s: 0.075,
        drop: 700, hang: rand(1800, 2600), fall: 380, run: rand(1800, 2400) });
      const sp = this.spiders[this.spiders.length - 1]; sp.dur = sp.drop + sp.hang + sp.fall + sp.run;
      this.namedAt = now + NAMED_EVERY;
      MC.sfx.skitter(0.6, 0.6);
    },

    // ---------- spiders: the warning ----------
    // They run across the floor behind the streamer (both ways), scuttle out of the hole, and drop from the ceiling
    // on their threads (those hang in front, at the sides). spider-1 / spider-2: two frames of a run, facing right.
    cellarWarn(ms, now) {
      const k = this.intensity || 0, n = Math.round(6 + 6 * k), locked = now < this.shieldUntil;
      MC.sfx.skitter(ms / 1000, 1);
      for (let i = 0; i < n; i++) {
        const at = now + rand(0, ms * 0.8), y = rand(0.8, 0.92), s = lerp(0.065, 0.095, (y - 0.8) / 0.12), r = Math.random();
        if (r < 0.3 && !locked) { // out of the hole, off to one side
          const right = Math.random() < 0.5;
          this.addSpider({ kind: 'run', at, dur: rand(1500, 2300), x0: ROOM.hole[0], y0: 0.7, s0: 0.03, x1: right ? 1.08 : -0.08, y1: y, s1: s });
        } else if (r < 0.75) {
          const ltr = Math.random() < 0.5;
          this.addSpider({ kind: 'run', at, dur: rand(1700, 2600), x0: ltr ? -0.08 : 1.08, y0: y, s0: s, x1: ltr ? 1.08 : -0.08, y1: y + rand(-0.02, 0.02), s1: s });
        } else {
          this.addSpider({ kind: 'hang', at, dur: rand(2600, 3600), x: Math.random() < 0.5 ? rand(0.06, 0.3) : rand(0.7, 0.94), y: rand(0.16, 0.42), s: rand(0.055, 0.075) });
        }
      }
    },
    addSpider(sp) { (this.spiders = this.spiders || []).push({ ph: rand(0, TAU), ...sp }); },
    // `far`: the ones running on the floor (behind the streamer), or the ones hanging on threads (in front).
    drawSpiders(now, W, H, far) {
      const img = this.photos('basement');
      if (!this.spiders || !this.spiders.length || !ok(img['spider-1'])) return;
      const ctx = this.ctx, frames = [img['spider-1'], ok(img['spider-2']) ? img['spider-2'] : img['spider-1']];
      this.spiders = this.spiders.filter((sp) => now - sp.at < sp.dur);
      for (const sp of this.spiders) {
        const p = (now - sp.at) / sp.dur;
        if (p < 0 || p >= 1 || (sp.kind === 'run') !== !!far) continue;
        if (sp.kind === 'named') { this.drawNamedSpider(sp, now - sp.at, now, W, H, frames, img['spider-hang']); continue; }
        if (sp.kind === 'run') {
          const s = lerp(sp.s0, sp.s1, p), x = lerp(sp.x0, sp.x1, p) * W, y = lerp(sp.y0, sp.y1, p) * H - Math.abs(Math.sin(p * 30 + sp.ph)) * 2;
          const f = sp.x1 >= sp.x0 ? 1 : -1, w = W * s, h = w * CELLAR.spider.ar, im = frames[Math.floor(now / 70 + sp.ph) % 2];
          ctx.save(); ctx.translate(x, y); ctx.scale(f, 1);
          ctx.globalAlpha = Math.min(1, p * 8, (1 - p) * 8);
          ctx.drawImage(im, -w / 2, -CELLAR.spider.box[3] * h, w, h);
          ctx.restore();
          continue;
        }
        // Hanging: drops (25%), dangles and turns a little, climbs back up (25%).
        const im = img['spider-hang'];
        if (!ok(im)) continue;
        const d = ease(Math.min(p / 0.25, (1 - p) / 0.25)), w = W * sp.s, h = w * CELLAR.hang.ar;
        const sway = Math.sin(now / 520 + sp.ph) * 0.006 * W, x = sp.x * W + sway, y = lerp(-0.12, sp.y, d) * H;
        ctx.save();
        ctx.strokeStyle = 'rgba(220, 225, 230, 0.55)'; ctx.lineWidth = Math.max(1, W / 1200);
        ctx.beginPath(); ctx.moveTo(sp.x * W, 0); ctx.lineTo(x, y); ctx.stroke();
        if (sp.name) { // the viewer's name along the thread
          const fs = Math.max(13, W * 0.022), name = '@' + String(sp.name).replace(/^@/, '');
          ctx.save(); ctx.translate((sp.x * W + x) / 2 + fs * 0.6, Math.max(fs, y * 0.45)); ctx.rotate(Math.PI / 2);
          ctx.font = `800 ${fs}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.lineWidth = fs * 0.25; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.fillStyle = '#d8f4ff'; ctx.shadowColor = '#5ad4ff'; ctx.shadowBlur = 10;
          ctx.strokeText(name, 0, 0); ctx.fillText(name, 0, 0);
          ctx.restore();
        }
        ctx.translate(x, y); ctx.rotate(Math.sin(now / 700 + sp.ph) * 0.12);
        ctx.drawImage(im, -0.5 * w, -0.02 * h, w, h);
        // its red eyes catch the light
        const ey = (CELLAR.hang.eye[1] - 0.02) * h, g = ctx.createRadialGradient(0, ey, 0, 0, ey, w * 0.12);
        g.addColorStop(0, 'rgba(255, 50, 40, 0.5)'); g.addColorStop(1, 'rgba(255, 50, 40, 0)');
        ctx.globalCompositeOperation = 'lighter'; ctx.fillStyle = g; ctx.fillRect(-w * 0.12, ey - w * 0.12, w * 0.24, w * 0.24);
        ctx.restore();
      }
    },

    // A named spider: down its thread (the name along it), a moment hanging, the thread lets go, it lands on the floor
    // and runs off to a side with the name over it. In front of the streamer, so the name is always readable.
    drawNamedSpider(sp, t, now, W, H, frames, hang) {
      const ctx = this.ctx, fs = Math.max(13, W * 0.02), name = '@' + sp.name, t1 = sp.drop + sp.hang, t2 = t1 + sp.fall;
      const label = (x, y, a, vertical) => {
        ctx.save(); ctx.globalAlpha = a; ctx.translate(x, y); if (vertical) ctx.rotate(Math.PI / 2);
        ctx.font = `800 ${fs}px system-ui, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.lineWidth = fs * 0.25; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.fillStyle = '#d8f4ff'; ctx.shadowColor = '#5ad4ff'; ctx.shadowBlur = 10;
        ctx.strokeText(name, 0, 0); ctx.fillText(name, 0, 0); ctx.restore();
      };
      if (t < t2 && ok(hang)) {
        const w = W * sp.s, h = w * CELLAR.hang.ar, sway = Math.sin(now / 520 + sp.ph) * 0.006 * W, x = sp.x * W + sway;
        const y = t < t1 ? lerp(-0.12, sp.y, ease(t / sp.drop)) * H : lerp(sp.y, sp.floor - 0.06, ((t - t1) / sp.fall) ** 2) * H;
        ctx.save();
        if (t < t1) { // the thread, the name along it
          ctx.strokeStyle = 'rgba(220, 225, 230, 0.55)'; ctx.lineWidth = Math.max(1, W / 1200);
          ctx.beginPath(); ctx.moveTo(sp.x * W, 0); ctx.lineTo(x, y); ctx.stroke();
          label((sp.x * W + x) / 2 + fs * 0.6, Math.max(fs * 3, y * 0.5), 1, true);
        } else label(x, y - fs * 0.8, 1, false);
        ctx.translate(x, y); ctx.rotate(t < t1 ? Math.sin(now / 700 + sp.ph) * 0.12 : (t - t1) / sp.fall * (sp.right ? 1 : -1) * 1.2);
        ctx.drawImage(hang, -0.5 * w, -0.02 * h, w, h);
        ctx.restore();
        return;
      }
      // On the floor, running off.
      const p = (t - t2) / sp.run, x = lerp(sp.x, sp.right ? 1.1 : -0.1, p ** 1.3) * W, y = sp.floor * H - Math.abs(Math.sin(p * 30 + sp.ph)) * 2;
      const w = W * sp.s * 1.1, h = w * CELLAR.spider.ar, im = frames[Math.floor(now / 70 + sp.ph) % 2];
      ctx.save(); ctx.translate(x, y); ctx.scale(sp.right ? 1 : -1, 1);
      ctx.drawImage(im, -w / 2, -CELLAR.spider.box[3] * h, w, h);
      ctx.restore();
      label(x, y - CELLAR.spider.box[3] * h - fs * 0.6, 1, false);
    },

    // ---------- drawing ----------
    // Behind the streamer: the cellar (barred when chained), the scratched names, the Crawler, then the streamer is cut out.
    drawCellarScene(now, W, H) {
      const img = this.photos('basement');
      if (!ok(img.bg)) return;
      if (this.video && this.video.srcObject && MC.segment) MC.segment.update(this.video, now);
      const cv = this.photoCv || (this.photoCv = document.createElement('canvas'));
      if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
      const c = cv.getContext('2d');
      c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
      c.drawImage(img.bg, 0, 0, W, H);
      const lk = this.lockK(now);
      if (lk > 0 && ok(img['bg-locked'])) {
        c.globalAlpha = lk; c.drawImage(img['bg-locked'], 0, 0, W, H); c.globalAlpha = 1;
        // Knocking behind the boards or the door: that part of the picture jumps.
        const leg = this.cellarLegLeg, kt = now - (this.knockT || 0);
        if (leg && leg.kind === 'blocked' && kt < 140) {
          const [x, y, w, h] = leg.at === 'door' ? ROOM.door : ROOM.boards, j = (1 - kt / 140) * W * 0.004;
          const bl = img['bg-locked'], nw = bl.naturalWidth, nh = bl.naturalHeight;
          c.drawImage(bl, x * nw, y * nh, w * nw, h * nh, x * W + rand(-j, j), y * H + rand(-j, j), w * W, h * H);
        }
      }
      this.drawScratches(c, now, W, H);
      const p = this.cellarPose;
      if (p && p.alpha > 0 && ok(img[p.im])) {
        c.save(); c.globalAlpha = p.alpha;
        if (p.flip) { c.translate(2 * p.x + p.w, 0); c.scale(-1, 1); }
        c.drawImage(img[p.im], p.x, p.y, p.w, p.h);
        c.restore();
      }
      this.cutStreamer(c, W, H);
      this.sceneLayer = { cv, key: 'basement' + W };
      const ctx = this.ctx;
      ctx.save(); ctx.globalAlpha = this.s.sceneOpacity == null ? 0.9 : this.s.sceneOpacity; ctx.drawImage(cv, 0, 0); ctx.restore();
      // The bulb dips now and then.
      const dim = this.flicker(now) < 1;
      if (dim) { ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(0, 0, W, H); }
      if (dim && !this.bulbDim && this.phase !== 'off') MC.sfx.bulb(0.4);
      this.bulbDim = dim;
    },
    drawScratches(c, now, W, H) {
      for (const [i, s] of (this.scratches || []).entries()) {
        const a = Math.min(1, (now - s.t) / 900); // scratched in as it starts its hunt
        const fs = W * 0.024, x = ROOM.wall[0] * W, y = (ROOM.wall[1] - 0.06 * i) * H, name = '@' + String(s.name).replace(/^@/, '');
        c.save(); c.translate(x, y); c.rotate(-0.08 + 0.05 * i);
        c.font = `${fs}px Creepster, cursive`; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.globalAlpha = 0.85 * a;
        c.lineWidth = fs * 0.12; c.strokeStyle = 'rgba(10, 6, 4, 0.9)'; c.strokeText(name, 1, 2); // the gouge
        c.fillStyle = 'rgba(214, 196, 170, 0.95)'; c.fillText(name, 0, 0);
        c.restore();
      }
    },
    // After the dark: the bulb, the candle, the furnace, the doorway; the Crawler lit by its own eyes; the spiders;
    // the names (the viewer's Crawler, the lock).
    drawCellarGlow(now, W, H) {
      const cv = this.photoCv, ctx = this.ctx, p = this.cellarPose;
      if (!cv) return;
      const lk = this.lockK(now), f = this.flicker(now);
      const relit = (x, y, w, h, a) => { if (a <= 0) return; x = Math.max(0, x); y = Math.max(0, y); w = Math.min(w, W - x); h = Math.min(h, H - y); if (w > 0 && h > 0) { ctx.globalAlpha = a; ctx.drawImage(cv, x, y, w, h, x, y, w, h); } };
      ctx.save();
      const [dx, dy, dw, dh] = ROOM.door;
      relit(dx * W, dy * H, dw * W, dh * H, 0.5 * (1 - 0.5 * lk));
      relit(ROOM.grate[0] * W, ROOM.grate[1] * H, ROOM.grate[2] * W, ROOM.grate[3] * H, 0.7 + 0.2 * Math.sin(now / 130));
      relit((ROOM.candle[0] - 0.02) * W, (ROOM.candle[1] - 0.04) * H, 0.04 * W, 0.07 * H, 0.6 + 0.2 * Math.sin(now / 90));
      relit((ROOM.bulb[0] - 0.03) * W, (ROOM.bulb[1] - 0.06) * H, 0.06 * W, 0.09 * H, 0.8 * f);
      if (lk > 0) relit((ROOM.padlock[0] - 0.03) * W, (ROOM.padlock[1] - 0.05) * H, 0.06 * W, 0.1 * H, 0.5 * lk);
      if (this.scratches && this.scratches.length) relit((ROOM.wall[0] - 0.1) * W, (ROOM.wall[1] - 0.2) * H, 0.2 * W, 0.26 * H, 0.35);
      if (p && p.alpha > 0) relit(p.x, p.y, p.w, p.h, (p.walker ? 0.3 : 0.45) * p.alpha);
      ctx.restore();
      // the furnace's fire and the candle flame throw a little warm light
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const [[x, y], r, a] of [[[ROOM.grate[0] + 0.022, ROOM.grate[1] + 0.05], 0.12, 0.16 + 0.05 * Math.sin(now / 130)], [ROOM.candle, 0.07, 0.12 + 0.05 * Math.sin(now / 77)]]) {
        const g = ctx.createRadialGradient(x * W, y * H, 0, x * W, y * H, r * W);
        g.addColorStop(0, `rgba(255, 130, 40, ${a})`); g.addColorStop(1, 'rgba(255, 130, 40, 0)');
        ctx.fillStyle = g; ctx.fillRect((x - r) * W, y * H - r * W, 2 * r * W, 2 * r * W);
      }
      ctx.restore();
      // Behind the streamer: its eyes, eyes in the dark of the hole now and then, the spiders on the floor.
      this.behind(W, H, 'lighter', () => {
        if (p && p.alpha > 0 && p.glare > 0) this.cyanEyes(p.eye.x, p.eye.y, Math.max(2, p.w * 0.012), p.glare * (p.eyeA == null ? p.alpha : p.eyeA));
        const e = (now % 14000) / 1000;
        if (this.phase !== 'off' && !p && lk < 0.5 && e > 8 && e < 10.5 && (now % 2300) >= 110) this.cyanEyes(ROOM.hole[0] * W, (ROOM.hole[1] - 0.01) * H, W * 0.006, 0.5);
        if (lk > 0.5 && this.cellarLegLeg && this.cellarLegLeg.kind === 'blocked' && this.cellarLegLeg.at === 'hole') this.cyanEyes((ROOM.boards[0] + 0.06) * W, (ROOM.boards[1] + 0.1) * H, W * 0.005, 0.7); // between the boards
      });
      this.behind(W, H, 'source-over', () => this.drawSpiders(now, W, H, true));
      this.drawSpiders(now, W, H, false);
      const tag = (text, x, y, fs, color, glow, alpha = 1) => {
        ctx.save(); ctx.globalAlpha = alpha; ctx.font = `800 ${fs}px system-ui, sans-serif`; ctx.textAlign = 'center';
        ctx.lineWidth = fs * 0.22; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.fillStyle = color; ctx.shadowColor = glow; ctx.shadowBlur = 12;
        ctx.strokeText(text, x, y); ctx.fillText(text, x, y);
        ctx.restore();
      };
      // The viewer who sent it: their name over its head.
      if (p && p.walker && this.cellar && this.cellar.by && p.alpha > 0.05) {
        const fs = Math.max(14, Math.min(W * 0.04, p.h * 0.07));
        const ty = Math.max(fs + 4, p.head.y + fs), seen = this.hiddenAt(p.head.x, ty, W, H) && p.frame < 2 ? 0.25 : 1;
        tag('@' + String(this.cellar.by).replace(/^@/, ''), p.head.x, ty, fs, '#bdf0ff', '#2ab8ff', p.alpha * seen);
      }
      // Who chained it: over the boarded-up hole (the padlock on the door sits under the gift list on stream).
      if (lk > 0 && this.lockedBy) {
        const fs = Math.max(12, W * 0.02), t = MC.i18n ? MC.i18n.t('🔒 locked by {who}', { who: '@' + this.lockedBy }) : '🔒 locked by @' + this.lockedBy;
        tag(t, Math.max(fs * 7, (ROOM.boards[0] + ROOM.boards[2] / 2) * W), (ROOM.boards[1] - 0.035) * H, fs, '#ffe9b0', '#ffb030', lk);
      }
    },
    // Its own eyes lit up from inside: a pale-blue halo round them (`r` sets its size).
    cyanEyes(x, y, r, k) {
      const ctx = this.ctx;
      ctx.save();
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 9);
      g.addColorStop(0, `rgba(${CYAN}, ${0.34 * k})`); g.addColorStop(0.35, `rgba(${CYAN}, ${0.12 * k})`); g.addColorStop(1, `rgba(${CYAN}, 0)`);
      ctx.fillStyle = g; ctx.fillRect(x - r * 9, y - r * 9, r * 18, r * 18);
      ctx.restore();
    },
    // A big gift makes it look at the streamer: it hangs from the ceiling right above the camera, its face upside
    // down at the top of the picture. Returns false without its picture (the plain stare is drawn instead).
    drawCellarStare(now, W, H) {
      const im = this.photos('basement').ceiling;
      if (!ok(im)) return false;
      const ctx = this.ctx, t = this.phase === 'stareWarn' ? Math.min(1, (now - this.t0) / 900) : 1, k = ease(t);
      const g = ctx.createRadialGradient(W / 2, H * 0.55, H * 0.32, W / 2, H * 0.55, W * 0.62);
      g.addColorStop(0, 'rgba(4,6,9,0)'); g.addColorStop(1, `rgba(4,6,9,${0.95 * k})`);
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      const w = W * 1.15, h = w * AR, x = W / 2 - 0.5 * w + Math.sin(now / 900) * W * 0.01, y = lerp(-h, -0.3 * h, k);
      ctx.save(); ctx.globalAlpha = 0.95; ctx.drawImage(im, x, y, w, h); ctx.restore();
      if (this.phase === 'stare' && (now - this.t0) % 2600 >= 140) {
        const ex = x + CELLAR.ceiling.eye[0] * w, ey = y + CELLAR.ceiling.eye[1] * h;
        ctx.save(); ctx.globalCompositeOperation = 'lighter'; this.cyanEyes(ex, ey, w * 0.012, 1); ctx.restore();
      }
      return true;
    },
  });
  L0.CELLAR = CELLAR;
})(window.MC = window.MC || {});

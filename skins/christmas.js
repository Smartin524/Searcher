"use strict";

// Christmas: a pixel-art winter scene. A blue sky with a shaded moon and
// twinkling stars (night only), Santa's sleigh and reindeer crossing the sky now
// and then, layered snowy hills, a cottage (glowing windows, chasing eave
// lights, chimney smoke), a snowman, two decorated trees and falling snow.
//
// Everything is drawn on a grid of G-pixel squares at whole-pixel positions,
// so the art stays sharp.
SearcherSkins.define('christmas', {
  mount() {
    const FPS = 30;
    const G = 3;              // One art pixel, in CSS pixels.
    const pad = rows => {
      const width = Math.max(...rows.map(row => row.length));
      return rows.map(row => row.padEnd(width, '.'));
    };
    // Sprites face right, one character per art pixel; '.' is empty.
    const SLEIGH = pad([
      '....w',
      '....rrr',
      '.....rrrr',
      '......wwwww',
      '......kkkek',
      '......wwwkkk',
      '.....wwwwww',
      '..ppprwwwwrr.............SS',
      '.pppprrrrrrrrr..........S..S',
      '.ppppprrrrrrrr..........S',
      'SyyyyyyyyyyyyyyyyyyyyyyyS',
      'SSSSSSSSSSSSSSSSSSSSSSSSS',
      '.SSSSSSSSSSSSSSSSSSSSSSS',
      '..SSSSSSSSSSSSSSSSSSSSS',
      '...g.......g........g....g',
      'gggggggggggggggggggggggggg.g',
      '..........................g',
    ]);
    const DEER_BODY = [
      '...............a..a',
      '..............a..a',
      '...............aa',
      '..............bbb',
      '..............beb',
      '.............bbbbbn',
      '..............bb',
      '.b...........bb',
      '.bbbbbbbbbbbbbh',
      '..bbbbbbbbbbbbh',
      '..ddbbbbbbbbbd',
    ];
    const REINDEER = [
      pad([...DEER_BODY, '..d.d.....d..d', '.d...d...d....d', '.d...d...d....d']),
      pad([...DEER_BODY, '...d.d....d.d', '...d.d....d.d', '...d..d...d..d']),
    ];
    const SNOWMAN = pad([
      '....kkkkk',
      '....kkkkk',
      '....rrrrr',
      '..kkkkkkkkk',
      '....wwwwv',
      '...wwwwwwv',
      '...wkwwkwv',
      '...wwwoooo',
      '....wwwwv',
      '..rrrrrrrrr',
      't..wwrrwwwv.t',
      '.twwwrrwwwvt',
      '.wwwwwkwwwwvv',
      '.wwwwwwwwwwvv',
      '.wwwwwkwwwwvv',
      '.wwwwwwwwwwvv',
      '..wwwwwwwwvv',
      '...wwwwwwvv',
    ]);
    const STAR = ['..y..', '.yyy.', 'yyyyy', '.yyy.', '.y.y.'];
    let c = {};
    let ctx = null;
    let W = 0;                // Canvas size in art pixels.
    let H = 0;
    let ground = [];          // Heights in art pixels, one per column.
    let mountainView = null;
    let hillNear = [];
    let hillFar = [];
    let flakes = [];
    let stars = [];
    let smoke = [];
    let smokeClock = 0;
    let sparkles = [];
    let gifts = [];
    const moonRadius = 11;
    const moonX = () => Math.round(W * 0.13);
    const moonY = () => Math.round(Math.max(30, H * 0.17));
    let santa = null;
    let santaWait = 3;        // Seconds until the next flight.

    function readColors() {
      mountainView = null;
      const names = ['sky-mid', 'alpine', 'alpine-snow', 'sky-top', 'sky-bottom', 'stars', 'star-color', 'moon', 'moon-shade', 'moon-halo',
        'snow', 'hill-far', 'hill', 'ground-top', 'ground',
        'tree-light', 'tree-dark', 'trunk', 'trunk-dark', 'star', 'light-1', 'light-2', 'light-3',
        'red', 'red-dark', 'white', 'skin', 'gold', 'deer', 'deer-dark', 'antler', 'nose', 'eye',
        'wall', 'wall-dark', 'roof', 'roof-dark', 'window', 'frame', 'door', 'brick', 'brick-dark',
        'smoke', 'snowman', 'snowman-shade', 'carrot', 'sack', 'stick'];
      c = Object.fromEntries(names.map(name => [name, SearcherSkins.cssVar(`--xmas-${name}`)]));
    }
    const lights = () => [c['light-1'], c['light-2'], c['light-3']];
    const at = (list, x) => list[Math.max(0, Math.min(list.length - 1, Math.round(x)))] || 0;
    const groundTop = x => H - at(ground, x);

    // Drawing primitives, in art pixels.
    const dot = (x, y, w = 1, h = 1) => ctx.fillRect(Math.round(x) * G, Math.round(y) * G, w * G, h * G);
    function paint(color, x, y, w = 1, h = 1) {
      ctx.fillStyle = color;
      dot(x, y, w, h);
    }
    function sprite(rows, colors, left, top, flip = false) {
      left = Math.round(left);
      top = Math.round(top);
      rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x++) {
          const color = colors[row[x]];
          if (color) paint(color, left + (flip ? row.length - 1 - x : x), top + y);
        }
      });
    }
    function disc(color, cx, cy, radius) {
      ctx.fillStyle = color;
      const r = Math.ceil(radius);
      for (let y = -r; y <= r; y++) {
        for (let x = -r; x <= r; x++) if (x * x + y * y <= radius * radius) dot(cx + x, cy + y);
      }
    }

    function newFlake(y) {
      const roll = Math.random();
      return {
        x: Math.random() * W,
        y,
        size: roll < 0.06 ? 3 : roll < 0.3 ? 2 : 1, // 3 = a small cross.
        speed: roll < 0.3 ? 9 + Math.random() * 5 : 4 + Math.random() * 4,
        sway: 2 + Math.random() * 5,
        rate: 0.3 + Math.random() * 0.5,
        phase: Math.random() * 6.283,
      };
    }
    function resize(width, height) {
      mountainView = null;
      gifts = [];
      W = Math.ceil(width / G);
      H = Math.ceil(height / G);
      const wave = (base, parts) => Array.from({ length: W + 1 }, (_, x) =>
        Math.round(base + parts.reduce((sum, [amp, freq, shift]) => sum + amp * Math.sin(x * freq + shift), 0)));
      hillFar = wave(H * 0.16, [[9, 0.011, 0.4], [4, 0.029, 2]]);
      hillNear = wave(H * 0.1, [[6, 0.016, 2.6], [3, 0.043, 0.7]]);
      ground = wave(10, [[2.5, 0.021, 1.1], [1.2, 0.057, 0.3]]);
      flakes = Array.from({ length: Math.round((width * height) / 9000) }, () => newFlake(Math.random() * H));
      stars = Array.from({ length: Math.round((width * height) / 9000) }, () => ({
        x: Math.round(Math.random() * W),
        y: Math.round(12 + Math.random() * H * 0.55),
        bright: Math.random() < 0.12,
        rate: 0.6 + Math.random() * 1.6,
        phase: Math.random() * 6.283,
      }));
    }

    function drawSky(t) {
      const sky = ctx.createLinearGradient(0, 0, 0, H * G);
      sky.addColorStop(0, c['sky-top']);
      sky.addColorStop(0.45, c['sky-mid']);
      sky.addColorStop(0.78, c['sky-bottom']);
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, W * G, H * G);
      const starAlpha = Number(c.stars) || 0;
      if (starAlpha) {
        ctx.fillStyle = c['star-color'];
        for (const star of stars) {
          ctx.globalAlpha = starAlpha * (0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * star.rate + star.phase)));
          dot(star.x, star.y);
          if (star.bright) {
            dot(star.x - 1, star.y);
            dot(star.x + 1, star.y);
            dot(star.x, star.y - 1);
            dot(star.x, star.y + 1);
          }
        }
        ctx.globalAlpha = 1;
      }
      // Moon: soft halo, then a shaded disc with a few craters.
      const R = moonRadius;
      const mx = moonX();
      const my = moonY();
      const halo = ctx.createRadialGradient(mx * G, my * G, R * G * 0.8, mx * G, my * G, R * G * 3);
      halo.addColorStop(0, c['moon-halo']);
      halo.addColorStop(1, 'transparent');
      ctx.fillStyle = halo;
      ctx.fillRect((mx - R * 3) * G, (my - R * 3) * G, R * 6 * G, R * 6 * G);
      if (!starAlpha) {
        disc(c.moon, mx, my, R);
        return;
      }
      const craters = [[-4, -3, 2.2], [3, 3, 2.8], [4, -4, 1.4], [-3, 5, 1.5], [-6, 1, 1]];
      for (let y = -R; y <= R; y++) {
        for (let x = -R; x <= R; x++) {
          if (x * x + y * y > R * R) continue;
          const shaded = Math.hypot(x + 3, y + 3) > R + 0.5 ||
            craters.some(([cx, cy, r]) => Math.hypot(x - cx, y - cy) <= r);
          paint(shaded ? c['moon-shade'] : c.moon, mx + x, my + y);
        }
      }
    }

    function drawSanta(t, dt) {
      if (!santa) {
        santaWait -= dt;
        if (santaWait > 0) return;
        const dir = Math.random() < 0.5 ? 1 : -1;
        const deerWidth = REINDEER[0][0].length;
        const span = SLEIGH[0].length + 6 + 3 * (deerWidth + 3);
        santa = { dir, span, deerWidth, dropIn: 0.4, x: dir > 0 ? -span - 6 : W + 6 };
      }
      santa.x += santa.dir * 30 * dt;
      if (santa.dir > 0 ? santa.x > W + 12 : santa.x < -santa.span - 12) {
        santa = null;
        santaWait = 18 + Math.random() * 20;
        return;
      }
      const flip = santa.dir < 0;
      // Lay out facing right, then mirror the whole team when flying left.
      const place = (localX, spriteWidth) => santa.x + (flip ? santa.span - localX - spriteWidth : localX);
      const sleighWidth = SLEIGH[0].length;
      // A level lane below the disc keeps even the antlers clear in both directions.
      const flightY = moonY() + moonRadius + 10;
      const sleighY = Math.round(flightY + Math.sin(t * 1.1) * 0.65);
      const deer = [0, 1, 2].map(i => ({
        i,
        x: Math.round(place(sleighWidth + 6 + i * (santa.deerWidth + 3), santa.deerWidth)),
        y: Math.round(flightY - 4 + Math.sin(t * 1.1 + 0.7 + i * 0.45) * 0.8),
      }));
      const parcelX = place(sleighWidth / 2, 0);
      if (dt && parcelX > 7 && parcelX < W - 7) {
        santa.dropIn -= dt;
        if (santa.dropIn <= 0) {
          gifts.push({ x: parcelX, y: sleighY + SLEIGH.length, vx: santa.dir * 16,
            vy: 3, angle: 0, grounded: false, rest: 0, color: Math.random() < 0.5 ? 'red' : 'tree-light' });
          santa.dropIn = 1.8 + Math.random() * 0.8;
        }
      }
      // Stardust trail from the back of the sleigh.
      if (dt) {
        for (let k = 0; k < 2; k++) {
          sparkles.push({ x: place(0, 0) + (flip ? 1 : -1) * Math.random() * 3, y: sleighY + 9 + Math.random() * 7, life: 1 });
        }
      }
      // Reins: a pixel line from the sleigh front through each reindeer's collar.
      ctx.fillStyle = c.gold;
      let from = [place(sleighWidth - 3, 1), sleighY + 8];
      for (const d of deer) {
        const to = [d.x + (flip ? santa.deerWidth - 15 : 14), d.y + 8];
        const steps = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
        for (let s = 0; s <= steps; s++) dot(from[0] + ((to[0] - from[0]) * s) / steps, from[1] + ((to[1] - from[1]) * s) / steps);
        from = to;
      }
      for (const d of deer) {
        const frame = REINDEER[Math.floor(t * 6 + d.i) % 2];
        // The lead reindeer's red nose blinks.
        const nose = d.i === 2 && Math.sin(t * 5) > 0 ? c.nose : c['deer-dark'];
        sprite(frame, { a: c.antler, b: c.deer, d: c['deer-dark'], e: c.eye, n: nose, h: c.red }, d.x, d.y, flip);
      }
      sprite(SLEIGH, { w: c.white, r: c.red, k: c.skin, e: c.eye, p: c.sack, S: c['red-dark'], y: c.gold, g: c.gold },
        place(0, sleighWidth), sleighY, flip);
    }
    function stepGift(gift, dt) {
      if (gift.grounded) {
        const slope = (groundTop(gift.x + 4) - groundTop(gift.x - 4)) / 8;
        gift.vx += 26 * slope * dt;
        // Snow slows the box, even on the gentle inclines of this scene.
        gift.vx = Math.sign(gift.vx) * Math.max(0, Math.abs(gift.vx) - 8 * dt);
      } else {
        gift.vy += 26 * dt;
        gift.y += gift.vy * dt;
      }
      gift.x += gift.vx * dt;
      gift.angle += gift.vx * dt / (gift.grounded ? 3.5 : 18);
      if (gift.grounded && gift.vx === 0) {
        const flat = Math.round(gift.angle / (Math.PI / 2)) * Math.PI / 2;
        gift.angle += (flat - gift.angle) * (1 - Math.exp(-7 * dt));
        gift.rest += dt;
      }
      const extent = 3.5 * Math.abs(Math.sin(gift.angle)) + 2.5 * Math.abs(Math.cos(gift.angle));
      const floor = groundTop(gift.x) - extent;
      if (gift.grounded || gift.y >= floor) {
        gift.y = floor;
        if (!gift.grounded && gift.vy > 12) {
          gift.vy *= -0.24;
          gift.vx *= 0.9;
        } else {
          gift.grounded = true;
          gift.vy = 0;
        }
      }
    }

    function drawGifts(dt) {
      // Small time steps keep collisions stable after a delayed animation frame.
      const steps = Math.ceil(dt * 60);
      for (const gift of gifts) {
        for (let i = 0; i < steps; i++) stepGift(gift, dt / steps);
        ctx.save();
        ctx.globalAlpha = Math.min(1, Math.max(0, 6 - gift.rest));
        ctx.translate(gift.x * G, gift.y * G);
        ctx.rotate(gift.angle);
        ctx.translate(-3.5 * G, -2.5 * G);
        paint(c[gift.color], 0, 0, 7, 5);
        paint(c.gold, 3, 0, 1, 5);
        paint(c.gold, 0, 1, 7);
        paint(c.gold, 1, -1, 2);
        paint(c.gold, 4, -1, 2);
        ctx.restore();
      }
      gifts = gifts.filter(gift => gift.rest < 6 && gift.x > -6 && gift.x < W + 6);
    }

    function drawDistantMountains() {
      if (!mountainView) {
        mountainView = document.createElement('canvas');
        mountainView.width = W;
        mountainView.height = H;
        const brush = mountainView.getContext('2d');
        for (let x = 0; x < W; x++) {
          const u = x / W;
          const peak = Math.abs(Math.sin(u * 8.3 + 0.7));
          const ridge = 0.62 + 0.12 * peak + 0.014 * Math.sin(x * 0.09);
          const y = Math.round(H * ridge);
          brush.fillStyle = c.alpine;
          brush.fillRect(x, y, 1, H - y);
          const cap = Math.max(0, 0.55 - peak) * H * 0.06;
          brush.fillStyle = c['alpine-snow'];
          brush.fillRect(x, y, 1, Math.round(cap * (0.7 + 0.3 * Math.sin(x * 0.43))));
        }
      }
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(mountainView, 0, 0, W * G, H * G);
      ctx.restore();
    }

    function drawVillageDetails() {
      // Pines follow the distant ridge; warm lanterns line the foreground snow.
      for (let x = 5; x < W; x += 13) {
        const base = H - at(hillFar, x);
        const height = 4 + Math.round(2 * Math.sin(x * 0.71));
        for (let r = 0; r < height; r++) {
          const half = Math.floor(r / 2);
          paint(c.hill, x - half, base - height + r, 2 * half + 1);
        }
      }
    }

    function drawLanterns() {
      for (let x = 92; x < W - 85; x += 42) {
        const y = groundTop(x);
        paint(c['trunk-dark'], x, y - 8, 1, 8);
        paint(c.frame, x - 2, y - 12, 5, 5);
        paint(c.window, x - 1, y - 11, 3, 3);
        paint(c['ground-top'], x - 2, y - 13, 5);
      }
    }
    function drawSparkles(dt) {
      sparkles = sparkles.filter(spark => (spark.life -= dt * 0.8) > 0);
      for (const spark of sparkles) {
        spark.y += 3 * dt;
        ctx.globalAlpha = spark.life;
        paint(spark.life > 0.6 && Math.random() < 0.3 ? c.white : c.gold, spark.x, spark.y);
      }
      ctx.globalAlpha = 1;
    }

    function drawLand(list, color, top) {
      ctx.fillStyle = color;
      list.forEach((height, x) => dot(x, H - height, 1, height));
      if (top) {
        ctx.fillStyle = top;
        list.forEach((height, x) => dot(x, H - height));
      }
    }

    function drawTree(t, left, tiers, seed) {
      const width = tiers.at(-1)[1] + 2 * (tiers.at(-1)[0] - 1);
      const cx = left + (width - 1) / 2;
      const base = groundTop(cx) + 1;
      const trunkHeight = Math.max(3, Math.round(tiers.length * 1.2));
      const height = tiers.reduce((sum, [rows]) => sum + rows, 0);
      let y = base - trunkHeight - height;
      const top = y;
      paint(c.trunk, cx - 2, base - trunkHeight, 3, trunkHeight);
      paint(c['trunk-dark'], cx + 1, base - trunkHeight, 2, trunkHeight);
      let light = 0;
      tiers.forEach(([rows, topWidth], tier) => {
        for (let r = 0; r < rows; r++, y++) {
          const half = (topWidth - 1) / 2 + r;
          const last = r === rows - 1;
          for (let x = -half; x <= half; x++) {
            if (last && Math.abs(x) % 2 === 1 && Math.abs(x) > 1) continue; // Jagged branch tips.
            const edge = Math.abs(x) >= half - 1;
            let color = x > 0 ? c['tree-dark'] : c['tree-light'];
            // A light dusting of snow on the top of each tier.
            if ((r === 0 && (x + tier) % 3 !== 0) || (r === 1 && x < 0 && (x + tier) % 4 === 0)) color = c.white;
            // Garland lights in a loose diagonal pattern; each fades at its own pace.
            else if (!edge && r > 1 && (x * 3 + r * 2 + tier) % 7 === 0) {
              const k = light++;
              color = Math.sin(t * (0.8 + ((k * 7 + seed) % 5) * 0.2) + k * 1.7 + seed) > -0.3 ? lights()[k % 3] : c['tree-dark'];
            }
            paint(color, cx + x, y);
          }
        }
      });
      const glint = (t + seed) % 5.5 < 0.5;
      sprite(STAR, { y: c.star }, cx - 2, top - 4);
      if (glint) {
        ctx.fillStyle = c.white;
        dot(cx, top - 6);
        dot(cx - 4, top - 2);
        dot(cx + 4, top - 2);
      }
    }

    function drawCottage(t, dt, left) {
      const wallWidth = 30;
      const wallHeight = 15;
      const cx = left + wallWidth / 2;
      const base = groundTop(cx) + 1;
      const wallTop = base - wallHeight;
      const roofRows = 15;
      const roofTop = wallTop - roofRows;
      // Chimney, drawn first so the roof covers its base.
      for (let y = roofTop - 3; y < wallTop - 4; y++) {
        for (let x = 0; x < 4; x++) paint((x + (y % 2) * 2) % 4 === 0 ? c['brick-dark'] : c.brick, left + 21 + x, y);
      }
      paint(c.white, left + 20, roofTop - 4, 6, 1);
      // Roof: 45-degree pixel slope, shingle rows, snow on top and along the edges.
      for (let r = 0; r < roofRows; r++) {
        const half = 2 + r;
        for (let x = -half; x <= half; x++) {
          const edge = Math.abs(x) >= half - (r % 3 === 0 ? 1 : 0);
          const color = r < 3 || edge ? c.white : (r + (x % 4 === 0 ? 1 : 0)) % 2 ? c['roof-dark'] : c.roof;
          paint(color, cx + x, roofTop + r);
        }
      }
      // Icicles under the eave.
      ctx.fillStyle = c.white;
      for (let x = -roofRows; x <= roofRows; x += 3) dot(cx + x, wallTop, 1, 1 + (Math.abs(x) % 2));
      // Log walls.
      for (let y = wallTop + 1; y < base; y++) paint((y - wallTop) % 3 === 0 ? c['wall-dark'] : c.wall, left, y, wallWidth, 1);
      // Eave lights chase from left to right.
      const step = Math.floor(t * 4);
      for (let x = -roofRows + 1, k = 0; x < roofRows; x += 2, k++) paint(lights()[(k + 300 - step) % 3], cx + x, wallTop + 1);
      // Windows with a warm glow, a cross frame and a soft halo.
      const glow = 0.8 + 0.2 * Math.sin(t * 3.1) * Math.sin(t * 1.7);
      for (const wx of [left + 3, left + wallWidth - 10]) {
        ctx.globalAlpha = 0.25 * glow;
        paint(c.window, wx - 1, wallTop + 3, 9, 8);
        ctx.globalAlpha = 1;
        paint(c.frame, wx, wallTop + 4, 7, 6);
        ctx.globalAlpha = glow;
        paint(c.window, wx + 1, wallTop + 5, 5, 4);
        ctx.globalAlpha = 1;
        paint(c.frame, wx + 3, wallTop + 5, 1, 4);
        paint(c.frame, wx + 1, wallTop + 7, 5, 1);
      }
      // Door with a wreath-red top and a gold knob.
      paint(c.frame, cx - 4, base - 10, 8, 10);
      paint(c.door, cx - 3, base - 9, 6, 9);
      paint(c.red, cx - 3, base - 9, 6, 1);
      paint(c.gold, cx + 1, base - 5);
      // Chimney smoke: pixel puffs rise, drift and fade.
      smokeClock += dt;
      if (smokeClock > 0.8) {
        smokeClock = 0;
        smoke.push({ x: left + 23, y: roofTop - 5, age: 0 });
      }
      smoke = smoke.filter(puff => (puff.age += dt) < 5);
      for (const puff of smoke) {
        ctx.globalAlpha = 0.6 * (1 - puff.age / 5);
        disc(c.smoke, puff.x + puff.age * 3 + Math.sin(puff.age * 1.3) * 1.5, puff.y - puff.age * 4.5, 1 + puff.age * 0.6);
      }
      ctx.globalAlpha = 1;
    }

    function drawSnowman(left) {
      const top = groundTop(left + 6) + 2 - SNOWMAN.length;
      sprite(SNOWMAN, { k: c.eye, w: c.snowman, v: c['snowman-shade'], o: c.carrot, r: c.red, t: c.stick }, left, top);
    }

    function drawSnow(t, dt) {
      ctx.fillStyle = c.snow;
      for (const flake of flakes) {
        flake.y += flake.speed * dt;
        const x = flake.x + Math.sin(t * flake.rate + flake.phase) * flake.sway;
        if (flake.y > groundTop(x)) Object.assign(flake, newFlake(-3));
        ctx.globalAlpha = flake.size > 1 ? 0.95 : 0.75;
        if (flake.size === 3) {
          dot(x - 1, flake.y, 3, 1);
          dot(x, flake.y - 1, 1, 3);
        } else {
          dot(x, flake.y, flake.size, flake.size);
        }
      }
      ctx.globalAlpha = 1;
    }

    function draw(context, t, dt) {
      ctx = context;
      drawSky(t);
      drawDistantMountains();
      drawSparkles(dt);
      drawSanta(t, dt);
      drawLand(hillFar, c['hill-far']);
      drawVillageDetails();
      drawLand(hillNear, c.hill);
      // Left: a small tree and the cottage. Right: the snowman and a big tree,
      // clear of the skin button in the corner.
      const bigTreeWidth = 15 + 2 * 12;
      const bigTree = W - 24 - bigTreeWidth;
      drawTree(t, 10, [[5, 3], [6, 5], [7, 9]], 3);
      drawCottage(t, dt, 44);
      drawSnowman(bigTree - 18);
      drawTree(t, bigTree, [[7, 3], [9, 7], [11, 11], [13, 15]], 0);
      drawLand(ground, c.ground, c['ground-top']);
      drawLanterns();
      drawGifts(dt);
      drawSnow(t, dt);
    }

    return SearcherSkins.canvasLayer({ fps: FPS, resize, colors: readColors, draw });
  },
});

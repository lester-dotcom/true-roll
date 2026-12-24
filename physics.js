/* True Roll: ball physics, greens, the putt solver and the challenges.
   Units are metres and seconds. A direction angle a points along (sin a, cos a); a larger angle is further LEFT. */
const TR = (() => {
  const G = 9.81, HOLE_R = 0.054, BALL_R = 0.02135, FT = 0.3048;
  const SKID_MU = 0.4, START_ROLL = 0.2, RIM = 1.0;

  /* ---------- helpers ---------- */
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  /* ---------- the ground ---------- */
  // A green is a tilt, some gaussian bumps and hollows, and tiers (a smooth step along a direction).
  function height(g, x, z) {
    let h = g.tilt[0] * x + g.tilt[1] * z;
    for (const b of g.bumps) h += b.a * Math.exp(-((x - b.x) ** 2 + (z - b.z) ** 2) / (2 * b.s * b.s));
    for (const t of g.tiers) h += t.h / 2 * (1 + Math.tanh(((x - t.x) * t.nx + (z - t.z) * t.nz) / t.w));
    const o = Math.hypot(x, z) - g.base * 1.35;
    if (o > 0) h += 0.0007 * o * o;
    return h;
  }
  function grad(g, x, z, out) {
    let gx = g.tilt[0], gz = g.tilt[1];
    for (const b of g.bumps) {
      const dx = x - b.x, dz = z - b.z, s2 = b.s * b.s, k = -b.a * Math.exp(-(dx * dx + dz * dz) / (2 * s2)) / s2;
      gx += k * dx; gz += k * dz;
    }
    for (const t of g.tiers) {
      const c = Math.cosh(((x - t.x) * t.nx + (z - t.z) * t.nz) / t.w), k = t.h / (2 * t.w * c * c);
      gx += k * t.nx; gz += k * t.nz;
    }
    const p = Math.hypot(x, z), o = p - g.base * 1.35;
    if (o > 0) { gx += 0.0014 * o * x / p; gz += 0.0014 * o * z / p; }
    out[0] = gx; out[1] = gz;
    return out;
  }
  function edge(g, x, z) { // metres outside the putting surface, negative on it
    const th = Math.atan2(z, x);
    let k = 1;
    for (const c of g.shape) k += c[1] * Math.cos(c[0] * th + c[2]);
    return Math.hypot(x, z) - g.base * k;
  }
  const inSand = (g, x, z) => g.bunkers.some(b => Math.hypot(x - b.x, z - b.z) < b.r);
  // The Stimpmeter releases a ball at 1.83 m/s, and the distance it rolls on the flat (in feet) is the green speed.
  const stimpDecel = s => 1.83 * 1.83 / (2 * s * FT);
  function decelAt(g, x, z) {
    const q = edge(g, x, z);
    if (q < 0) return stimpDecel(g.stimp);
    if (inSand(g, x, z)) return 9;
    return q < 0.8 ? 1.3 : 3.6;
  }

  /* ---------- the ball ---------- */
  // v is the ball's velocity and w the velocity of its roll. They differ while it skids off the putter.
  function newBall(x, z) { return { x, z, y: BALL_R, vx: 0, vz: 0, vy: 0, wx: 0, wz: 0, st: 'stop', t: 0, lip: 0, hit: 0, settle: 0 }; }
  function strike(b, ang, v0) {
    b.vx = Math.sin(ang) * v0; b.vz = Math.cos(ang) * v0; b.vy = 0;
    b.wx = b.vx * START_ROLL; b.wz = b.vz * START_ROLL; b.st = 'roll'; b.t = 0; b.lip = 0; b.hit = 0; b.settle = 0;
  }
  const tmp = [0, 0];
  function step(b, g, dt, noHole) {
    if (b.st === 'stop' || b.st === 'in') return;
    b.t += dt;
    if (b.st === 'cup') { const n = 4; for (let i = 0; i < n && b.st === 'cup'; i++) cupStep(b, g, dt / n); return; }
    grad(g, b.x, b.z, tmp);
    const gx = tmp[0], gz = tmp[1], dec = decelAt(g, b.x, b.z);
    const sx = b.vx - b.wx, sz = b.vz - b.wz, slip = Math.hypot(sx, sz);
    let sp = Math.hypot(b.vx, b.vz);
    if (slip > 0.03) { // skidding
      const f = SKID_MU * G * dt;
      if (3.5 * f >= slip) { b.vx = b.wx = (5 * b.vx + 2 * b.wx) / 7; b.vz = b.wz = (5 * b.vz + 2 * b.wz) / 7; }
      else {
        const ux = sx / slip, uz = sz / slip;
        b.vx -= (f * ux) + G * gx * dt; b.vz -= (f * uz) + G * gz * dt;
        b.wx += 2.5 * f * ux; b.wz += 2.5 * f * uz;
      }
    } else { // true roll: 5/7 of gravity acts, the rest goes into spin
      const ax = -G * gx * 5 / 7, az = -G * gz * 5 / 7, pull = Math.hypot(ax, az);
      if (sp < dec * dt * 1.5 + 0.004) {
        if (pull < dec * 1.12) { b.vx = b.vz = b.wx = b.wz = 0; b.st = 'stop'; return; }
        const k = (pull - dec) / pull; b.vx += ax * k * dt; b.vz += az * k * dt;
      } else { b.vx += (ax - dec * b.vx / sp) * dt; b.vz += (az - dec * b.vz / sp) * dt; }
      b.wx = b.vx; b.wz = b.vz;
    }
    b.x += b.vx * dt; b.z += b.vz * dt;
    if (g.walls.length) hitWalls(b, g);
    if (!noHole && Math.hypot(b.x - g.hole.x, b.z - g.hole.z) < HOLE_R) { b.st = 'cup'; b.y = BALL_R; b.vy = 0; }
    if (b.t > 40) b.st = 'stop';
  }
  // Pegs, mugs and boards are thick line segments. The ball leaves them already rolling: if it kept its old spin it would skid and curl away on a flat green.
  function hitWalls(b, g) {
    for (const w of g.walls) {
      const dx = w.x2 - w.x1, dz = w.z2 - w.z1, l2 = dx * dx + dz * dz;
      const k = l2 ? clamp(((b.x - w.x1) * dx + (b.z - w.z1) * dz) / l2, 0, 1) : 0;
      let nx = b.x - (w.x1 + k * dx), nz = b.z - (w.z1 + k * dz); const d = Math.hypot(nx, nz), m = w.r + BALL_R;
      if (d >= m || d === 0) continue;
      nx /= d; nz /= d; b.x += nx * (m - d); b.z += nz * (m - d);
      const vn = b.vx * nx + b.vz * nz;
      if (vn < 0) { b.vx -= (1 + w.e) * vn * nx; b.vz -= (1 + w.e) * vn * nz; b.wx = b.vx; b.wz = b.vz; b.hit = Math.max(b.hit, -vn); }
    }
  }
  // Over the hole the ball is in free fall, touching only the rim, the wall and the bottom of the cup.
  // Lip outs and hop outs come from this contact, nothing decides them in advance.
  function cupStep(b, g, dt) {
    b.vy -= G * dt; b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt;
    let dx = b.x - g.hole.x, dz = b.z - g.hole.z, d = Math.hypot(dx, dz) || 1e-9; const ux = dx / d, uz = dz / d;
    if (d >= HOLE_R && b.y > -BALL_R * 0.2) {
      if (b.y <= BALL_R) { b.y = BALL_R; if (b.vy < 0) b.vy = 0; }
      if (d > HOLE_R + 0.004 && b.y <= BALL_R + 1e-4) { b.st = 'roll'; b.y = BALL_R; b.vy = 0; b.wx = b.vx; b.wz = b.vz; b.lip++; }
      return;
    }
    if (b.y > 0) { // against the rim
      const e = d - HOLE_R, L = Math.hypot(e, b.y);
      if (L < BALL_R) {
        const nr = e / L, ny = b.y / L, push = BALL_R - L;
        b.x += ux * nr * push; b.z += uz * nr * push; b.y += ny * push;
        const vn = (b.vx * ux + b.vz * uz) * nr + b.vy * ny;
        if (vn < 0) { const j = -RIM * vn; b.vx += ux * nr * j; b.vz += uz * nr * j; b.vy += ny * j; if (-vn > 0.15) b.hit = Math.max(b.hit, -vn); }
      }
    } else { // inside the cup
      const m = HOLE_R - BALL_R;
      if (d > m) {
        b.x = g.hole.x + ux * m; b.z = g.hole.z + uz * m;
        const vr = b.vx * ux + b.vz * uz;
        if (vr > 0) { b.vx -= 1.35 * vr * ux; b.vz -= 1.35 * vr * uz; b.hit = Math.max(b.hit, vr); }
      }
      if (b.y < -0.1 + BALL_R) { b.y = -0.1 + BALL_R; if (b.vy < 0) { b.hit = Math.max(b.hit, -b.vy); b.vy *= -0.35; } b.vx *= 0.97; b.vz *= 0.97; }
      b.settle += dt;
      if (b.settle > 0.7) b.st = 'in';
    }
  }
  // How far a putt struck at v0 rolls on a flat green, and the strike needed for a distance.
  function flatRoll(stimp, v0) {
    const v = v0 * (5 + 2 * START_ROLL) / 7;
    return (v0 * v0 - v * v) / (2 * SKID_MU * G) + v * v / (2 * stimpDecel(stimp));
  }
  const flatStrike = (stimp, d) => Math.sqrt(d / flatRoll(stimp, 1));
  function run(g, x, z, ang, v0, o = {}) {
    const b = newBall(x, z), dt = o.dt || 1 / 240, path = o.path ? [[x, z]] : null; strike(b, ang, v0);
    let n = 0;
    while (b.st !== 'stop' && b.st !== 'in') { step(b, g, dt, o.noHole); if (path && ++n % 6 === 0) path.push([b.x, b.z]); }
    if (path) path.push([b.x, b.z]);
    b.path = path; b.holed = b.st === 'in';
    return b;
  }

  /* ---------- the right read ---------- */
  // Finds the line and pace that cross the middle of the hole at a good holing speed.
  function solve(g, x, z, arrive = 0.7) {
    const dx = g.hole.x - x, dz = g.hole.z - z, D = Math.hypot(dx, dz), fx = dx / D, fz = dz / D, a0 = Math.atan2(dx, dz);
    const shot = (a, v) => { // where and how fast it crosses the line through the hole
      const b = newBall(x, z); strike(b, a, v); let along = 0;
      while (b.st !== 'stop') { step(b, g, 1 / 120, true); along = (b.x - x) * fx + (b.z - z) * fz; if (along >= D || b.t > 25) break; }
      return { left: (b.x - x) * fz - (b.z - z) * fx, reach: along >= D, sp: Math.hypot(b.vx, b.vz) };
    };
    const lineFor = v => {
      let lo = -1, hi = 1, m = 0, s;
      for (let i = 0; i < 15; i++) { m = (lo + hi) / 2; s = shot(a0 + m, v); if (s.left > 0) hi = m; else lo = m; }
      s.off = m; return s;
    };
    let lo = 0.3, hi = 9, best = null;
    for (let i = 0; i < 13; i++) {
      const v = (lo + hi) / 2, s = lineFor(v);
      if (s.reach && s.sp >= arrive) { hi = v; best = { ang: a0 + s.off, off: s.off, v0: v, sp: s.sp }; } else lo = v;
    }
    return best && Math.abs(best.off) < 0.95 ? best : null;
  }

  /* ---------- making greens ---------- */
  function blankGreen(o) {
    return Object.assign({ seed: 1, base: 10, tilt: [0, 0], bumps: [], tiers: [], shape: [[2, 0.1, 1], [3, 0.05, 2]], stimp: 10, hole: { x: 0, z: 0 }, bunkers: [], walls: [], look: 0, mow: 0.5 }, o);
  }
  function makeGreen(seed, o = {}) {
    const r = rng(seed), rr = (a, b) => a + (b - a) * r(), ang = rr(0, 6.283), t = rr(0.006, 0.02);
    const g = blankGreen({ seed, base: rr(9.5, 12), tilt: [Math.cos(ang) * t, Math.sin(ang) * t], stimp: Math.round(rr(9, 12) * 2) / 2, look: Math.floor(r() * 3), mow: rr(0, 3.1) });
    g.shape = [[2, rr(0.04, 0.17), rr(0, 6.3)], [3, rr(0.02, 0.08), rr(0, 6.3)], [5, rr(0, 0.025), rr(0, 6.3)]];
    const n = 4 + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const a = rr(0, 6.283), d = g.base * Math.sqrt(r()) * 0.95, s = rr(1.9, 4.2);
      g.bumps.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, s, a: (r() < 0.5 ? -1 : 1) * s * rr(0.025, 0.075) });
    }
    if (r() < 0.35) { const a = rr(0, 6.283), h = rr(0.18, 0.34); g.tiers.push({ x: rr(-2, 2), z: rr(-2, 2), nx: Math.cos(a), nz: Math.sin(a), h, w: rr(1.3, 2) }); }
    const nb = Math.floor(r() * 3);
    for (let i = 0; i < nb; i++) {
      const a = rr(0, 6.283); let k = 1; for (const c of g.shape) k += c[1] * Math.cos(c[0] * a + c[2]);
      const R = rr(1.8, 2.8), d = g.base * k + R + 1.6; g.bunkers.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: R });
    }
    return Object.assign(g, o);
  }
  const steep = (g, x, z) => Math.hypot(...grad(g, x, z, [0, 0]));
  // A putt of about this length in feet that has a fair pin and a line that goes in.
  function makePutt(seed, feet, o = {}) {
    const D = feet * FT;
    for (let k = 0; k < 40; k++) {
      const s = (seed + k * 7919) >>> 0, g = makeGreen(s, o), r = rng(s ^ 0x5bd1e995);
      for (let i = 0; i < 40; i++) {
        const a = r() * 6.283, d = g.base * 0.85 * Math.sqrt(r()), hx = Math.cos(a) * d, hz = Math.sin(a) * d;
        if (edge(g, hx, hz) > -1.3 || steep(g, hx, hz) > 0.026) continue;
        const c = r() * 6.283, x = hx + Math.cos(c) * D, z = hz + Math.sin(c) * D;
        if (edge(g, x, z) > -0.5 || steep(g, x, z) > 0.055) continue;
        g.hole = { x: hx, z: hz };
        const best = solve(g, x, z);
        if (!best || Math.abs(best.off) > 0.5 || best.v0 > 6.6 || !run(g, x, z, best.ang, best.v0).holed) continue;
        return { green: g, x, z, best };
      }
    }
    return null;
  }

  /* ---------- scoring ---------- */
  // Average putts a tour professional takes to hole out, by distance in feet (rounded, after Broadie's strokes gained work).
  const TOUR = [[0, 1], [2, 1.01], [3, 1.04], [4, 1.13], [5, 1.23], [6, 1.34], [8, 1.5], [10, 1.61], [15, 1.78], [20, 1.87], [30, 1.98], [40, 2.06], [50, 2.14], [60, 2.21], [90, 2.4]];
  function tourAverage(ft) {
    for (let i = 1; i < TOUR.length; i++) if (ft <= TOUR[i][0]) { const a = TOUR[i - 1], b = TOUR[i]; return a[1] + (b[1] - a[1]) * (ft - a[0]) / (b[0] - a[0]); }
    return 2.45;
  }

  /* ---------- sets ---------- */
  function dailySet(key) { // key is yyyymmdd
    const r = rng(key * 31 + 7);
    return [5, 11, 20, 32, 48].map((d, i) => ({ seed: (key * 97 + i * 1009) >>> 0, feet: Math.round(d * (0.85 + r() * 0.3)) }));
  }
  function nineSet(seed) {
    const r = rng(seed), d = [4, 7, 9, 12, 15, 20, 26, 35, 45];
    for (let i = 8; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; }
    return d.map((f, i) => ({ seed: (seed + i * 1009) >>> 0, feet: f }));
  }

  /* ---------- trick shots ---------- */
  const peg = (x, z, r = 0.005, kind = 'tee') => ({ x1: x, z1: z, x2: x, z2: z, r, e: 0.4, kind });
  const board = (x1, z1, x2, z2) => ({ x1, z1, x2, z2, r: 0.05, e: 0.6, kind: 'board' });
  const TRICKS = [
    { name: 'The tee gate', tip: 'A gate not much wider than the ball. Start it on line.', x: 0, z: -1.5, gates: [[0.45, 0.075]], g: { tilt: [0.012, 0], hole: { x: 0, z: 1.5 }, look: 1 } },
    { name: 'The big swinger', tip: 'The whole green leans one way. Aim miles wide and let it come back.', x: 0, z: -2.6, g: { tilt: [-0.045, 0.004], stimp: 11, hole: { x: 0, z: 2.6 }, look: 2 } },
    { name: 'Over the hump', tip: 'Enough to climb it, not a foot more.', x: 0, z: -2.4, g: { bumps: [{ x: 0.2, z: -0.5, s: 1.1, a: 0.2 }], stimp: 9, hole: { x: 0, z: 2.5 }, look: 0 } },
    { name: 'Down the glass', tip: 'Downhill on a lightning fast green. Barely breathe on it.', x: 0.4, z: 2.6, g: { tilt: [0.012, 0.04], stimp: 13, hole: { x: 0, z: -2.2 }, look: 2 } },
    { name: 'Snake in the grass', tip: 'Breaks one way, then the other, with a gate on each bend.', x: 0, z: -4, gates: [[0.3, 0.12], [0.7, 0.12]], g: { bumps: [{ x: -1.6, z: -1.8, s: 1.4, a: 0.1 }, { x: 1.7, z: 1.4, s: 1.4, a: 0.12 }], stimp: 10.5, hole: { x: 0, z: 4 }, look: 1 } },
    { name: 'Round the mug', tip: 'Someone left their tea on your line. Use the slope to go round it.', x: 0, z: -2, g: { tilt: [0.035, 0], stimp: 10.5, hole: { x: 0, z: 2 }, walls: [peg(0, 0.1, 0.05, 'mug')], look: 0 } },
    { name: 'Off the sleeper', tip: 'The straight route is shut. Bank it off the far board.', x: -0.9, z: -1.6, g: { hole: { x: -0.9, z: 1.5 }, walls: [board(-1.6, 0, -0.35, 0), board(0.9, -1.2, 0.9, 1.4)], stimp: 10, look: 1 } },
    { name: 'The horseshoe', tip: 'Putt up the bank and let it curl all the way back round.', x: -0.9, z: -1, aim0: 0.45, limit: 0.75, g: { tiers: [{ x: 0, z: 1.9, nx: 0, nz: 1, h: 0.75, w: 1.5 }], stimp: 11, hole: { x: 0.9, z: -1 }, look: 2 } },
    { name: 'The boomerang', tip: 'The hole is behind you. Send it up the bank and wait.', x: 0, z: -0.6, aim0: 0, limit: 1, g: { tiers: [{ x: 0, z: 1.9, nx: 0, nz: 1, h: 0.8, w: 1.4 }], bumps: [{ x: 1.8, z: 1, s: 1.2, a: 0.05 }], stimp: 11.5, hole: { x: 0, z: -2 }, look: 0 } },
    { name: 'The bomb', tip: 'Seventy feet, up a tier, into a saucer. Holing it is showing off.', x: -1.5, z: -10.6, g: { base: 13.5, shape: [[2, 0.05, 3.1]], tilt: [0.01, 0.004], tiers: [{ x: 0, z: 1, nx: 0.2, nz: 0.98, h: 0.28, w: 1.8 }], bumps: [{ x: 1, z: 10.6, s: 1.7, a: -0.1 }, { x: 3, z: -5, s: 3, a: 0.1 }], stimp: 10, hole: { x: 1, z: 10.6 }, look: 1 } }
  ];
  const TRICK_LINES = { 5: [0.15, 2.8], 6: [0.978, 3.6], 7: [0.48, 2.68], 8: [0.228, 2.68] }; // lines the solver cannot find by itself: [angle, speed]
  function buildTrick(i) {
    const t = TRICKS[i], g = blankGreen(JSON.parse(JSON.stringify(t.g))); g.seed = 500 + i;
    const L = TRICK_LINES[i], best = L ? { ang: L[0], v0: L[1], off: 0 } : solve(g, t.x, t.z);
    if (t.gates && best) {
      const p = run(g, t.x, t.z, best.ang, best.v0, { path: true }).path;
      const D = Math.hypot(g.hole.x - t.x, g.hole.z - t.z);
      for (const [f, w] of t.gates) {
        const k = Math.max(1, p.findIndex(q => Math.hypot(q[0] - t.x, q[1] - t.z) >= f * D)), a = p[k - 1], b = p[k + 1] || p[k];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
        for (const s of [-1, 1]) g.walls.push(peg(p[k][0] + s * nx * w / 2, p[k][1] + s * nz * w / 2));
      }
    }
    return { green: g, x: t.x, z: t.z, best, aim0: t.aim0, limit: t.limit, name: t.name, tip: t.tip };
  }

  return { G, HOLE_R, BALL_R, FT, rng, clamp, height, grad, edge, steep, stimpDecel, newBall, strike, step, run, flatRoll, flatStrike, solve, makeGreen, makePutt, blankGreen, tourAverage, dailySet, nineSet, TRICKS, TRICK_LINES, buildTrick };
})();
if (typeof module !== 'undefined') module.exports = TR;

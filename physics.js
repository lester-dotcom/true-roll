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

  /* ---------- ramps and water, for the trick shots ---------- */
  // A strip is a rectangle on the green. x, z is the middle of its near edge, a the way it points, l its length and w its width.
  function onStrip(s, x, z) { // [distance along, distance across], or null off it
    const sa = Math.sin(s.a), ca = Math.cos(s.a), u = (x - s.x) * sa + (z - s.z) * ca, v = (x - s.x) * ca - (z - s.z) * sa;
    return u >= 0 && u <= s.l && Math.abs(v) <= s.w / 2 ? [u, v] : null;
  }
  // A ramp curves up from nothing, so the ball rolls on smoothly, then runs straight to a sharp lip h high.
  const CURVE = 0.35;
  // A bank is a curved wall, like the outside of a velodrome: r is where it starts to rise from the grass, w how wide it is, h how high,
  // and it runs from angle t0 to t1 round the middle x, z. It gets steeper towards the top, so a faster ball climbs higher and still comes round. Each end rises from flat over FADE radians.
  const FADE = 0.55;
  function rampAt(q, x, z) { // [height, slope in x, slope in z], or null off it
    if (q.r) {
      const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz), t = Math.atan2(dx, dz); if (d < q.r || d > q.r + q.w || t < q.t0 || t > q.t1) return null;
      const e = (d - q.r) / q.w, near = Math.min(1, (t - q.t0) / FADE, (q.t1 - t) / FADE), f = near * near * (3 - 2 * near); // f: 0 at the ends, 1 along the middle
      const k = 2 * q.h * e * f / q.w / d, m = near < 1 ? 6 * near * (1 - near) / FADE * (t - q.t0 < q.t1 - t ? 1 : -1) * q.h * e * e / d / d : 0; return [q.h * e * e * f, k * dx + m * dz, k * dz - m * dx];
    }
    const p = onStrip(q, x, z); if (!p) return null;
    const t = p[0] / q.l, k = q.h / (1 - CURVE / 2), m = (t < CURVE ? k * t / CURVE : k) / q.l; return [t < CURVE ? k * t * t / (2 * CURVE) : k * (t - CURVE / 2), m * Math.sin(q.a), m * Math.cos(q.a)];
  }
  function surface(g, x, z) { let h = height(g, x, z); if (g.ramps) for (const q of g.ramps) { const p = rampAt(q, x, z); if (p) h += p[0]; } return h; }
  const inWater = (g, x, z) => g.water.some(q => onStrip(q, x, z)) && !g.planks.some(q => onStrip(q, x, z));

  /* ---------- the ball ---------- */
  // v is the ball's velocity and w the velocity of its roll. They differ while it skids off the putter.
  function newBall(x, z) { return { x, z, y: BALL_R, vx: 0, vz: 0, vy: 0, wx: 0, wz: 0, st: 'stop', t: 0, lip: 0, hit: 0, settle: 0 }; }
  function strike(b, ang, v0) {
    b.vx = Math.sin(ang) * v0; b.vz = Math.cos(ang) * v0; b.vy = 0;
    b.wx = b.vx * START_ROLL; b.wz = b.vz * START_ROLL; b.st = 'roll'; b.t = 0; b.lip = 0; b.hit = 0; b.settle = 0; b.ramp = null; b.wet = false;
  }
  const tmp = [0, 0];
  function step(b, g, dt, noHole) {
    if (b.st === 'stop' || b.st === 'in') return;
    b.t += dt;
    if (b.st === 'cup') { const n = 4; for (let i = 0; i < n && b.st === 'cup'; i++) cupStep(b, g, dt / n); return; }
    if (b.st === 'air') { airStep(b, g, dt, noHole); return; }
    grad(g, b.x, b.z, tmp);
    const x0 = b.x, z0 = b.z, on = b.ramp && rampAt(b.ramp, x0, z0); if (on) { tmp[0] += on[1]; tmp[1] += on[2]; }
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
    if (g.ramps && meetRamp(b, g, x0, z0, on, gx, gz)) return;
    if (g.water && inWater(g, b.x, b.z)) { sink(b); return; }
    if (g.walls.length) hitWalls(b, g);
    if (!noHole && Math.hypot(b.x - g.hole.x, b.z - g.hole.z) < HOLE_R) { b.st = 'cup'; b.y = BALL_R; b.vy = 0; }
    if (b.t > 40) b.st = 'stop';
  }
  function sink(b) { b.st = 'stop'; b.wet = true; b.y = BALL_R; b.vx = b.vz = b.vy = b.wx = b.wz = 0; }
  // Rolling on to a ramp, off its lip or sides, or into its flank. True when the ball has taken off.
  function meetRamp(b, g, x0, z0, on, gx, gz) {
    if (on) {
      if (rampAt(b.ramp, b.x, b.z)) return false;
      b.ramp = null; if (on[0] < 0.004) return false;
      b.st = 'air'; b.vy = b.vx * gx + b.vz * gz; b.y = height(g, x0, z0) + on[0] - height(g, g.hole.x, g.hole.z) + BALL_R; return true; // from here y is above the hole's level, as it is in the cup
    }
    for (const q of g.ramps) {
      const p = rampAt(q, b.x, b.z); if (!p) continue;
      if (p[0] < 0.012) { b.ramp = q; return false; }
      const D = Math.hypot(x0 - q.x, z0 - q.z), sa = q.r ? (x0 - q.x) / D : Math.sin(q.a), ca = q.r ? (z0 - q.z) / D : Math.cos(q.a), end = q.r ? D > q.r + q.w : (x0 - q.x) * sa + (z0 - q.z) * ca > q.l, nx = end ? sa : ca, nz = end ? ca : -sa, vn = b.vx * nx + b.vz * nz; // the back or a side
      b.x = x0; b.z = z0; b.vx -= 1.4 * vn * nx; b.vz -= 1.4 * vn * nz; b.wx = b.vx; b.wz = b.vz; b.hit = Math.max(b.hit, Math.abs(vn));
    }
    return false;
  }
  function airStep(b, g, dt, noHole) {
    b.vy -= G * dt; b.x += b.vx * dt; b.z += b.vz * dt; b.y += b.vy * dt;
    const base = height(g, g.hole.x, g.hole.z), up = b.y - BALL_R + base - height(g, b.x, b.z);
    if (g.walls.length) hitWalls(b, g, up);
    if (!noHole && b.y <= BALL_R && Math.hypot(b.x - g.hole.x, b.z - g.hole.z) < HOLE_R) { b.st = 'cup'; return; }
    const floor = surface(g, b.x, b.z) - base + BALL_R; if (b.y > floor) return;
    if (g.water && inWater(g, b.x, b.z)) { sink(b); return; }
    grad(g, b.x, b.z, tmp); const vn = b.vy - b.vx * tmp[0] - b.vz * tmp[1]; b.y = floor; b.hit = Math.max(b.hit, -vn * 0.5);
    if (vn < -0.3) { b.vy = b.vx * tmp[0] + b.vz * tmp[1] - 0.3 * vn; b.vx *= 0.96; b.vz *= 0.96; } // grass takes most of the bounce
    else { b.st = 'roll'; b.y = BALL_R; b.vy = 0; b.ramp = (g.ramps || []).find(q => rampAt(q, b.x, b.z)) || null; }
    b.wx = b.vx; b.wz = b.vz;
  }
  // Pegs, mugs and boards are thick line segments. The ball leaves them already rolling: if it kept its old spin it would skid and curl away on a flat green.
  function hitWalls(b, g, up = 0) { // up: how far the ball is off the ground
    for (const w of g.walls) {
      if (up > (w.h ?? 0.14)) continue;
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
  /* ---------- other balls, and pins ---------- */
  // A table holds everything the putted ball can knock into: more golf balls, and bowling pins.
  const PIN = { r: 0.028, h: 0.17, m: 0.3, gap: 0.095, tip: 0.22 }; // radius, height, mass (a ball is 1), spacing, speed that knocks one over
  const newPin = (x, z, n) => ({ n, x, z, vx: 0, vz: 0, dx: 0, dz: 1, th: 0, om: 0, turn: 0, wob: 0, st: 'up' });
  function rack(g) { // ten pins in a triangle, the head pin at the target, pointing back at the tee
    const h = g.hole, t = g.tee, l = Math.hypot(h.x - t.x, h.z - t.z), fx = (h.x - t.x) / l, fz = (h.z - t.z) / l, out = []; let n = 1;
    for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) { const a = row * PIN.gap * 0.866, b = (i - row / 2) * PIN.gap; out.push(newPin(h.x + fx * a - fz * b, h.z + fz * a + fx * b, n++)); }
    return out;
  }
  function newTable(g, pins) { return { balls: (g.balls || []).map(o => Object.assign(newBall(o.x, o.z), { c: o.c, want: !!o.want })), pins: pins || (g.spare ? rack(g).filter(p => g.spare.includes(p.n)) : []), click: 0, clack: 0 }; }
  // Two balls: find the moment they touched within this step, so the line of centres is right however fast they were going.
  function hitBalls(a, b, dt, T) {
    if (a.st === 'cup' || a.st === 'in' || b.st === 'cup' || b.st === 'in') return;
    const vx = b.vx - a.vx, vz = b.vz - a.vz, px = b.x - a.x - vx * dt, pz = b.z - a.z - vz * dt, D = 2 * BALL_R;
    const A = vx * vx + vz * vz, q = px * vx + pz * vz, c = px * px + pz * pz - D * D; if (q >= 0 || A < 1e-9) return;
    const k = q * q - A * c; if (k < 0) return; const t = Math.max(0, (-q - Math.sqrt(k)) / A); if (t > dt) return;
    const nx = (px + vx * t) / D, nz = (pz + vz * t) / D, back = dt - t, vn = vx * nx + vz * nz; if (vn >= 0) return;
    const j = -vn * (1 + 0.92) / 2;
    for (const [o, s] of [[a, -1], [b, 1]]) {
      const ux = o.vx, uz = o.vz; o.vx += s * j * nx; o.vz += s * j * nz; o.x += (o.vx - ux) * back; o.z += (o.vz - uz) * back;
      o.wx = o.vx + (o.wx - o.vx) * 0.4; o.wz = o.vz + (o.wz - o.vz) * 0.4; // some of the old roll carries on, which is follow through
      if (o.st === 'stop') { o.st = 'roll'; o.t = 0; }
    }
    T.click = Math.max(T.click, -vn);
  }
  function shove(p, vx, vz, side) { // a pin is struck: it goes over, or just rocks
    if (p.st !== 'up') { p.vx += vx; p.vz += vz; return; }
    const v = Math.hypot(vx, vz); if (v < PIN.tip) { p.wob = Math.max(p.wob, v / PIN.tip); return; }
    p.st = 'fall'; p.vx = vx; p.vz = vz; p.dx = vx / v; p.dz = vz / v; p.om = 2.5 + Math.min(9, v * 5); p.turn = side * Math.min(5, v * 2);
  }
  // The nearest point of a pin to a place, seen from above. A falling pin covers more ground the further it leans.
  function reach(p, x, z) { const l = PIN.h * Math.sin(p.th), k = l > 0 ? clamp((x - p.x) * p.dx + (z - p.z) * p.dz, 0, l) : 0; return [p.x + p.dx * k, p.z + p.dz * k]; }
  function pinStep(T, b, dt) {
    for (const p of T.pins) {
      if (p.st === 'gone') continue;
      if (p.st === 'up') p.wob *= Math.exp(-3 * dt);
      else {
        if (p.st === 'fall') { p.om += 60 * Math.sin(p.th) * dt; p.th += p.om * dt; if (p.th >= Math.PI / 2) { p.th = Math.PI / 2; p.st = 'down'; } }
        const c = Math.cos(p.turn * dt), s = Math.sin(p.turn * dt), dx = p.dx * c - p.dz * s; p.dz = p.dx * s + p.dz * c; p.dx = dx; p.turn *= Math.exp(-4 * dt);
        const v = Math.hypot(p.vx, p.vz), k = v > 0 ? Math.max(0, v - 4.5 * dt) / v : 0; p.vx *= k; p.vz *= k; p.x += p.vx * dt; p.z += p.vz * dt;
      }
      if (b.st === 'roll' || b.st === 'stop') { // the ball against this pin
        const [x, z] = reach(p, b.x, b.z), nx0 = x - b.x, nz0 = z - b.z, d = Math.hypot(nx0, nz0) || 1e-9, m = BALL_R + PIN.r * (p.st === 'up' ? 1 : 0.75);
        if (d < m) {
          const nx = nx0 / d, nz = nz0 / d, vn = (p.vx - b.vx) * nx + (p.vz - b.vz) * nz; b.x -= nx * (m - d) * 0.5; b.z -= nz * (m - d) * 0.5; if (p.st !== 'up') { p.x += nx * (m - d) * 0.5; p.z += nz * (m - d) * 0.5; }
          if (vn < 0 && b.st === 'roll') { const j = -vn * 1.55 / (1 + 1 / PIN.m); b.vx -= j * nx; b.vz -= j * nz; b.wx = b.vx; b.wz = b.vz; T.clack = Math.max(T.clack, -vn); shove(p, j / PIN.m * nx, j / PIN.m * nz, (nx * b.vz - nz * b.vx) > 0 ? 1 : -1); }
        }
      }
      if (p.st === 'fall' || (p.st === 'down' && p.vx * p.vx + p.vz * p.vz > 0.01)) for (const q of T.pins) { // a pin on its way over takes others with it
        if (q === p || q.st !== 'up') continue;
        const [x, z] = reach(p, q.x, q.z), dx = q.x - x, dz = q.z - z, d = Math.hypot(dx, dz) || 1e-9; if (d >= PIN.r * 1.85) continue;
        const tip = p.st === 'fall' ? p.om * Math.hypot(x - p.x, z - p.z) * 0.6 : 0, nx = dx / d, nz = dz / d, vn = (p.vx + p.dx * tip) * nx + (p.vz + p.dz * tip) * nz;
        if (vn > 0) { const j = vn * 0.72; p.vx -= j * nx; p.vz -= j * nz; p.om *= 0.8; T.clack = Math.max(T.clack, vn * 0.7); shove(q, j * nx, j * nz, (p.n + q.n) % 2 ? 1 : -1); }
      }
    }
  }
  function stepAll(b, T, g, dt) {
    step(b, g, dt, g.noHole); for (const o of T.balls) step(o, g, dt, g.noHole);
    for (let i = 0; i < T.balls.length; i++) { hitBalls(b, T.balls[i], dt, T); for (let j = i + 1; j < T.balls.length; j++) hitBalls(T.balls[i], T.balls[j], dt, T); }
    if (T.pins.length) pinStep(T, b, dt);
  }
  const still = o => o.st === 'stop' || o.st === 'in';
  function settled(b, T, g) {
    if (!T.balls.every(still) || T.pins.some(p => p.st === 'fall' || (p.st === 'down' && Math.hypot(p.vx, p.vz) > 0.02))) return false;
    if (still(b)) return true; if (!T.pins.length) return false;
    const h = g.hole, t = g.tee, l = Math.hypot(h.x - t.x, h.z - t.z); return ((b.x - h.x) * (h.x - t.x) + (b.z - h.z) * (h.z - t.z)) / l > 0.75; // past the pins and not coming back
  }
  const potted = (b, T) => T.balls.every(o => !o.want || o.st === 'in') && b.st !== 'in'; // every red is down and the white is not
  const cleared = T => T.pins.every(p => p.st !== 'up');
  // Ten pin scoring over any number of frames. The last frame earns extra balls for a strike or a spare.
  function bowlScore(rolls, frames = 5) {
    const out = []; let i = 0, sum = 0;
    for (let f = 0; f < frames; f++) {
      const last = f === frames - 1, a = rolls[i], b = rolls[i + 1], c = rolls[i + 2], strike = a === 10, spare = !strike && a + b === 10, need = strike || spare ? 3 : 2;
      const have = rolls.slice(i, i + (last ? need : strike ? 1 : 2)), full = rolls.length >= i + need; if (full) sum += a + b + (need === 3 ? c : 0);
      out.push({ rolls: have, total: full ? sum : null, over: last ? full : strike || have.length === 2 }); i += strike ? 1 : 2;
    }
    return out;
  }
  // Five lanes, each with more to read than the last. The seed picks which way they lean.
  function bowlLanes(seed) {
    const r = rng(seed + 31), s = () => r() < 0.5 ? -1 : 1, k = () => 0.85 + r() * 0.3, a = s(), b = s(), c = s(), d = s();
    return [
      { name: 'Flat lane', D: 2.4, g: { tilt: [0.002 * a, 0] } },
      { name: 'Leaning lane', D: 2.7, g: { tilt: [0.022 * b * k(), 0] } },
      { name: 'Uphill lane', D: 3, g: { tilt: [0.012 * c * k(), 0.03] } },
      { name: 'Over the hump', D: 3.4, g: { bumps: [{ x: 0.35 * d, z: -0.2, s: 0.6, a: 0.06 * k() }] } },
      { name: 'Big swinger', D: 3.8, g: { tilt: [0.034 * a * k(), 0.004], stimp: 11 } }
    ].map((l, i) => { const g = blankGreen({ stimp: 10, ...l.g, hole: { x: 0, z: l.D / 2 }, look: i % 3 }); g.seed = 700 + i; g.noHole = true; g.tee = { x: 0, z: -l.D / 2 }; return { name: l.name, green: g }; });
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
    if (g.balls || g.spare) { // a shot at other balls or pins: holed means the reds dropped and the white stayed up, or the pins all went over
      const T = newTable(g), ps = T.balls.map(q => [[q.x, q.z]]);
      while (!settled(b, T, g)) { stepAll(b, T, g, dt); if (path && ++n % 6 === 0) { if (!still(b)) path.push([b.x, b.z]); T.balls.forEach((q, i) => { if (!still(q)) ps[i].push([q.x, q.z]); }); } }
      b.path = path; b.holed = g.spare ? cleared(T) : potted(b, T); b.red = ps[T.balls.findIndex(q => q.want)]; return b;
    }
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
  // Each course has its own ranges for size, speed (Stimpmeter feet), slope and shape. bump is how sharp the humps are, dip the share that are hollows.
  // The first course also makes the daily greens, so changing its numbers changes Today's five for everyone.
  const COURSES = [
    { name: 'Parkland', note: 'A bit of everything.', base: [9.5, 12], speed: [9, 12], tilt: [0.006, 0.02], n: 4, wide: [1.9, 4.2], bump: [0.025, 0.075], dip: 0.5, tier: 0.35, step: [0.18, 0.34], sand: 3, pit: [1.8, 2.8] },
    { name: 'Highlands', note: 'Slowish greens by a loch, with big rolling humps.', look: 3, base: [11, 13], speed: [8, 9], tilt: [0.004, 0.014], n: 6, wide: [2.2, 4.4], bump: [0.05, 0.105], dip: 0.5, tier: 0.15, step: [0.18, 0.3], sand: 4, pit: [1, 1.5] },
    { name: 'Snow and ice', note: 'Glassy and lightning fast. Barely touch it, and allow for miles of break.', look: 4, base: [9.5, 11.5], speed: [13, 14], tilt: [0.01, 0.022], n: 3, wide: [2.6, 4.6], bump: [0.025, 0.055], dip: 0.5, tier: 0.15, step: [0.16, 0.24], sand: 0, pit: [1.8, 2.8] },
    { name: 'Jungle', note: 'Thick, damp and slow, with lots of little lumps. Give it a proper hit.', look: 5, base: [9.5, 11.5], speed: [6.5, 7.5], tilt: [0.006, 0.018], n: 8, wide: [1.4, 2.6], bump: [0.05, 0.1], dip: 0.5, tier: 0.2, step: [0.18, 0.3], sand: 2, pit: [1.6, 2.4] },
    { name: 'Volcano', note: 'Wild ridges and craters beside a lake of lava.', look: 6, base: [10, 12.5], speed: [10, 11], tilt: [0.006, 0.018], n: 8, wide: [1.6, 3.2], bump: [0.07, 0.13], dip: 0.65, tier: 0.4, step: [0.25, 0.4], sand: 3, pit: [1.8, 2.8] },
    { name: 'Desert', note: 'Quick greens on two levels. Find the right shelf.', look: 7, base: [10, 12], speed: [11, 12], tilt: [0.004, 0.012], n: 2, wide: [2.2, 4], bump: [0.02, 0.05], dip: 0.5, tier: 1, step: [0.32, 0.5], sand: 3, pit: [2, 3] },
    { name: 'Night', note: 'Quick greens under the floodlights, with long swinging slopes.', look: 8, base: [10, 12], speed: [10.5, 11.5], tilt: [0.008, 0.02], n: 4, wide: [2.4, 4.6], bump: [0.035, 0.08], dip: 0.5, tier: 0.3, step: [0.2, 0.34], sand: 2, pit: [1.6, 2.4] }
  ];
  function makeGreen(seed, o = {}) {
    const K = COURSES[o.course || 0], r = rng(seed), rr = (a, b) => a + (b - a) * r(), of = p => rr(p[0], p[1]), ang = rr(0, 6.283), t = of(K.tilt);
    const g = blankGreen({ seed, base: of(K.base), tilt: [Math.cos(ang) * t, Math.sin(ang) * t], stimp: Math.round(of(K.speed) * 2) / 2, look: Math.floor(r() * 3), mow: rr(0, 3.1) });
    if (K.look) g.look = K.look;
    g.shape = [[2, rr(0.04, 0.17), rr(0, 6.3)], [3, rr(0.02, 0.08), rr(0, 6.3)], [5, rr(0, 0.025), rr(0, 6.3)]];
    const n = K.n + Math.floor(r() * 4);
    for (let i = 0; i < n; i++) {
      const a = rr(0, 6.283), d = g.base * Math.sqrt(r()) * 0.95, s = of(K.wide);
      g.bumps.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, s, a: (r() < K.dip ? -1 : 1) * s * of(K.bump) });
    }
    if (r() < K.tier) { const a = rr(0, 6.283), h = of(K.step); g.tiers.push({ x: rr(-2, 2), z: rr(-2, 2), nx: Math.cos(a), nz: Math.sin(a), h, w: rr(1.3, 2) }); }
    const nb = Math.floor(r() * K.sand);
    for (let i = 0; i < Math.min(nb, 2); i++) {
      const a = rr(0, 6.283); let k = 1; for (const c of g.shape) k += c[1] * Math.cos(c[0] * a + c[2]);
      const R = of(K.pit), d = g.base * k + R + 1.6; g.bunkers.push({ x: Math.cos(a) * d, z: Math.sin(a) * d, r: R });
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
  // How often a tour professional holes a putt, by distance in feet, from the same work.
  const HOLED = [[0, 1], [2, 0.99], [3, 0.96], [4, 0.88], [5, 0.77], [6, 0.66], [8, 0.5], [10, 0.4], [15, 0.23], [20, 0.15], [30, 0.07], [40, 0.04], [60, 0.02], [90, 0.01]];
  function tourHoles(ft) {
    for (let i = 1; i < HOLED.length; i++) if (ft <= HOLED[i][0]) { const a = HOLED[i - 1], b = HOLED[i]; return a[1] + (b[1] - a[1]) * (ft - a[0]) / (b[0] - a[0]); }
    return 0.01;
  }
  // A computer player's putts on each green. off is 0 for a tour professional and about 1 for a club golfer: fewer single putts and more threes, most of all from long range.
  function rival(seed, list, off) {
    const r = rng(seed >>> 0); r(); return list.map(s => { const one = tourHoles(s.feet) * (1 - 0.42 * off), three = clamp(tourAverage(s.feet) - 2 + tourHoles(s.feet) + off * 0.3 * clamp(s.feet / 30, 0.1, 1.2), 0, 0.6), q = r(); return q < one ? 1 : q > 1 - three ? 3 : 2; });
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

  // The weekend tournament: key is the Friday as yyyymmdd, round is 1 to 3. A different course each week, the same greens for everyone.
  // Six courses took turns until Night joined on Friday 8 January 2027, so weeks already played or shown keep their course. Adding another needs a new date in the same way.
  const tourCourse = key => { const w = d => Math.floor(Date.UTC(Math.floor(d / 1e4), Math.floor(d / 100) % 100 - 1, d % 100) / 6048e5), n = w(key) - w(20270108); return n < 0 ? w(key) % 6 : (n + 6) % 7; };
  const tourSet = (key, round) => nineSet((key * 131 + round * 77171) >>> 0);

  /* ---------- trick shots ---------- */
  const peg = (x, z, r = 0.005, kind = 'tee') => ({ x1: x, z1: z, x2: x, z2: z, r, e: 0.4, kind });
  const board = (x1, z1, x2, z2, e = 0.6) => ({ x1, z1, x2, z2, r: 0.05, e, kind: 'board' });
  const red = (x, z) => ({ x, z, c: 0xd4212c, want: true });
  const strip = (x, z, l, w, a = 0) => ({ x, z, l, w, a }), ramp = (x, z, l, h, w = 0.34, a = 0) => ({ x, z, l, h, w, a });
  // Water runs across the line: z0 to z1, much wider than the green. A log is a board low enough to jump.
  const stream = (z0, z1) => strip(0, z0, z1 - z0, 60), log = (x1, z1, x2, z2) => ({ x1, z1, x2, z2, r: 0.035, e: 0.4, h: 0.055, kind: 'board' });
  const dish = (x, z, a = 0.05, s = 0.5) => ({ x, z, s, a: -a }), stop = (x, z) => ({ x, z, s: 0.55, a: 0.12 }); // a shallow dish round the hole gathers a ball that is a little off for pace or line, and a stop is a mound behind it that sends a fast one back
  const bank = (x, z, r, t0, t1, h = 0.22, w = 0.42) => ({ x, z, r, w, h, t0, t1 });
  const lane = (D, o) => ({ stimp: 10, hole: { x: 0, z: D / 2 }, tee: { x: 0, z: -D / 2 }, noHole: true, ...o });
  // Saved stars go by position in this list, so new shots go on the end. kind is the category each is shown in.
  const TRICK_KINDS = [['gates', 'Gates', 'Thread the ball through the gaps.'], ['slopes', 'Big slopes', 'Miles of break. Trust it.'], ['bounce', 'Rebounds', 'Use the boards.'], ['snooker', 'Snooker', 'Knock the red in. Your ball stays out.'], ['spares', 'Bowling spares', 'One ball. Clear every pin.'], ['ramps', 'Ramps', 'Take off, clear the trouble, then hole it.']];
  const TRICKS = [ // with balls, the red has to drop and the white has to stay up
    { name: 'The tee gate', tip: 'A gate not much wider than the ball. Start it on line.', x: 0, z: -1.5, gates: [[0.45, 0.075]], g: { tilt: [0.012, 0], hole: { x: 0, z: 1.5 }, look: 1 } },
    { name: 'The big swinger', tip: 'The whole green leans one way. Aim miles wide and let it come back.', x: 0, z: -2.6, g: { tilt: [-0.045, 0.004], stimp: 11, hole: { x: 0, z: 2.6 }, look: 2 } },
    { name: 'Over the hump', tip: 'Enough to climb it, not a foot more.', x: 0, z: -2.4, g: { bumps: [{ x: 0.2, z: -0.5, s: 1.1, a: 0.2 }], stimp: 9, hole: { x: 0, z: 2.5 }, look: 0 } },
    { name: 'Down the glass', tip: 'Downhill on a lightning fast green. Barely breathe on it.', x: 0.4, z: 2.6, g: { tilt: [0.012, 0.04], stimp: 13, hole: { x: 0, z: -2.2 }, look: 2 } },
    { name: 'Snake in the grass', tip: 'Breaks one way, then the other, with a gate on each bend.', x: 0, z: -4, gates: [[0.3, 0.12], [0.7, 0.12]], g: { bumps: [{ x: -1.6, z: -1.8, s: 1.4, a: 0.1 }, { x: 1.7, z: 1.4, s: 1.4, a: 0.12 }], stimp: 10.5, hole: { x: 0, z: 4 }, look: 1 } },
    { name: 'Round the mug', tip: 'Someone left their tea on your line. Use the slope to go round it.', x: 0, z: -2, g: { tilt: [0.035, 0], stimp: 10.5, hole: { x: 0, z: 2 }, walls: [peg(0, 0.1, 0.05, 'mug')], look: 0 } },
    { name: 'Off the sleeper', tip: 'The straight route is shut. Bank it off the far board.', x: -0.9, z: -1.6, g: { hole: { x: -0.9, z: 1.5 }, walls: [board(-1.6, 0, -0.35, 0), board(0.9, -1.2, 0.9, 1.4)], stimp: 10, look: 1 } },
    { name: 'The horseshoe', tip: 'Putt up the bank and let it curl all the way back round.', x: -0.9, z: -1, aim0: 0.45, limit: 0.75, g: { tiers: [{ x: 0, z: 1.9, nx: 0, nz: 1, h: 0.75, w: 1.5 }], stimp: 11, hole: { x: 0.9, z: -1 }, look: 2 } },
    { name: 'The boomerang', tip: 'The hole is behind you. Send it up the bank and wait.', x: 0, z: -0.6, aim0: 0, limit: 1, g: { tiers: [{ x: 0, z: 1.9, nx: 0, nz: 1, h: 0.8, w: 1.4 }], bumps: [{ x: 1.8, z: 1, s: 1.2, a: 0.05 }], stimp: 11.5, hole: { x: 0, z: -2 }, look: 0 } },
    { name: 'The bomb', tip: 'Seventy feet, up a tier, into a saucer. Holing it is showing off.', x: -1.5, z: -10.6, g: { base: 13.5, shape: [[2, 0.05, 3.1]], tilt: [0.01, 0.004], tiers: [{ x: 0, z: 1, nx: 0.2, nz: 0.98, h: 0.28, w: 1.8 }], bumps: [{ x: 1, z: 10.6, s: 1.7, a: -0.1 }, { x: 3, z: -5, s: 3, a: 0.1 }], stimp: 10, hole: { x: 1, z: 10.6 }, look: 1 } },
    { name: 'The straight pot', tip: 'Knock the red in, and keep your own ball out of the hole.', x: 0.2, z: -0.75, balls: [red(0.05, 0)], g: { hole: { x: -0.08, z: 0.5 }, bumps: [{ x: -0.08, z: 0.5, s: 0.32, a: -0.035 }], look: 0 } },
    { name: 'The thin cut', tip: 'Clip the side of the red to send it off at an angle.', x: -0.45, z: -0.6, balls: [red(0, 0)], g: { hole: { x: -0.05, z: 0.45 }, bumps: [{ x: -0.05, z: 0.45, s: 0.32, a: -0.035 }], look: 2 } },
    { name: 'The plant', tip: 'Hit the yellow and it sends the red. They are already lined up for you.', x: -0.75, z: -1.2, balls: [red(0, 0), { x: -0.0118, z: -0.0417, c: 0xffd23e }], g: { hole: { x: 0.3, z: 1.06 }, look: 1 } },
    { name: 'The double', tip: 'Send the red into the board and back across to the hole.', x: -0.25, z: -0.5, balls: [red(0.3, -0.1)], g: { hole: { x: 0.12, z: 0.45 }, bumps: [{ x: 0.12, z: 0.45, s: 0.32, a: -0.035 }], walls: [board(0.65, -0.5, 0.65, 0.9)], look: 0 } },
    { kind: 'gates', name: 'Three in a row', tip: 'Three gates on one curling line. The first one sets up the rest.', x: 0, z: -2.2, gates: [[0.25, 0.1], [0.5, 0.11], [0.75, 0.12]], g: { tilt: [0.022, 0], stimp: 10, hole: { x: 0, z: 2.2 }, look: 0 } },
    { kind: 'gates', name: 'The needle', tip: 'One tiny gate, right at the end. Pace matters as much as line.', x: 0, z: -2, gates: [[0.8, 0.075]], g: { tilt: [-0.014, 0.006], stimp: 10, hole: { x: 0, z: 1.8 }, look: 2 } },
    { kind: 'gates', name: 'The letterbox', tip: 'A slot in the wall, and the slope carries you across it.', x: -0.5, z: -1.8, g: { tilt: [0.018, 0], stimp: 10, hole: { x: 0, z: 1.7 }, walls: [board(-1.5, 0.6, -0.1, 0.6), board(0.15, 0.6, 1.5, 0.6)], look: 1 } },
    { kind: 'gates', name: 'The slalom', tip: 'Left, right, left. Let the humps do the steering.', x: 0, z: -4.4, gates: [[0.25, 0.13], [0.5, 0.13], [0.75, 0.13]], g: { bumps: [{ x: -1.3, z: -2.6, s: 1, a: 0.075 }, { x: 1.3, z: 0, s: 1, a: 0.09 }, { x: -1.3, z: 2.4, s: 1, a: 0.075 }], stimp: 11, hole: { x: 0, z: 4.2 }, look: 2 } },
    { kind: 'slopes', name: 'King of the hill', tip: 'The hole sits on top of a hill. Too soft and it comes all the way back.', x: -0.3, z: -2.6, g: { bumps: [{ x: 0, z: 1, s: 0.95, a: 0.2 }], stimp: 9, hole: { x: 0, z: 1 }, look: 1 } },
    { kind: 'slopes', name: 'The plughole', tip: 'A great big bowl. Send it round the side and let it spiral in.', x: -1.7, z: -2.1, aim0: 0.1, limit: 0.9, g: { bumps: [{ x: 0, z: 0.6, s: 1.3, a: -0.3 }], stimp: 11, hole: { x: 0.95, z: 1.5 }, look: 0 } },
    { kind: 'slopes', name: 'Off the cliff', tip: 'It hangs on the edge, then drops away. The hole is just below.', x: 0.7, z: -2.6, g: { tilt: [0.01, 0], tiers: [{ x: 0, z: 0.3, nx: 0.25, nz: 0.97, h: -0.32, w: 0.6 }], stimp: 9, hole: { x: 0, z: 1.7 }, look: 2 } },
    { kind: 'bounce', name: 'Round the corner', tip: 'The hole is round the bend. The angled board points the way.', x: -1.1, z: -1.8, aim0: 0, limit: 0.6, g: { hole: { x: 1.2, z: 0.9 }, walls: [board(-1.5, 0.5, -0.7, 1.3), board(-0.7, -1.4, -0.7, 0.35), board(-0.7, 0.35, 1.5, 0.35)], stimp: 10, look: 0 } },
    { kind: 'bounce', name: 'The back board', tip: 'Go past on the right and bring it back off the angled board.', x: 0, z: -1.7, g: { hole: { x: 0, z: 1 }, walls: [board(-0.4, 0.5, 0.4, 0.5), board(0.3, 1.78, 1.14, 1.22)], stimp: 9.5, look: 2 } },
    { kind: 'bounce', name: 'The zigzag', tip: 'Two walls, two bounces.', x: -0.2, z: -1.6, g: { hole: { x: 0, z: 1.9 }, walls: [board(0.45, -1.6, 0.45, 2.3, 0.85), board(-0.45, -1.6, -0.45, 2.3, 0.85), board(-0.45, -0.7, 0.08, -0.7), board(0.1, 0.5, 0.45, 0.5)], stimp: 11, look: 1 } },
    { kind: 'bounce', name: 'Down the alley', tip: 'Side to side between the boards, with a slope pulling at it.', x: -0.25, z: -1.8, g: { tilt: [0.012, 0], hole: { x: 0.2, z: 1.8 }, walls: [board(0.45, -1.6, 0.45, 2.1), board(-0.45, -1.6, -0.45, 2.1), board(-0.1, 0.1, 0.1, 0.1)], stimp: 10, look: 0 } },
    { kind: 'snooker', name: 'The long pot', tip: 'Dead straight, but a long way off. Hit it full in the middle.', x: 0.42, z: -2.1, balls: [red(0.06, -0.3)], g: { hole: { x: -0.08, z: 0.4 }, bumps: [{ x: -0.08, z: 0.4, s: 0.34, a: -0.04 }], look: 1 } },
    { kind: 'snooker', name: 'Two for one', tip: 'Two reds, one shot. Both have to drop.', x: 0, z: -1, balls: [red(0.0225, 0.2), red(-0.0225, 0.2)], g: { hole: { x: 0, z: 0.42 }, bumps: [{ x: 0, z: 0.42, s: 0.3, a: -0.05 }], look: 2 } },
    { kind: 'snooker', name: 'Snookered', tip: 'The yellows are in the way. Come off the board to reach the red.', x: -0.35, z: -0.9, balls: [red(0.02, 0.15), { x: -0.17, z: -0.34, c: 0xffd23e }, { x: -0.11, z: -0.37, c: 0xffd23e }], aim0: 0.8, limit: 0.7, g: { hole: { x: -0.32, z: 0.45 }, bumps: [{ x: -0.32, z: 0.45, s: 0.36, a: -0.05 }], walls: [board(0.5, -0.9, 0.5, 0.8)], look: 0 } },
    { kind: 'spares', name: 'The corner pin', tip: 'One pin left, out on the right, on a lane that leans.', spare: [10], g: lane(2.8, { tilt: [0.02, 0], look: 1 }) },
    { kind: 'spares', name: 'The bucket', tip: 'Four pins in a diamond. Hit the front one a touch off centre.', spare: [2, 4, 5, 8], g: lane(2.6, { tilt: [-0.012, 0], look: 0 }) },
    { kind: 'spares', name: 'The picket fence', tip: 'Four in a line. Start the front one and let them topple.', spare: [1, 2, 4, 7], g: lane(2.6, { tilt: [0.008, 0.01], look: 2 }) },
    { kind: 'spares', name: 'The baby split', tip: 'Two pins with a gap between. Squeeze through and clip both.', spare: [3, 10], g: lane(2.6, { bumps: [{ x: 0.4, z: -0.2, s: 0.7, a: 0.04 }], look: 1 }) },
    { kind: 'spares', name: 'The bedposts', tip: 'The famous one. Clip a post, then let the boards bring you back for the other.', spare: [7, 10], g: lane(2.2, { stimp: 11, look: 0, walls: [board(-0.27, 0.8, -0.27, 1.75, 0.9), board(0.27, 0.8, 0.27, 1.75, 0.9), board(-0.27, 1.75, 0.27, 1.75, 0.9)] }) },
    { kind: 'ramps', name: 'The ski jump', tip: 'Up the ramp and over the water. Then it has to stop.', x: 0, z: -2.4, g: { tilt: [0, 0.012], bumps: [dish(0, 2.7)], stimp: 8.5, hole: { x: 0, z: 2.7 }, ramps: [ramp(0, -1.2, 0.5, 0.09)], water: [stream(-0.66, -0.42)], look: 0 } },
    { kind: 'ramps', name: 'Over the log', tip: 'Too slow and you clatter into it.', x: -0.4, z: -2.2, g: { tilt: [0.005, 0.012], bumps: [dish(0, 2.3, 0.06)], stimp: 8.5, hole: { x: 0, z: 2.3 }, ramps: [ramp(-0.3, -1.1, 0.5, 0.1, 0.34, 0.06)], walls: [log(-1.6, -0.42, 1.6, -0.42)], look: 2 } },
    { kind: 'ramps', name: 'The long jump', tip: 'Twice the water, so twice the nerve. The bank beyond will slow it down.', x: 0, z: -3, g: { tiers: [{ x: 0, z: 1.8, nx: 0, nz: 1, h: 0.36, w: 0.7 }], bumps: [dish(0.1, 3.3, 0.07)], stimp: 8.5, hole: { x: 0.1, z: 3.3 }, ramps: [ramp(0, -1.7, 0.6, 0.14)], water: [stream(-1.05, -0.45)], look: 1 } },
    { kind: 'ramps', name: 'Jump and turn', tip: 'The hole is not where the ramp points. The slope will bring it round.', x: -0.9, z: -2.4, aim0: 0, limit: 0.5, g: { tilt: [-0.022, 0.014], bumps: [dish(-0.2, 2.7, 0.08), stop(0.05, 3.6)], stimp: 9, hole: { x: -0.2, z: 2.7 }, ramps: [ramp(-0.9, -1.3, 0.5, 0.09, 0.4)], water: [stream(-0.76, -0.5)], look: 0 } },
    { kind: 'ramps', name: 'The slam dunk', tip: 'No rolling in. It has to drop straight out of the air.', x: 0, z: -1.4, g: { stimp: 9, hole: { x: 0, z: 1 }, ramps: [ramp(0, 0.1, 0.55, 0.11, 0.3)], water: [stream(0.68, 0.9), stream(1.12, 1.7)], look: 2 } },
    { kind: 'ramps', name: 'Walk the plank', tip: 'No ramp, just one narrow bridge, and the slope is pulling you off it.', x: 0.3, z: -2.2, g: { tilt: [0.011, 0.006], bumps: [dish(0, 1.7, 0.07)], stimp: 9, hole: { x: 0, z: 1.7 }, water: [stream(-1.2, -0.4)], planks: [strip(0.28, -1.25, 0.9, 0.2)], look: 1 } },
    { kind: 'ramps', name: 'Up and round', tip: 'Run it up the banked curve and let it bring you all the way back.', x: -1, z: -1.7, aim0: 0, limit: 0.6, g: { bumps: [dish(1.1, -0.6, 0.11, 0.7), stop(1.1, -1.55)], stimp: 10, hole: { x: 1.1, z: -0.6 }, ramps: [bank(0, 0.5, 0.85, -1.5708, 1.5708, 0.38)], walls: [board(0, -2, 0, 1.05)], look: 0 } },
    { kind: 'ramps', name: 'Round the pond', tip: 'No short cuts. The bank carries you round the outside of the water.', x: -1.1, z: -2.2, aim0: 0, limit: 0.6, g: { bumps: [dish(1.8, 0.97, 0.08), stop(2.7, 0.97)], stimp: 10, hole: { x: 1.8, z: 0.97 }, ramps: [bank(0, 0, 0.95, -1.5708, 0)], water: [strip(0.35, -1.5, 1.9, 1.7)], look: 2 } },
    { kind: 'ramps', name: 'The S bend', tip: 'One bank flicks you to the other. Find the pace that rides them both.', x: -1.35, z: -2, aim0: 0, limit: 0.6, g: { bumps: [dish(1.36, 2.4, 0.08), stop(1.36, 3.3)], stimp: 10.5, hole: { x: 1.36, z: 2.4 }, ramps: [bank(-0.5, -0.4, 0.75, -1.5708, 0), bank(0.7, 1.4, 0.75, 1.5708, 3.1416)], walls: [board(-0.5, -1.9, -0.5, -0.5)], look: 1 } }
  ];
  ['gates', 'slopes', 'slopes', 'slopes', 'gates', 'gates', 'bounce', 'slopes', 'slopes', 'slopes', 'snooker', 'snooker', 'snooker', 'snooker'].forEach((k, i) => { TRICKS[i].kind = k; });
  const TRICK_LINES = { 5: [0.15, 2.8], 6: [0.978, 3.6], 7: [0.48, 2.68], 8: [0.228, 2.68], 10: [-0.193, 1.6], 11: [0.694, 1.7], 12: [0.577, 3.1], 13: [0.938, 1.8],
    16: [0.246, 2.504], 18: [0.0814, 3.547], 19: [0.7816, 2.469], 20: [-0.3049, 2.119], 21: [0.3262, 3.861], 22: [0.245, 3.226], 23: [0.5208, 2.707], 24: [0.7828, 3.703], 25: [-0.1974, 2.067], 26: [0.0458, 2.901], 27: [0.9422, 1.802], 28: [0.0035, 2.942], 29: [0.014, 4.759], 30: [0.0105, 4.664], 31: [-0.0162, 5.569], 32: [-0.1151, 5.016], 33: [-0.0015, 3.45], 34: [0.1003, 3.249], 35: [0.013, 4.587], 36: [-0.0518, 3.47], 37: [0, 3.24], 38: [0.0166, 2.518], 39: [0.053, 2.979], 40: [-0.0507, 3.116], 41: [0.0427, 3.144] }; // lines the solver cannot find by itself: [angle, speed]
  function buildTrick(i) {
    const t = TRICKS[i], g = blankGreen(JSON.parse(JSON.stringify(t.g))); g.seed = 500 + i; if (t.balls) { g.balls = t.balls; g.blind = t.aim0 != null; } // blind: no straight route to the first ball
    if (t.spare) { g.spare = t.spare; t.x = g.tee.x; t.z = g.tee.z; } if (g.water && !g.planks) g.planks = [];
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
    return { green: g, x: t.x, z: t.z, best, aim0: t.balls && t.aim0 == null ? Math.atan2(t.balls[t.balls.length - 1].x - t.x, t.balls[t.balls.length - 1].z - t.z) : t.aim0, limit: t.limit, name: t.name, tip: t.tip };
  }

  return { G, HOLE_R, BALL_R, FT, rng, clamp, height, grad, edge, steep, stimpDecel, newBall, strike, step, run, PIN, rack, newTable, stepAll, settled, potted, bowlScore, bowlLanes, flatRoll, flatStrike, surface, rampAt, cleared, solve, makeGreen, makePutt, blankGreen, COURSES, tourAverage, tourHoles, rival, dailySet, nineSet, tourCourse, tourSet, TRICKS, TRICK_KINDS, TRICK_LINES, buildTrick };
})();
if (typeof module !== 'undefined') module.exports = TR;

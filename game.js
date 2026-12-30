/* True Roll: reading, aiming, the stroke, and the game modes. */
{
  const $ = id => document.getElementById(id), { FT, clamp } = TR, view = $('view');
  const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const PACE = 0.024;       // ball speed in m/s for each pixel of backswing
  const FULL = 300;         // pixels of backswing marked as 100%: about 100 ft on a standard green, and it always fits on the screen
  const CUES = ['#35b6ff', '#ffe23a', '#ff8a1f', '#ff2a2a']; // the putter's colour from 25, 50, 75 and 100% back
  const STANDARD = 10;      // the green speed that the marks are quoted for
  const FEELS = 5;          // slope checks for each putt in a scored round
  const AIM = 0.0009;       // radians of aim for each pixel dragged

  /* ---------- saved on this device ---------- */
  const KEY = 'trueroll1', S = { name: '', grp: '', uid: '', queue: [], sent: 0, level: 'normal', bests: {}, bowls: {}, bowl: null, stroke: 'true', sound: 1, seen: 0, daily: null, streak: 0, lastDone: 0, nine: null, tour: null, car: null, duels: [], press: { best: {}, run: null }, look: {}, owned: {}, fresh: [], ach: null, got: {}, gotNew: [], topStreak: 0, best: null, tricks: {}, st: { holes: 0, one: 0, sg: 0 }, putts: [], firsts: [], course: 0, prac: { ft: 10, sp: 0, c: 0 } };
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (e) { /* no storage: play without saving */ }
  if (S.best != null) { S.bests.normal = S.best; S.best = null; } // scores from before there were levels
  if (S.prac.c == null) { S.prac.c = 0; S.prac.sp = 0; } // practice saved before there were courses
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* same */ } };
  const dayKey = d => d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  const today = () => dayKey(new Date()), yesterday = () => { const d = new Date(); d.setDate(d.getDate() - 1); return dayKey(d); };

  /* ---------- levels ---------- */
  // Each level lists the help it gives. meter: a backswing scale, a live distance as you draw back, and a flag for a putt of this length, both for a flat, standard green. last: the line of your last putt on this green.
  const LEVELS = {
    easy: { name: 'Easy', meter: true, last: true, note: 'Backswing scale, live distance and shadow line.' },
    normal: { name: 'Normal', meter: false, last: true, note: 'Shadow line of your last putt, no scale.' },
    pro: { name: 'Pro', meter: false, last: false, note: 'No scale and no shadow line.' }
  };
  const DAILY = 'normal'; // everyone plays Today's five and the tournament on the same level
  // A scored round keeps the level it started on, so every score on a card was made with the same help.
  const levelKey = () => counted() && set && LEVELS[set.level] ? set.level : LEVELS[S.level] ? S.level : 'normal', level = () => LEVELS[levelKey()];

  /* ---------- sound ---------- */
  let ac = null;
  function wake() { if (!ac && S.sound) { try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { ac = null; } } if (ac && ac.state === 'suspended') ac.resume().catch(() => {}); }
  function tone(f, d, v, type = 'sine', at = 0, f2 = f) {
    if (!ac || !S.sound) return; const o = ac.createOscillator(), g = ac.createGain(), n = ac.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, n); o.frequency.exponentialRampToValueAtTime(f2, n + d);
    g.gain.setValueAtTime(v, n); g.gain.exponentialRampToValueAtTime(0.0001, n + d); o.connect(g).connect(ac.destination); o.start(n); o.stop(n + d);
  }
  const sClick = v => { const k = clamp(v / 5, 0.15, 1); tone(2100, 0.035, 0.22 * k, 'triangle', 0, 900); tone(420, 0.06, 0.3 * k, 'sine', 0, 180); };
  const sCup = () => { tone(520, 0.09, 0.35, 'triangle', 0, 240); tone(430, 0.08, 0.22, 'triangle', 0.1, 210); tone(380, 0.07, 0.13, 'triangle', 0.18, 200); tone(350, 0.06, 0.07, 'triangle', 0.24, 200); };
  const sPins = v => { const k = clamp(v / 3, 0.12, 1); for (let i = 0; i < 3; i++) tone(1250 + Math.random() * 900, 0.05 + Math.random() * 0.04, 0.2 * k, 'triangle', i * 0.012, 420); };
  const sBall = v => { const k = clamp(v / 3, 0.15, 1); tone(3100, 0.03, 0.3 * k, 'triangle', 0, 1700); tone(1500, 0.045, 0.22 * k, 'sine', 0, 700); };
  const sSplash = () => { tone(900, 0.12, 0.25, 'sine', 0, 180); tone(1500, 0.16, 0.12, 'triangle', 0.03, 300); tone(420, 0.2, 0.18, 'sine', 0.07, 900); };
  const sKnock = v => tone(300, 0.07, clamp(v / 3, 0.05, 0.4), 'triangle', 0, 150);

  /* ---------- state ---------- */
  let mode = 'menu';   // menu, daily, nine, trick, prac, bowl
  let phase = 'menu';  // menu, read, putt, roll, done
  let P = null;        // the putt: green, x, z, base (direction to the hole), D, ft, best
  let B = TR.newBall(0, 0), aim = 0, feels = 0, grid = false, set = null, tn = 0, tries = 0, inRow = 0, slow = 0;
  let table = TR.newTable({}); // other balls and pins on the green
  let aiming = true, hold = 0, g0 = null; // the step within a putt, a held space bar, the current drag
  let stroke = null, lastPull = 0, lastPath = null, fx = null, orbit = null, acc = 0, track = null, trackN = 0, endT = 0, now = 0;
  const ftText = m => { const f = m / FT; return f < 1.95 ? Math.max(1, Math.round(f * 12)) + ' in' : f < 10 ? (Math.round(f * 2) / 2 + ' ft').replace('.5', '½') : Math.round(f) + ' ft'; };

  /* ---------- camera ---------- */
  const C = { p: [0, 3, -8], l: [0, 0, 0] }, G = { p: [0, 3, -8], l: [0, 0, 0] };
  const portrait = () => { const [w, h] = SCENE.size(); return w / h < 0.62; };
  function camOrbit(o) {
    const cy = SCENE.gh(o.x, o.z), px = o.x - Math.sin(o.a) * o.d, pz = o.z - Math.cos(o.a) * o.d;
    G.p = [px, Math.max(cy + o.h, SCENE.gh(px, pz) + 0.28), pz]; G.l = [o.x, cy + (o.up || 0), o.z];
  }
  function camPutt() {
    const off = aim - P.base, a = P.base + off - clamp(off, -0.28, 0.28) * 0.55, near = table.balls.length > 0, B0 = near ? 1.45 : 2.3, H0 = near ? 0.95 : 1.25 + P.D * 0.022;
    const px = P.x - Math.sin(a) * B0, pz = P.z - Math.cos(a) * B0, y = SCENE.gh(P.x, P.z) + H0, half = SCENE.cam.fov * Math.PI / 360;
    const pitch = Math.atan2(H0, B0) - Math.atan((portrait() ? 0.2 : 0.12) * Math.tan(half)); G.p = [px, y, pz]; G.l = [px + Math.sin(a) * 5, y - Math.tan(pitch) * 5, pz + Math.cos(a) * 5];
  }
  function camRoll() {
    if (table.balls.length) { camOrbit({ x: (P.x + P.green.hole.x) / 2, z: (P.z + P.green.hole.z) / 2, a: P.base * 0.5 + P.toHole * 0.5, d: 1.5 + P.D * 0.7, h: 1.35, up: -0.25 }); return; } // stand back and watch every ball
    if (table.pins.length) { // follow the ball, then stop short and watch the pins
      const h = P.green.hole, a = P.toHole, go = clamp((B.x - P.x) * Math.sin(a) + (B.z - P.z) * Math.cos(a), 0, P.D - 0.75); camOrbit({ x: P.x + Math.sin(a) * (go + 0.75), z: P.z + Math.cos(a) * (go + 0.75), a, d: 1.75, h: 0.85, up: portrait() ? -0.12 : 0 }); return;
    }
    const g = P.green.hole, dx = g.x - B.x, dz = g.z - B.z, d = Math.hypot(dx, dz), near = d < 1.6;
    if (B.st !== 'cup' && B.st !== 'in' && d > 0.7) track.a += Math.atan2(Math.sin(Math.atan2(dx, dz) - track.a), Math.cos(Math.atan2(dx, dz) - track.a)) * 0.02;
    const b = near ? 1.5 : 2.3, h = near ? 0.95 : 1.15, k = near ? 0.6 : 0.35, y = SCENE.gh(B.x, B.z), mx = B.x + dx * k, mz = B.z + dz * k, m = Math.min(1, 3.5 / (Math.hypot(mx - B.x, mz - B.z) || 1));
    const turn = Math.cos(Math.atan2(dx, dz) - track.a), away = turn < 0.6 && !near; // hole beside or behind us: watch the ball
    const lx = away ? B.x + Math.sin(track.a) * 0.6 : B.x + (mx - B.x) * m, lz = away ? B.z + Math.cos(track.a) * 0.6 : B.z + (mz - B.z) * m, px = B.x - Math.sin(track.a) * b, pz = B.z - Math.cos(track.a) * b;
    G.p = [px, Math.max(y + h, SCENE.gh(px, pz) + 0.35), pz]; G.l = [lx, SCENE.gh(lx, lz), lz];
  }
  function moveCam(dt, snap) {
    const k = snap ? 1 : 1 - Math.exp(-dt * (phase === 'roll' ? 3.2 : phase === 'putt' ? 7 : 4.5));
    for (let i = 0; i < 3; i++) { C.p[i] += (G.p[i] - C.p[i]) * k; C.l[i] += (G.l[i] - C.l[i]) * k; }
    SCENE.cam.position.set(...C.p); SCENE.cam.lookAt(...C.l); SCENE.cam.updateMatrixWorld();
  }

  /* ---------- a putt ---------- */
  function setPutt(green, x, z, o = {}) {
    if (mode === 'duel') { x = near4(x); z = near4(z); } ghostB = null; SCENE.ghost(null);
    if (!P || P.green !== green) { SCENE.load(green); lastPath = null; }
    const h = green.hole, D = Math.hypot(h.x - x, h.z - z), toHole = Math.atan2(h.x - x, h.z - z);
    P = { green, x, z, D, ft: D / FT, base: o.aim0 ?? toHole, toHole, limit: o.limit || 1.1, best: o.best || null, name: o.name, tip: o.tip };
    B = TR.newBall(x, z); aim = P.base; feels = 0; table = TR.newTable(green, o.pins); SCENE.setTable(table); SCENE.placeBall(B, 0); SCENE.lineBall(aim); SCENE.pin(true);
    SCENE.aimR.visible = SCENE.traceR.visible = SCENE.idealR.visible = false; SCENE.setPutter(B, aim, 0, false);
    SCENE.lastR.visible = false; if (lastPath && level().last) SCENE.lastR.set(lastPath, 0.011);
    enterRead('ball');
  }
  const best = () => P.best || (P.best = TR.solve(P.green, P.x, P.z));
  const scored = () => ['daily', 'nine', 'tour', 'career', 'duel'].includes(mode), counted = () => scored() || mode === 'bowl' || mode === 'press'; // counted: a score is kept, so looks are limited

  function show(o) { for (const id of ['readBar', 'puttBar', 'result', 'gauge', 'aimText', 'feel', 'cancel']) $(id).toggleAttribute('hidden', !o.includes(id)); } // the gauge is an SVG, which has no hidden property
  function say(t) { $('note').textContent = t || ''; }
  function sign() {
    const h = P.green.hole, D = Math.hypot(h.x - B.x, h.z - B.z);
    $('signA').textContent = ftText(phase === 'read' || phase === 'putt' ? P.D : D);
    $('signB').textContent = scored() ? `${set.course ? TR.COURSES[set.course].name + ' ' : 'Hole '}${set.i + 1} of ${set.list.length}, speed ${P.green.stimp}` : mode === 'trick' ? P.name : mode === 'press' ? `${set.n ? set.n + ' in a row' : 'First putt'}, speed ${P.green.stimp}` : mode === 'bowl' ? `Frame ${set.f + 1} of 5, ${P.name.toLowerCase()}` : `Green speed ${P.green.stimp}`;
    if (mode === 'bowl') { $('tiles').innerHTML = frames(set.f); return; }
    $('tiles').innerHTML = scored() ? set.list.map((_, i) => { const s = set.scores[i]; return `<i class="${s ? 'done ' + (s === 1 ? 'one' : '') : i === set.i ? 'now' : ''}">${s || (i === set.i && set.n ? set.n : '')}</i>`; }).join('') : '';
  }

  function enterRead(v) {
    phase = 'read'; show(['readBar']); sign(); SCENE.aimR.visible = false; SCENE.setPutter(B, aim, 0, false); SCENE.pin(true); SCENE.feet(null); fx = null;
    drawGrid(true); $('views').querySelector('[data-v=hole]').textContent = P.green.noHole ? 'Behind pins' : 'Behind hole'; viewFrom(v);
    say(mode === 'trick' || P.tip ? P.tip : counted() ? `Tap the green to feel the slope: ${FEELS - feels} left` : 'Tap the green to feel the slope. Drag to walk round.');
  }
  // The grid stays as the player left it from putt to putt. It shows while reading and aiming, and goes away for the stroke.
  function drawGrid(now) { const on = grid && now, a = P.toHole; SCENE.setGrid(on, [Math.sin(a), Math.cos(a)]); for (const b of ['gridBtn', 'gridBtn2']) $(b).setAttribute('aria-pressed', on); }
  function viewFrom(v) {
    const h = P.green.hole, a = P.toHole, m = k => [P.x + (h.x - P.x) * k, P.z + (h.z - P.z) * k], tall = portrait(), D = P.D; let c;
    if (v === 'side') { // stand on the low side, square to the line
      c = m(0.5); const g = TR.grad(P.green, c[0], c[1], [0, 0]), L = [Math.cos(a), -Math.sin(a)], low = -(g[0] * L[0] + g[1] * L[1]) > 0 ? 1 : -1;
      orbit = { x: c[0], z: c[1], a: a - low * (D > 6 ? 0.85 : Math.PI / 2), d: clamp(D * (tall ? 2.6 : 1.1), 3.2, 24), h: 0.6 + D * 0.16 };
    } else if (v === 'hole') { c = m(0.75); orbit = { x: c[0], z: c[1], a: a + Math.PI, d: D * 0.25 + 2.6, h: 0.75 + D * 0.05 }; }
    else { c = m(0.3); orbit = { x: c[0], z: c[1], a, d: D * 0.3 + 2.4, h: 0.8 + D * 0.05 }; if (P.base !== P.toHole) { orbit.a = P.base; orbit.d = 4.6; orbit.h = 2; } }
    for (const b of $('views').children) if (b.dataset.v !== 'grid') b.setAttribute('aria-pressed', b.dataset.v === v);
  }
  function feelAt(sx, sy) {
    const p = SCENE.pick(sx, sy); if (!p || TR.edge(P.green, p.x, p.z) > 0.8) return;
    if (counted() && feels >= FEELS) { say('No checks left. The grid still shows the slopes.'); return; }
    feels++; const g = TR.grad(P.green, p.x, p.z, [0, 0]), m = Math.hypot(g[0], g[1]), pc = Math.round(m * 200) / 2;
    fx = { x: p.x, z: p.z, g, m, pc }; SCENE.feet(fx); $('feel').hidden = false;
    $('feel').textContent = pc < 0.5 ? 'Feels flat' : `About ${String(pc).replace('.5', '½').replace(/^0½/, '½')}% slope`;
    if (counted()) say(`Tap the green to feel the slope: ${FEELS - feels} left`);
  }

  // Aiming and stroking are separate steps, so each has the whole screen and one can never be taken for the other.
  function enterPutt(to = 'aim') {
    phase = 'putt'; aiming = to === 'aim'; hold = 0; stroke = null; SCENE.dim(false); g0 = null; drawGrid(aiming); SCENE.feet(null); fx = null;
    show(!aiming ? ['puttBar', 'gauge', 'aimText'] : ['puttBar', 'aimText']); $('toStroke').hidden = $('aimMore').hidden = !aiming; $('toAim').hidden = aiming;
    say(aiming ? 'Drag anywhere to aim, then set your line.' : S.stroke === 'true' ? 'Line set. Draw back anywhere, then stroke up through the ball.' : 'Line set. Pull back anywhere and let go.'); aimAt(aim); gauge();
  }
  function aimAt(a) {
    aim = clamp(a, P.base - P.limit, P.base + P.limit); SCENE.lineBall(aim); SCENE.setPutter(B, aim, 0, !aiming); cue(0);
    const pts = []; for (let i = 0; i <= 24; i++) { const d = 0.05 + i * 0.055; pts.push([P.x + Math.sin(aim) * d, P.z + Math.cos(aim) * d]); }
    SCENE.aimR.set(pts, 0.006, (i, n) => 1 - i / n);
    const off = aim - P.toHole; let t = '';
    if (Math.abs(off) < 0.7) { const c = Math.tan(off) * P.D / (TR.HOLE_R * 2), n = Math.abs(c), s = c > 0 ? 'left' : 'right';
      t = n < 0.12 ? 'Dead centre' : n < 0.38 ? `Just inside ${s}` : n < 0.62 ? `${s === 'left' ? 'Left' : 'Right'} edge` : n < 8 ? `${String(Math.round(n * 2) / 2).replace('.5', '½')} cup${n >= 0.75 && n < 1.25 ? '' : 's'} outside ${s}`.replace(/^0½ cups/, '½ cup') : `${ftText(n * TR.HOLE_R * 2)} ${s} of the hole`; }
    if (P.green.spare) { const n = Math.abs(Math.tan(off) * P.D); t = Math.abs(off) > 0.7 ? '' : n < 0.01 ? 'Down the middle' : `${ftText(n)} ${off > 0 ? 'left' : 'right'} of centre`; }
    else if (table.pins.length) { const c = Math.tan(off) * P.D, n = Math.abs(c), s = c > 0 ? 'left' : 'right'; t = Math.abs(off) > 0.7 ? '' : n < 0.01 ? 'Straight at the front pin' : `${ftText(n)} ${s} of the front pin`; }
    if (P.green.blind) t = '';
    else if (table.balls.length) { // how much of the first ball you are hitting, in snooker terms
      const o = table.balls[table.balls.length - 1], c = Math.sin(aim - Math.atan2(o.x - P.x, o.z - P.z)) * Math.hypot(o.x - P.x, o.z - P.z) / (2 * TR.BALL_R), n = 1 - Math.abs(c);
      t = n <= 0 ? 'Misses the ball' : n > 0.93 ? 'Full ball' : `${n > 0.62 ? 'Three quarter' : n > 0.37 ? 'Half' : n > 0.12 ? 'Quarter' : 'Thinnest'} ball, ${c > 0 ? 'left' : 'right'} side`;
    }
    $('aimText').textContent = t;
  }

  /* ---------- the stroke ---------- */
  const ballY = () => SCENE.project(P.x, P.z).y;
  const scale = () => Math.max(1, 300 / Math.max(120, SCENE.size()[1] - ballY() - 12));
  const pct = pull => Math.round(pull / FULL * 100), rolls = pull => TR.flatRoll(STANDARD, pull * PACE) / FT;
  // The cue on every level: the putter flashes and changes colour as it reaches each quarter of a full backswing.
  const cue = pull => SCENE.cue(CUES[Math.min(4, Math.floor(pull / FULL * 4)) - 1]);
  // The backswing scale, for the meter level only: marks, a live percentage and distance, and a flag for a flat putt of this length. Other levels just mark the last backswing.
  // All distances are for a flat, standard green, so working out the speed and slope of the real one is always up to the player.
  function gauge() {
    const k = 1 / scale(), cur = stroke ? Math.min(stroke.pull, 341) : 0, meter = level().meter, y1 = FULL * k; let s = '';
    const text = (x, y, t, size, fill = '#fff') => `<text x="${x}" y="${y}" text-anchor="end" class="mt" style="font-size:${size}px;fill:${fill}">${t}</text>`;
    if (!meter) {
      if (lastPull) { const y = Math.min(lastPull, 341) * k; s = `<path d="M40 0V${y}" stroke="#fff" stroke-width="2" opacity=".45"/><path d="M32 0H42" stroke="#fff" stroke-width="3" opacity=".85"/><path d="M26 ${y}H42" stroke="#ffd23e" stroke-width="5"/>` + text(20, y + 6, 'Last', 18, '#ffd23e') + (cur > 2 ? `<circle cx="40" cy="${cur * k}" r="7" fill="#fff" stroke="#0009" stroke-width="1.5"/>` : ''); }
      $('gauge').innerHTML = s; return;
    }
    s += `<path d="M40 0V${y1}" stroke="#000" stroke-width="9" opacity=".35" stroke-linecap="round"/><path d="M40 0V${y1}" stroke="#fff" stroke-width="3" opacity=".8"/>`;
    for (let i = 0; i <= 20; i++) { const y = y1 * i / 20, big = i % 5 === 0, hit = cur > 2 && cur >= FULL * i / 20; s += `<path d="M${big ? 26 : 34} ${y}H42" stroke="${hit ? '#ffd23e' : '#fff'}" stroke-width="${big ? 4 : 2}" opacity="${big ? 1 : 0.7}"/>`;
      const lift = i === 20 ? 14 : 0; if (big && i) s += text(22, y + 3 - lift, `${i * 5}%`, 20, hit ? '#ffd23e' : '#fff') + text(22, y + 18 - lift, `${Math.round(rolls(FULL * i / 20))} ft`, 15); }
    s += text(44, -10, `Speed ${STANDARD} green`, 14);
    if (!table.balls.length && !table.pins.length) { const y = Math.min(330, TR.flatStrike(STANDARD, P.D) / PACE) * k; s += `<path d="M28 ${y}H46" stroke="#c8202b" stroke-width="4"/><path d="M-22 ${y + 9}v-19l-15 5.5 15 5.5" fill="#c8202b" stroke="#fff" stroke-width="1.5"/>`; }
    if (lastPull) { const y = Math.min(lastPull, 341) * k; s += `<path d="M32 ${y}l12 -7v14z" fill="#ffd23e" stroke="#0009"/>`; if (!(cur > 2 && Math.abs(cur - lastPull) * k < 34)) s += text(-42, y + 6, `Last ${pct(lastPull)}%`, 17, '#ffd23e'); }
    if (cur > 2) { const y = cur * k; s += `<path d="M40 0V${y}" stroke="#c8202b" stroke-width="6"/><circle cx="40" cy="${y}" r="8" fill="#fff" stroke="#c8202b" stroke-width="4"/>` + text(-42, y + 11, `${pct(cur)}%`, 38) + text(-42, y + 30, ftText(rolls(cur) * FT), 20); }
    $('gauge').innerHTML = s;
  }
  // Drawing back brings up a cancel spot, well to one side of the finger and below where it started, so a normal stroke never meets it and the way there never passes the ball.
  // Letting go on it cancels. So does letting go back at the ball, or, for back and through, letting go anywhere before the ball is struck.
  const SPOT = 38, SHOWN = 25; // its reach in pixels, and the backswing that brings it up
  function cancelSpot(s) {
    const [w, h] = SCENE.size(), el = $('cancel'); s.cx = s.x0 < 130 ? Math.min(w - 90, s.x0 + 190) : Math.max(42, s.x0 - 200); s.cy = Math.max(s.y0 + 45, Math.min(s.y0 + 110, h - 74));
    el.style.left = s.cx + 'px'; el.style.top = s.cy + 'px'; el.className = ''; el.removeAttribute('hidden'); s.spot = true; if ($('note').textContent.startsWith('Cancelled')) say('');
  }
  function offer(s, on) { // on: letting go now would cancel
    if (!!s.off === on) return; s.off = on; SCENE.dim(on); $('cancel').className = on ? 'on' : ''; say(on ? 'Let go to cancel' : ''); if (on) { cue(0); if (navigator.vibrate) navigator.vibrate(12); }
  }
  function beginStroke(x, y, t, id) { stroke = { id, x0: x, y0: y, pull: 0, top: 0, topX: x, fwd: false, y, half: 0, prev: [0, t], k: scale() }; wake(); $('aimText').hidden = true; }
  function moveStroke(x, y, t) {
    const s = stroke, d = Math.max(0, (y - s.y0) * s.k), was = s.prev; s.far = Math.max(s.far || 0, d); if (!s.spot && d > SHOWN) cancelSpot(s);
    if (s.spot && Math.hypot(x - s.cx, y - s.cy) < SPOT) { s.over = true; s.pull = d; s.prev = [d, t]; SCENE.setPutter(B, aim, d * 0.0028, true); offer(s, true); gauge(); return; }
    if (s.over) { s.over = s.fwd = false; s.top = d; s.topX = x; s.half = 0; s.prev = [d, t]; offer(s, false); return; } // slid off again: carry on from here
    if (!s.fwd) { if (d >= s.top) { s.top = d; s.topX = x; } else if (s.top - d > 7) { s.fwd = true; s.low = d; s.half = 0; } }
    else { if (d < s.low) s.low = d; else if (d - s.low > 9) { s.fwd = false; s.top = d; s.topX = x; } } // went back again: a new backswing
    s.pull = d; SCENE.setPutter(B, aim, d * 0.0028, true); cue(S.stroke === 'true' ? s.top : d); // back and through is struck at the top of the backswing, so the colour stays with it
    if (S.stroke !== 'true') offer(s, s.far > SHOWN && d <= 9);
    if (S.stroke === 'true' && s.fwd) {
      const cross = lv => was[0] > lv && d <= lv ? was[1] + (t - was[1]) * (was[0] - lv) / (was[0] - d) : 0;
      if (!s.half) s.half = cross(s.top / 2);
      const hit = cross(5);
      if (hit && s.top > 9) {
        // A smooth stroke swings like a pendulum. Rushing or slowing into the ball changes the strike.
        const ratio = 95 / Math.max(12, hit - (s.half || hit - 95)), tempo = ratio > 1.7 ? clamp((ratio / 1.7) ** 0.2, 1, 1.15) : ratio < 0.6 ? clamp((ratio / 0.6) ** 0.25, 0.8, 1) : 1;
        const path = Math.atan2(x - s.topX, s.top / s.k), face = -Math.sign(path) * clamp((Math.abs(path) - 0.07) * 0.11, 0, 0.028);
        putt(s.top, tempo, face); return;
      }
    }
    s.prev = [d, t]; gauge();
  }
  function endStroke(stop) { // stop: the phone took the touch away, so never hit the ball
    if (!stroke) return; const s = stroke;
    if (S.stroke !== 'true' && s.pull > 9 && !s.over && !stop) { putt(s.pull, 1, 0); return; }
    if (s.far > SHOWN) say(s.over || s.off || stop ? 'Cancelled. Your line is still set.' : 'Cancelled. To putt, stroke up through the ball without letting go.');
    stroke = null; SCENE.dim(false); $('cancel').setAttribute('hidden', ''); SCENE.setPutter(B, aim, 0, true); cue(0); $('aimText').hidden = false; gauge();
  }
  function putt(pull, tempo, face) {
    let v0 = Math.min(8.2, pull * PACE) * tempo, a = aim + face; if (mode === 'duel') { a = Math.round(a * 1e5) / 1e5; v0 = near4(v0); (set.putts[set.i] = set.putts[set.i] || []).push([P.x, P.z, a, v0]); } lastPull = pull; stroke = null; phase = 'roll'; show([]); say(''); SCENE.aimR.visible = false; SCENE.pin(false);
    track = { a: aim, path: [[P.x, P.z]], min: 9, side: 0, through: 0, pull, tempo, face, lip: 0, cup: 0, dirX: Math.sin(P.toHole), dirZ: Math.cos(P.toHole) }; trackN = 0; acc = 0; endT = 0;
    TR.strike(B, a, v0); sClick(v0); if (navigator.vibrate) navigator.vibrate(8);
    if (scored()) { set.n++; persist(); } if (mode === 'trick') tries++; if (mode === 'duel') startGhost(); if (mode === 'press') { S.press.run = null; save(); } // the run is put back if this one drops
  }
  function roll(dt) {
    acc += Math.min(dt, 0.05); const h = P.green.hole;
    while (acc >= 1 / 240 && !TR.settled(B, table, P.green)) {
      TR.stepAll(B, table, P.green, 1 / 240); acc -= 1 / 240; SCENE.placeBall(B, 1 / 240);
      const dx = B.x - P.x, dz = B.z - P.z, along = dx * track.dirX + dz * track.dirZ, d = Math.hypot(B.x - h.x, B.z - h.z);
      if (d < track.min) { track.min = d; track.side = dx * track.dirZ - dz * track.dirX; } if (along > P.D - 0.03) track.through = 1;
      if (++trackN % 6 === 0 && (B.st === 'roll' || B.st === 'air')) track.path.push([B.x, B.z]);
      if (B.lip) track.lipped = 1; if (B.st === 'cup' && B.y < -0.01 && !track.cup) { track.cup = 1; sCup(); }
      if (B.hit) { if (B.st === 'roll' || B.st === 'air' || B.lip) sKnock(B.hit); B.hit = 0; track.path.push([B.x, B.z]); }
      if (B.wet && !track.wet) { track.wet = 1; sSplash(); SCENE.splash(B); }
      for (const o of table.balls) { if (o.hit) { sKnock(o.hit); o.hit = 0; } if (o.st === 'cup' && o.y < -0.01 && !o.heard) { o.heard = 1; sCup(); } }
      if (table.click) { sBall(table.click); if (track.path.length) track.path.push([B.x, B.z]); table.click = 0; } if (table.clack) { sPins(table.clack); table.clack = 0; }
    }
    SCENE.drawTable(dt); if (++drawn % 2 || TR.settled(B, table, P.green)) SCENE.traceR.set(track.path.slice(-690), 0.008, (i, n) => 0.12 + 0.5 * i / n);
    track.through2 = (track.through2 || 0) + dt; SCENE.setPutter(TR.newBall(P.x, P.z), aim, -Math.min(0.25, track.through2 * 1.2) * Math.min(1, track.pull / 120), track.through2 < 0.5);
    sign(); if (TR.settled(B, table, P.green)) { endT += dt; if (endT > (B.st === 'in' ? 0.15 : 0.5)) finish(); }
  }

  /* ---------- your putting ---------- */
  // Every putt of a scored round, newest last: [feet, holed, past the hole, side (1 left, -1 right), break (1 high, -1 low), feet left]. Tap-ins are not counted.
  const KEEP = 1000, RECENT = 100, BANDS = [[0, 3, 'Under 3 ft'], [3, 6, '3 to 6 ft'], [6, 10, '6 to 10 ft'], [10, 15, '10 to 15 ft'], [15, 25, '15 to 25 ft'], [25, 999, 'Over 25 ft']];
  function record(inHole, left) {
    let side = 0, brk = 0; if (!inHole && Math.abs(track.side) > TR.HOLE_R * 0.6 && track.min > 0.03) { side = Math.sign(track.side); const b = best(); if (b && Math.abs(Math.tan(b.off || 0) * P.D) > 0.06) brk = side === Math.sign(b.off) ? 1 : -1; }
    S.putts.push([Math.round(P.ft * 10) / 10, +inHole, +!!track.through, side, brk, inHole ? 0 : Math.round(left / FT * 10) / 10]); S.putts = S.putts.slice(-KEEP); tally(P.ft, inHole);
  }
  const share = (n, of) => of ? Math.round(n / of * 100) : 0;
  function tipFor(p) { // the one thing most worth working on
    const miss = p.filter(x => !x[1]), far = p.filter(x => x[0] >= 20 && !x[1]), brk = miss.filter(x => x[4]), low = share(brk.filter(x => x[4] < 0).length, brk.length), sided = miss.filter(x => x[3]), L = share(sided.filter(x => x[3] > 0).length, sided.length), short = share(miss.filter(x => !x[2]).length, miss.length), near = p.filter(x => x[0] < 6);
    if (miss.length < 10) return 'Play a few more greens and a tip will show here.';
    if (near.length >= 10 && share(near.filter(x => x[1]).length, near.length) < 75) return 'Short ones are costing you. Try the practice green at 5 ft and hit them firmly enough to hold the line.';
    if (short >= 60) return `You leave ${short}% of your misses short, and those never had a chance. Add a little to every backswing.`;
    if (short <= 25) return `${100 - short}% of your misses run past. Take a touch off, so the hole plays bigger.`;
    if (brk.length >= 8 && low >= 62) return `${low}% of your misses on breaking putts are on the low side. Aim higher than feels right.`;
    if (brk.length >= 8 && low <= 38) return `${100 - low}% of your misses on breaking putts are on the high side. Take a little less break.`;
    if (sided.length >= 10 && (L >= 65 || L <= 35)) return `You miss ${L >= 65 ? 'left' : 'right'} more often than not. Check your aim from behind the ball${S.stroke === 'true' ? ' and swing back and through in a straight line' : ''}.`;
    if (far.length >= 5 && far.reduce((a, x) => a + x[5], 0) / far.length > 4.5) return 'Your long putts finish a fair way off. Judge the pace first and the line second.';
    return 'No strong pattern in your misses, which is a good sign.';
  }
  function statsSheet(all) {
    const p = all === true ? S.putts : S.putts.slice(-RECENT), f = all === true ? S.firsts : S.firsts.slice(-RECENT), miss = p.filter(x => !x[1]), far = p.filter(x => x[0] >= 20), n = miss.length, pc = g => share(miss.filter(g).length, n) + '%', brk = miss.filter(x => x[4]), high = share(brk.filter(x => x[4] > 0).length, brk.length);
    if (!p.length) { sheet('<h2>Your putting</h2><p>Play a round and your stats will build up here: how many you hole from each distance, and which way you miss.</p><p>They count putts from Today\'s five, the tournament, career and Play nine.</p><div class="acts"></div>', [['Close', closeSheet]]); return; }
    const rows = BANDS.map(([a, b, name]) => { const q = p.filter(x => x[0] >= a && x[0] < b); if (!q.length) return `<tr class="none"><td>${name}</td><td></td><td></td></tr>`; const me = share(q.filter(x => x[1]).length, q.length), pro = Math.round(q.reduce((t, x) => t + TR.tourHoles(x[0]), 0) / q.length * 100); return `<tr><td>${name}<small>${q.length} putt${q.length === 1 ? '' : 's'}</small></td><td><div class="mk"><i style="width:${me}%"></i><u style="left:${pro}%"></u></div></td><td>${me}%</td></tr>`; }).join('');
    sheet(`<h2>Your putting</h2>${S.putts.length > RECENT ? `<div class="chips" role="radiogroup"><button id="stR" role="radio" aria-checked="${all !== true}">Last ${RECENT} putts</button><button id="stA" role="radio" aria-checked="${all === true}">All ${S.putts.length >= KEEP ? 'of the last ' + KEEP : S.putts.length}</button></div>` : ''}
      <div class="big st3"><div><b>${f.length ? (f.reduce((a, b) => a + b, 0) / f.length).toFixed(2) : ''}</b>putts a green</div><div><b>${share(f.filter(x => x === 1).length, f.length)}%</b>one putts</div><div><b>${share(f.filter(x => x > 2).length, f.length)}%</b>three putts</div></div>
      <p class="tip"><b>Work on</b>${tipFor(p)}</p><h3>Holed from</h3><table class="mr">${rows}</table><p class="small">The dark line is a tour pro.</p>
      ${n ? `<h3>Where you miss</h3><div class="ms"><svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="13" fill="#0e2a19"/><path d="M60 40V12M53 19l7-8 7 8M60 80v28M53 101l7 8 7-8M40 60H12M19 53l-8 7 8 7M80 60h28M101 53l8 7-8 7" fill="none" stroke="#c8202b" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg><b class="n">${pc(x => x[2])}<small>past</small></b><b class="s">${pc(x => !x[2])}<small>short</small></b><b class="w">${pc(x => x[3] > 0)}<small>left</small></b><b class="e">${pc(x => x[3] < 0)}<small>right</small></b></div>` : ''}
      ${brk.length ? `<p>On breaking putts, ${high}% of your misses are high and ${100 - high}% are low.</p>` : ''}${far.length ? `<p>From 20 ft and out you leave it ${(far.reduce((a, x) => a + x[5], 0) / far.length).toFixed(1)} ft away on average.</p>` : ''}<div class="acts"></div>`, [['Close', closeSheet, 1], ['Practice green', pracSheet]]);
    if ($('stR')) { $('stR').onclick = () => statsSheet(); $('stA').onclick = () => statsSheet(true); }
  }

  /* ---------- after the putt ---------- */
  function verdict(inHole, left) {
    if (inHole) return P.ft >= 40 ? 'From downtown!' : P.ft >= 18 ? 'What a putt' : B.lip ? 'Round the houses, and in' : 'In the hole';
    if (B.lip) return 'Lipped out'; if (left < 0.45) return 'Stone dead'; if (!track.through && track.min > 0.12) return 'Left it short'; if (track.min < 0.12) return 'Burned the edge';
    return left < 1.1 ? 'Good effort' : 'Run it by';
  }
  function detail(left) {
    const b = best(), out = [], cupSide = Math.abs(track.side) > TR.HOLE_R * 0.6 && track.min > 0.03; let s = `${ftText(left)} ${track.through ? 'past' : 'short'}`;
    if (cupSide && mode !== 'trick') s += b && Math.abs(Math.tan(b.off || 0) * P.D) > 0.06 ? (Math.sign(track.side) === Math.sign(b.off) ? ', missed on the high side' : ', missed on the low side') : `, missed ${track.side > 0 ? 'left' : 'right'}`;
    out.push(s + '.');
    return out.join(' ');
  }
  function strokeNote() {
    const o = []; if (track.tempo < 0.97) o.push(`You slowed into the ball and lost ${Math.round((1 - track.tempo) * 100)}% of the pace.`); if (track.tempo > 1.03) o.push(`A bit jabby: ${Math.round((track.tempo - 1) * 100)}% extra pace.`);
    if (Math.abs(track.face) > 0.004) o.push(`${track.face > 0 ? 'Pulled' : 'Pushed'} it ${(Math.abs(track.face) * 57.3).toFixed(1)}° ${track.face > 0 ? 'left' : 'right'}.`);
    return `${pct(track.pull)}% backswing. ${o.length ? o.join(' ') : S.stroke === 'true' ? 'Good stroke, started on your line.' : ''}`.trim();
  }
  function finish() {
    if (mode === 'bowl') { finishBowl(); return; }
    phase = 'done'; const h = P.green.hole, shot = table.balls.length, spare = P.green.spare, inHole = spare ? TR.cleared(table) : shot ? TR.potted(B, table) : B.st === 'in', left = Math.hypot(B.x - h.x, B.z - h.z); let title = verdict(inHole, left), text = inHole || shot || spare ? '' : detail(left); const acts = [];
    if (B.wet) { title = 'Splash!'; text = 'In the water.'; }
    if (spare) { const n = table.pins.filter(p => p.st === 'up').length; title = inHole ? 'Spare!' : n < spare.length ? `${n} still standing` : spare.length > 1 ? 'Missed the lot' : 'Missed it'; }
    if (shot) { const i = Math.max(0, table.balls.findIndex(o => o.want && o.st !== 'in')), q = table.balls[i], d = Math.hypot(q.x - h.x, q.z - h.z), hit = Math.hypot(q.x - P.green.balls[i].x, q.z - P.green.balls[i].z) > 0.002; title = inHole ? 'Potted' : table.balls.some(o => o.want && o.st === 'in') && q.st !== 'in' ? 'One down, one left' : q.st === 'in' ? 'In-off' : B.st === 'in' ? 'Wrong ball' : hit ? 'Missed the pot' : 'Missed the red'; text = inHole ? '' : q.st === 'in' ? 'The red dropped, but your ball followed it in.' : B.st === 'in' ? 'Yours went in. It has to be the red.' : hit ? `The red finished ${ftText(d)} from the hole.` : ''; }
    if (inHole && navigator.vibrate) navigator.vibrate([12, 60, 20]);
    if (scored()) {
      record(inHole, left);
      if (set.n === 1) set.near[set.i] = inHole ? 0 : Math.round(left / FT * 10) / 10; // splits ties on the leaderboard
      let done = inHole; if (!inHole && left < 0.32) { set.n++; done = true; text += ' Tapped in.'; }
      if (done) {
        set.scores[set.i] = set.n; S.firsts.push(set.n); S.firsts = S.firsts.slice(-KEEP); S.st.holes++; if (set.n === 1) S.st.one++; greenDone(); const ft = set.list[set.i].feet; S.st.sg += TR.tourAverage(ft) - set.n;
        text = `${text} ${set.n === 1 ? 'One putt' : set.n + ' putts'} from ${ft} ft. ${mode === 'career' ? standing(set.i + 1) : mode === 'duel' && duelOf().foe ? duelLine(set.i + 1) : `A tour pro averages ${TR.tourAverage(ft).toFixed(2)}.`}`; set.cur = null; set.done = set.i + 1; persist();
        acts.push([set.i + 1 < set.list.length ? 'Next green' : 'See your card', () => nextHole(), 1], ['Show the line', showLine]);
      } else { set.cur = [B.x, B.z]; persist(); acts.push([`Putt again from ${ftText(left)}`, () => { const g = P.green; setPutt(g, B.x, B.z); }, 1]); }
      sign();
    } else if (mode === 'press') { record(inHole, left); const x = pressed(inHole); title = x.title || title; text = `${text} ${x.text}`.trim(); acts.push(...x.acts);
    } else if (mode === 'trick') {
      if (inHole) { inRow++; const stars = inRow >= 2 ? 3 : tries <= 3 ? 2 : 1; const was = S.tricks[tn] || 0; if (stars > was) S.tricks[tn] = stars; save(); text = inRow >= 2 ? 'Twice running. No fluke. Three stars.' : `${tries === 1 ? 'First go' : `Took ${tries} tries`}. ${'One star,Two stars'.split(',')[stars - 1] || ''}. Do it again now for three.`; } else inRow = 0;
      const again = ['Go again', () => { const t = P; setPutt(t.green, t.x, t.z, t0(t)); aim = track.aimWas ?? t.base; }, !inHole || inRow < 2];
      acts.push(again); const next = kindOf(TR.TRICKS[tn].kind).find(i => i > tn); if (next != null) acts.push(['Next trick', () => startTrick(next), inHole && inRow >= 2]); acts.push(['Choose a shot', pickTrick, next == null && inHole && inRow >= 2]); acts.push(['Show a line', showLine]);
    } else {
      acts.push([inHole ? 'New green' : 'Same putt again', inHole ? newPractice : samePutt, 1], [inHole ? 'Same putt again' : 'New green', inHole ? samePutt : newPractice], ['Show the line', showLine], ['Change length', pracSheet]);
    }
    track.aimWas = aim; lastPath = track.path.slice(-690); result(title, text, strokeNote(), acts, inHole);
  }
  const t0 = t => ({ aim0: t.base === t.toHole ? undefined : t.base, limit: t.limit, best: t.best, name: t.name, tip: t.tip });
  function samePutt() { const a = aim; setPutt(P.green, P.x, P.z, t0(P)); aim = a; }
  function result(title, text, note, acts, good) {
    $('result').innerHTML = `<h2 class="${good ? 'in' : ''}">${esc(title)}</h2>${text ? `<p>${esc(text)}</p>` : ''}${note ? `<p>${esc(note)}</p>` : ''}${award().map(([name, text, gear]) => `<p class="ach">${MEDAL}<span><b>${name}</b>${text}${gear ? `. New gear: ${gear}` : ''}</span></p>`).slice(0, 2).join('')}<div class="acts"></div>`;
    buttons($('result').querySelector('.acts'), acts); show(['result']); say('');
  }
  function buttons(el, acts) { for (const [t, f, main] of acts) { const b = document.createElement('button'); b.textContent = t; if (main) b.className = 'go'; b.onclick = f; el.append(b); } }
  function showLine() {
    const b = best(); if (!b) return; SCENE.lastR.visible = false; const q = TR.run(P.green, P.x, P.z, b.ang, b.v0, { path: true }), p = q.path;
    if (q.red || P.green.spare) { table = TR.newTable(P.green); SCENE.setTable(table); B = TR.newBall(P.x, P.z); SCENE.placeBall(B, 0); if (q.red) SCENE.potR.set(q.red, 0.011, () => 0.95); SCENE.traceR.visible = false; } SCENE.idealR.set(p.length > 690 ? p.filter((_, i) => i % 2 === 0) : p, 0.011, () => 0.95);
    const h = P.green.hole, a = P.toHole; let far = P.D; for (const q of p) far = Math.max(far, Math.hypot(q[0] - P.x, q[1] - P.z));
    orbit = { x: (P.x + h.x) / 2, z: (P.z + h.z) / 2, a: P.base === P.toHole ? a : P.base, d: 2.2 + far * 0.75, h: 1.6 + far * 0.55, up: -0.3 * far }; phase = 'line'; say(q.red ? 'Yellow is your ball, red is where the red goes.' : P.green.spare ? 'Yellow is a line that clears them all.' : 'Yellow is a line that drops. White is yours.');
  }

  /* ---------- modes ---------- */
  function persist() { if (mode === 'daily') S.daily = { key: set.key, level: set.level, near: set.near, i: set.i, n: set.n, scores: set.scores, cur: set.cur, done: set.done || 0 }; if (mode === 'nine') S.nine = { seed: set.seed, course: set.course, level: set.level, near: set.near, i: set.i, n: set.n, scores: set.scores, cur: set.cur, done: set.done || 0 };
    if (mode === 'tour') S.tour.r[set.round - 1] = { near: set.near, i: set.i, n: set.n, scores: set.scores, cur: set.cur, done: set.done || 0 };
    if (mode === 'duel') duelOf().rd = { near: set.near, i: set.i, n: set.n, scores: set.scores, cur: set.cur, done: set.done || 0, putts: set.putts };
    if (mode === 'career') S.car.rd = { level: set.level, near: set.near, i: set.i, n: set.n, scores: set.scores, cur: set.cur, done: set.done || 0 }; save(); }
  function playHole() {
    const s = set.list[set.i], p = TR.makePutt(s.seed, s.feet, set.course ? { course: set.course } : {}); $('menu').hidden = true; $('hud').hidden = false;
    if (set.cur) setPutt(p.green, set.cur[0], set.cur[1]); else setPutt(p.green, p.x, p.z, { best: p.best }); moveSnap();
  }
  function moveSnap() { camOrbit(orbit); moveCam(0, true); }
  function nextHole() { if (set.i + 1 >= set.list.length) { card(); return; } set.i++; set.n = 0; set.cur = null; persist(); playHole(); }
  function resume(d) { Object.assign(set, { level: LEVELS[d.level] ? d.level : 'normal', near: (d.near || []).slice(), i: d.i, n: d.n, scores: d.scores.slice(), cur: d.cur, done: d.done || 0 }); if (set.done > set.i) { set.i = Math.min(set.done, set.list.length - 1); set.n = 0; set.cur = null; } }
  function startDaily() {
    const key = today(); mode = 'daily'; set = { key, level: DAILY, near: [], list: TR.dailySet(key), i: 0, n: 0, scores: [], cur: null };
    if (S.daily && S.daily.key === key) { resume(S.daily); if (S.daily.done >= set.list.length) { card(); return; } } playHole();
  }
  // Bests are kept for each level on each course. The first course keeps the plain level name it had before there were others.
  const bestKey = (l, c) => c ? l + c : l;
  function nineSheet() {
    const old = S.nine && S.nine.done < 9 ? S.nine : null, at = old && Math.min(9, (old.done > old.i ? old.done : old.i) + 1);
    sheet(`<h2>Play nine</h2><p>${level().name}. Each course has its own speed and slopes.</p>${old ? `<button id="goOn" class="go">Carry on: ${TR.COURSES[old.course || 0].name}, hole ${at}</button>` : ''}${courseGrid(i => S.bests[bestKey(S.level, i)])}<div class="acts"></div>`,
      [['Close', closeSheet]]); if (old) $('goOn').onclick = () => startNine(false);
    pickCourse(c => startNine(true, c));
  }
  const pickCourse = f => { for (const b of $('card').querySelectorAll('[data-c]')) b.onclick = () => f(+b.dataset.c); };
  const courseGrid = best => `<div class="cs">${TR.COURSES.map((c, i) => { const b = best(i); return `<button data-c="${i}"><img src="courses/${i}.jpg" alt="" width="300" height="170"><b>${c.name}</b><em>${b != null ? `Best ${b}` : `Speed ${c.speed[0]} to ${c.speed[1]}`}</em><span>${c.note}</span></button>`; }).join('')}</div>`;
  function startNine(fresh, course = 0) {
    mode = 'nine'; closeSheet(); const old = !fresh && S.nine && S.nine.done < 9 ? S.nine : null, seed = old ? old.seed : Math.floor(Math.random() * 1e9);
    set = { seed, course: old ? old.course || 0 : course, level: S.level, near: [], list: TR.nineSet(seed), i: 0, n: 0, scores: [], cur: null }; if (old) resume(old); playHole();
  }
  function startTrick(i) { mode = 'trick'; tn = i; tries = 0; inRow = 0; closeSheet(); $('menu').hidden = true; $('hud').hidden = false; const p = TR.buildTrick(i); setPutt(p.green, p.x, p.z, p); moveSnap(); }
  function newPractice() { mode = 'prac'; closeSheet(); $('menu').hidden = true; $('hud').hidden = false; const p = TR.makePutt(Math.floor(Math.random() * 1e9), S.prac.ft, { ...(S.prac.c ? { course: S.prac.c } : {}), ...(S.prac.sp ? { stimp: S.prac.sp } : {}) }); setPutt(p.green, p.x, p.z, { best: p.best }); moveSnap(); }

  /* ---------- bowling ---------- */
  const mark = (f, k) => { const r = f.rolls[k], p = f.rolls[k - 1]; return r == null ? '' : r === 10 && (k === 0 || p === 10 || k === 2) ? 'X' : k && p !== 10 && p + r === 10 && !(k === 2 && f.rolls[0] + p === 10) ? '/' : r || '-'; };
  const frames = now => TR.bowlScore(set.rolls).map((f, i) => `<i class="fr ${i === now ? 'now' : ''} ${f.rolls.length ? 'done' : ''}"><u>${[0, 1, 2].map(k => mark(f, k)).join(' ').trim() || '&nbsp;'}</u>${f.total ?? ''}</i>`).join('');
  function startBowl(fresh) {
    mode = 'bowl'; closeSheet(); const old = !fresh && S.bowl; set = old ? { ...old, rolls: old.rolls.slice() } : { seed: Math.floor(Math.random() * 1e9), level: S.level, rolls: [], up: null };
    set.lanes = TR.bowlLanes(set.seed); $('menu').hidden = true; $('hud').hidden = false; bowlBall(); moveSnap();
  }
  function bowlBall() { // up lists the pins still standing, or nothing for a full rack
    set.f = TR.bowlScore(set.rolls).findIndex(f => !f.over); const l = set.lanes[set.f], g = l.green, pins = TR.rack(g).filter(p => !set.up || set.up.includes(p.n));
    setPutt(g, g.tee.x, g.tee.z, { pins, name: l.name, tip: set.rolls.length ? '' : 'Two balls to knock down ten pins. Tap the green to feel the slope.' });
  }
  function finishBowl() {
    phase = 'done'; const left = table.pins.filter(p => p.st === 'up').map(p => p.n), n = table.pins.length - left.length, full = table.pins.length === 10, f0 = set.f;
    set.rolls.push(n); const sc = TR.bowlScore(set.rolls), f = sc[f0], end = sc[4].over, total = sc.reduce((a, x) => x.total ?? a, 0); set.up = f.over || !left.length ? null : left;
    S.bowl = end ? null : { seed: set.seed, level: set.level, rolls: set.rolls, up: set.up }; save(); if (!left.length && navigator.vibrate) navigator.vibrate([12, 60, 20]);
    const title = !left.length ? (full ? 'Strike!' : 'Spare!') : n ? `${n} down` : 'Missed the lot';
    const text = end ? '' : f.over ? (left.length ? `${f.total != null ? `That makes ${total}. ` : ''}` : full ? 'Your next two balls count double.' : 'Your next ball counts double.') : left.length ? `${left.length} still standing.` : 'A full rack again, and a bonus ball.';
    track.aimWas = aim; lastPath = track.path.slice(-690); $('tiles').innerHTML = frames(f0);
    result(title, text, strokeNote(), [[end ? 'See your card' : f.over ? 'Next lane' : left.length ? 'Bowl again' : 'Bonus ball', () => { if (end) bowlCard(); else bowlBall(); }, 1]], !left.length);
  }
  function bowlCard() {
    const sc = TR.bowlScore(set.rolls), total = sc[4].total, was = S.bowls[set.level], x = sc.map(f => f.rolls.map((_, k) => mark(f, k)).join('')).join(' '); if (was == null || total > was) S.bowls[set.level] = total; save();
    sheet(`<h2>Bowling, ${LEVELS[set.level].name}</h2><div class="big"><div><b>${total}</b>out of 150</div><div><b>${S.bowls[set.level]}</b>your best</div></div><div class="tiles in">${frames(-1)}</div><p>${was == null ? 'First one on the board.' : total > was ? `A new best. It was ${was}.` : total >= 100 ? 'Serious bowling.' : 'Just off centre is the way to a strike.'}</p><div class="acts"></div>`,
      [['Share my score', e => send(`True Roll bowling, ${LEVELS[set.level].name}: ${total}\n${x}`, e.target), 1], ['Bowl again', () => startBowl(true)], ['Menu', home]]);
  }

  function card() {
    if (mode === 'tour') { tourCard(); return; } if (mode === 'career') { careerCard(); return; } if (mode === 'duel') { duelCard(duelOf()); return; }
    const tot = set.scores.reduce((a, b) => a + b, 0), avg = set.list.reduce((a, s) => a + TR.tourAverage(s.feet), 0), sg = avg - tot, daily = mode === 'daily';
    if (daily && S.lastDone !== set.key) { S.streak = S.lastDone === yesterday() ? S.streak + 1 : 1; S.lastDone = set.key; S.topStreak = Math.max(S.topStreak, S.streak); }
    if (daily && set.level === DAILY && S.sent !== set.key) { // rounds finished before ties were split have no distances: they rank last among equals
      S.sent = set.key; S.queue.push({ k: set.key, s: set.scores.slice(), m: set.list.reduce((a, _, i) => a + (set.near[i] ?? 199), 0) }); }
    if (!daily) { const k = bestKey(set.level, set.course), o = S.bests[k]; if (o == null || tot < o) S.bests[k] = tot; } save();
    const text = `True Roll, ${daily ? new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : `nine holes at ${TR.COURSES[set.course].name}`}, ${level().name}\n${set.scores.join(' ')} = ${tot} putts\n${sg >= 0 ? sg.toFixed(1) + ' better' : (-sg).toFixed(1) + ' worse'} than a tour pro`;
    sheet(`<h2>${daily ? "Today's five" : TR.COURSES[set.course].name}, ${level().name}</h2><div class="big"><div><b>${tot}</b>putts</div><div><b>${sg >= 0 ? '+' : ''}${sg.toFixed(1)}</b>against a tour pro</div>${daily ? `<div><b>${S.streak}</b>day streak</div>` : `<div><b>${S.bests[bestKey(set.level, set.course)]}</b>your best here</div>`}</div>
      <table class="sc"><tr>${set.list.map(s => `<th>${s.feet} ft</th>`).join('')}</tr><tr>${set.scores.map(s => `<td class="${s === 1 ? 'one' : ''}">${s}</td>`).join('')}</tr></table>${daily ? `${set.level === DAILY ? '' : '<p>You started this before everyone moved to Normal, so it is not on the leaderboard. Tomorrow counts.</p>'}<div id="lb"></div><p>Same five greens for everyone. New ones at midnight.</p>` : ''}<div class="acts"></div>`,
      [[window.APP ? 'Share my score' : 'Copy my score', e => send(text, e.target), daily], ...(daily ? [] : [['Play it again', () => startNine(true, set.course), 1], ['Change course', nineSheet]]), ['Menu', home]]);
    if (daily) lbDraw($('lb'), set.key);
  }
  /* ---------- the weekend tournament ---------- */
  // Three rounds of nine. Each opens on its own day and all of them close at the end of Sunday, so a late starter can still catch up.
  // Par is two putts a green, and CUT over par after two rounds makes the cut (scores.ts has the same numbers). Miss it and you play on for the plate.
  const PAR = 18, CUT = 3, DAYS = ['Friday', 'Saturday', 'Sunday'], par = n => n > 0 ? '+' + n : n < 0 ? String(n) : 'E', sum = a => a.reduce((x, y) => x + y, 0);
  function weekend() { // open: how many rounds can be played now, 0 from Monday to Thursday, when key is the last one and next is the coming Friday
    const d = new Date(), w = (d.getDay() + 2) % 7, on = o => { const x = new Date(d); x.setDate(d.getDate() - w + o); return dayKey(x); }; return { key: on(0), next: on(7), open: w < 3 ? w + 1 : 0 };
  }
  const tourKey = k => 'T' + k, tourOf = k => S.tour && S.tour.key === k ? S.tour : { key: k, r: [null, null, null] };
  const tourPar = x => x && x.done >= 9 ? sum(x.scores) - PAR : null, tourSum = t => sum(t.r.map(x => tourPar(x) ?? 0)), tourCut = t => tourPar(t.r[0]) == null || tourPar(t.r[1]) == null ? null : tourPar(t.r[0]) + tourPar(t.r[1]) <= CUT;
  const tourNext = t => t.r.findIndex(x => tourPar(x) == null) + 1; // the round to play next, or 0 when all three are done
  function tourLine(t, over) {
    const n = tourNext(t), cut = tourCut(t); if (n === 1) return over ? '' : `Three rounds of nine greens on Normal. Par is two putts a green. Be ${par(CUT)} or better after two rounds to make the cut.`;
    if (n === 2) return over ? '' : `Finish round 2 at ${par(CUT)} or better in total to make the cut.`;
    return cut ? n ? 'You made the cut.' : `You finished on ${par(tourSum(t))}.` : n ? `You missed the cut by ${tourPar(t.r[0]) + tourPar(t.r[1]) - CUT}. You can still play Sunday for the plate, below those who made it.` : `You finished on ${par(tourSum(t))}, in the plate.`;
  }
  function tourSheet() {
    if (mode !== 'menu') home(); const w = weekend(), t = tourOf(w.key), n = tourNext(t), c = TR.COURSES[TR.tourCourse(w.key)], x = n && t.r[n - 1], can = w.open && n && n <= w.open, line = tourLine(t, !w.open);
    sheet(`<h2>Weekend tournament</h2><div class="tc"><img src="courses/${TR.tourCourse(w.key)}.jpg" alt="" width="300" height="170"><p><b>${c.name}</b>${w.open ? c.note : `Finished. Next up: ${TR.COURSES[TR.tourCourse(w.next)].name}, from Friday.`}</p></div>
      <div class="rds">${DAYS.map((d, i) => { const v = tourPar(t.r[i]); return `<div class="${v != null ? 'done' : can && i === n - 1 ? 'now' : ''}"><span>${d}</span><b>${v != null ? par(v) : i < w.open ? t.r[i] ? 'Hole ' + tourAt(t.r[i]) : 'Open' : w.open ? 'Locked' : 'Closed'}</b></div>`; }).join('')}</div>${line ? `<p>${line}</p>` : ''}${can ? `<button id="tourGo" class="go">${x ? `Carry on, round ${n}` : `Play round ${n}`}</button>${w.open < 3 ? '' : '<p class="small">Every round closes at midnight tonight.</p>'}` : w.open && n ? `<p>Round ${n} opens on ${DAYS[n - 1]}.</p>` : ''}<div id="lb"></div><div class="acts"></div>`, [['Close', closeSheet]]);
    if (can) $('tourGo').onclick = () => startTour(n); lbDraw($('lb'), tourKey(w.key));
  }
  const tourAt = x => Math.min(9, (x.done > x.i ? x.done : x.i) + 1);
  function startTour(round) {
    const { key } = weekend(); closeSheet(); mode = 'tour'; if (!S.tour || S.tour.key !== key) S.tour = tourOf(key); const old = S.tour.r[round - 1];
    set = { key, round, level: DAILY, course: TR.tourCourse(key), near: [], list: TR.tourSet(key, round), i: 0, n: 0, scores: [], cur: null }; if (old) resume({ ...old, level: DAILY }); playHole();
  }
  const tourEntry = (key, x, round) => ({ k: tourKey(key), r: round, s: x.scores.slice(), m: sum(x.scores.map((_, i) => x.near[i] ?? 199)) });
  function tourCard() {
    const t = S.tour, x = t.r[set.round - 1], tot = sum(set.scores), all = tourSum(t), ones = set.scores.filter(v => v === 1).length;
    if (set.round >= 2 && tourCut(t)) S.cuts = 1; S.ach.week = Math.max(S.ach.week, S.cuts ? 2 : 1, !tourNext(t) && all < 0 ? 3 : 0); if (!x.sent) { x.sent = 1; S.queue.push(tourEntry(set.key, x, set.round)); save(); }
    const name = TR.COURSES[set.course].name, text = `True Roll weekend tournament, ${name}\nRound ${set.round}: ${set.scores.join(' ')} = ${par(tot - PAR)}${set.round > 1 ? `\n${par(all)} after ${set.round} rounds` : ''}`;
    sheet(`<h2>Round ${set.round}, ${name}</h2><div class="big"><div><b>${par(tot - PAR)}</b>${tot} putts</div>${set.round > 1 ? `<div><b>${par(all)}</b>after ${set.round} rounds</div>` : ''}<div><b>${ones}</b>one putt${ones === 1 ? '' : 's'}</div></div>
      <table class="sc"><tr>${set.list.map(s => `<th>${s.feet} ft</th>`).join('')}</tr><tr>${set.scores.map(s => `<td class="${s === 1 ? 'one' : ''}">${s}</td>`).join('')}</tr></table><p>${tourLine(t)}</p><div id="lb"></div><div class="acts"></div>`,
      [['Share my score', e => send(text, e.target), 1], ['Tournament', tourSheet], ['Menu', home]]); lbDraw($('lb'), tourKey(set.key));
  }

  /* ---------- career ---------- */
  // Four tours, each a season of nine-green events against the same 19 computer players. The top UP in the season table move up a tour.
  // off is the range of skill in the field (see rival in physics.js). Each event is [name, course], and a tour's last event counts double.
  const UP = 5, FIELD = 19, POINTS = [100, 75, 60, 50, 44, 38, 33, 28, 24, 20, 17, 14, 12, 10, 8, 6, 4, 3, 2, 1];
  const TOURS = [
    { name: 'Club circuit', off: [0.9, 1.7], ev: [['Captain\'s Cup', 0], ['Loch Trophy', 1], ['Club Championship', 0]], who: 'Alf Tranter,Bev Codling,Colin Peascod,Dot Hanley,Ernie Wadlow,Fay Birtles,Gus Orrick,Hilda Croome,Ivor Plank,Joan Settle,Ken Dabney,Lil Purkis,Mo Farrant,Norm Tidy,Olive Brack,Pete Scoon,Queenie Holt,Reg Mabbutt,Sid Larder' },
    { name: 'County tour', off: [0.55, 1.25], ev: [['Dunes Open', 5], ['Highland Masters', 1], ['Rainforest Cup', 3], ['County Final', 0]], who: 'Adam Selwick,Beth Corran,Craig Munday,Dawn Ashlock,Ed Farrow,Gemma Tolley,Harry Quill,Isla Penrice,Jake Rudd,Kerry Vance,Liam Stoker,Megan Frith,Neil Cardew,Pam Lister,Ross Hebden,Sue Marlott,Tom Wexley,Una Brody,Vic Sharman' },
    { name: 'National tour', off: [0.25, 0.9], ev: [['Jungle Classic', 3], ['Desert Shootout', 5], ['Winter Open', 2], ['National Final', 4]], who: 'Alex Drummond,Bella Stroud,Callum Reeve,Dana Whitlock,Evan Kestrel,Freya Lindqvist,Glen Mackrow,Hana Okoro,Ian Brandreth,Jess Tolland,Kai Westerby,Lena Forsgren,Marco Bellandi,Nia Prosser,Owen Tarrant,Priya Sandhu,Rhys Colbourne,Sam Hartigan,Tess Aldous' },
    { name: 'World tour', off: [-0.1, 0.6], ev: [['Glacier Open', 2], ['Volcano Masters', 4], ['Sahara Classic', 5], ['Amazon Invitational', 3], ['The True Roll Open', 1]], who: 'Anders Holmqvist,Bruno Castellar,Chloe Marchetti,Diego Arrieta,Elsa Nyborg,Finn Gallagher,Grace Oyelaran,Hiro Tanabe,Ines Valcourt,Jonas Reinholt,Kirsten Dahl,Luca Ferrante,Mila Petrovic,Nadia Haddad,Oscar Lundgren,Petra Novak,Ravi Menon,Sofia Almeida,Theo Vandermeer' }
  ];
  const nth = n => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
  const newSeason = (tour, season, c) => ({ tour, season, ev: 0, seed: Math.floor(Math.random() * 1e9), pts: Array(FIELD + 1).fill(0), res: [], rd: null, wins: 0, titles: 0, ...(c ? { wins: c.wins, titles: c.titles } : {}) });
  const evSeed = (c, ev = c.ev) => (c.seed + ev * 15485863) >>> 0, evList = c => TR.nineSet(evSeed(c));
  let field = null; // the computer players' scores in the event being played
  function rivals(c) {
    const id = evSeed(c), [a, b] = TOURS[c.tour].off; if (field && field.id === id) return field.s; const list = evList(c);
    field = { id, s: TOURS[c.tour].who.split(',').map((_, i) => TR.rival(id + (i + 1) * 104729, list, a + (b - a) * i / (FIELD - 1))) }; return field.s;
  }
  // The board after n greens: player 0 is you. Level scores are split on countback: the better score over the later greens is ahead.
  function careerBoard(c, mine, n) {
    const rows = [mine, ...rivals(c)].map((s, i) => ({ i, name: i ? TOURS[c.tour].who.split(',')[i - 1] : 'You', s: s.slice(0, n), p: sum(s.slice(0, n)) - 2 * n }));
    const back = (a, b) => { for (let k = 1; k < n; k++) { const d = sum(a.s.slice(k)) - sum(b.s.slice(k)); if (d) return d; } return a.i - b.i; };
    return rows.sort((a, b) => a.p - b.p || back(a, b));
  }
  function standing(n) { // how you stand after n greens
    const b = careerBoard(S.car, set.scores, n), me = b.find(x => !x.i), ahead = b.filter(x => x.p < me.p).length, tie = b.filter(x => x.p === me.p).length > 1, gap = me.p - b[0].p, next = b.find(x => x.i);
    return `You are ${par(me.p)}, ${ahead ? `${tie ? 'joint ' : ''}${nth(ahead + 1)}, ${gap} behind` : tie ? 'in a tie for the lead' : `leading by ${next.p - me.p}`}.`;
  }
  const careerPts = c => c.pts.map((p, i) => ({ i, p, name: i ? TOURS[c.tour].who.split(',')[i - 1] : 'You' })).sort((a, b) => b.p - a.p || a.i - b.i);
  const over = c => c.ev >= TOURS[c.tour].ev.length;
  function settleEvent(c) { // once your round is done: hand out the points and move on to the next event
    if (!c.rd || c.rd.done < 9) return; const b = careerBoard(c, c.rd.scores, 9), k = c.ev === TOURS[c.tour].ev.length - 1 ? 2 : 1, pos = b.findIndex(x => !x.i) + 1;
    b.forEach((x, i) => { c.pts[x.i] += POINTS[i] * k; }); if (pos === 1) c.wins++;
    c.res.push({ pos, p: b[pos - 1].p }); c.last = { ev: c.ev, pos, pts: POINTS[pos - 1] * k, scores: c.rd.scores.slice(), ft: evList(c).map(s => s.feet), top: b.map(x => [x.i, x.name, x.p]) };
    c.ev++; c.rd = null; if (over(c)) { c.end = careerPts(c).findIndex(x => !x.i) + 1; if (c.end === 1 && c.tour === TOURS.length - 1) c.titles++; } save();
  }
  function ranks(rows, head) { // the first eight, then you if you are lower down
    const at = rows.findIndex(x => x.me), line = (x, i) => `<tr class="${x.me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(x.name)}</td><td><b>${x.v}</b></td></tr>`;
    return `<table class="lb car"><tr><th></th><th>Player</th><th>${head}</th></tr>${rows.slice(0, 8).map(line).join('')}${at > 7 ? line(rows[at], at) : ''}</table>`;
  }
  const seasonTable = c => ranks(careerPts(c).map(x => ({ me: !x.i, name: x.name, v: x.p })), 'Points');
  function careerSheet() {
    if (mode !== 'menu') home(); if (!S.car) { careerStart(); return; } const c = S.car, T = TOURS[c.tour]; settleEvent(c); if (over(c)) { seasonEnd(); return; }
    const [name, course] = T.ev[c.ev], rd = c.rd, last = c.ev === T.ev.length - 1, top = c.tour === TOURS.length - 1;
    sheet(`<div class="gh"><h2>${T.name}</h2><span>Season ${c.season}</span></div><div class="tc"><img src="courses/${course}.jpg" alt="" width="300" height="170"><p><b>${name}</b>${TR.COURSES[course].name}. ${TR.COURSES[course].note}${last ? ' Double points.' : ''}</p></div>
      <button id="carGo" class="go">${rd ? `Carry on, hole ${tourAt(rd)}` : `Play the ${name.replace(/^The /, '')}`}</button>
      <div class="rds ev">${T.ev.map((e, i) => `<div class="${i < c.ev ? 'done' : i === c.ev ? 'now' : ''}"><span>${i < c.ev ? par(c.res[i].p) : 'Event ' + (i + 1)}</span><b>${i < c.ev ? nth(c.res[i].pos) : i === c.ev ? 'Next' : '&nbsp;'}</b></div>`).join('')}</div>
      <p>${top ? 'Top the table to be world champion.' : `Finish the season in the top ${UP} to reach the ${TOURS[c.tour + 1].name}.`}${c.wins ? ` ${c.wins} career win${c.wins === 1 ? '' : 's'}${c.titles ? `, world champion ${c.titles === 1 ? 'once' : c.titles + ' times'}` : ''}.` : ''}</p>${c.ev ? seasonTable(c) : ''}<div class="acts"></div>`, [['Close', closeSheet]]);
    $('carGo').onclick = startEvent;
  }
  function careerStart() {
    sheet(`<h2>Career</h2><p>Start on the Club circuit and putt your way up to the World tour. You play a season of events against 19 computer players, nine greens at a time.</p><div class="ladder">${TOURS.map((t, i) => `<div class="${i ? '' : 'now'}"><b>${t.name}</b><span>${t.ev.length} events</span></div>`).reverse().join('')}</div><p>The better you finish, the more points you get. End the season in the top ${UP} and you move up. If not, you go again on the same tour.</p><p>You play on ${LEVELS[S.level].name}. You can change that on the menu between events.</p><div class="acts"></div>`,
      [['Start my career', () => { S.car = newSeason(0, 1); save(); careerSheet(); }, 1], ['Close', closeSheet]]);
  }
  function startEvent() {
    const c = S.car; closeSheet(); mode = 'career'; const [name, course] = TOURS[c.tour].ev[c.ev];
    set = { level: S.level, name, course, near: [], list: evList(c), i: 0, n: 0, scores: [], cur: null }; if (c.rd) resume(c.rd); playHole();
  }
  function careerCard() {
    const c = S.car; settleEvent(c); const T = TOURS[c.tour], l = c.last, p = l.top.find(x => !x[0])[2], name = T.ev[l.ev][0], won = l.pos === 1;
    sheet(`<h2>${won ? `You won the ${name.replace(/^The /, '')}!` : name}</h2><div class="big"><div><b>${nth(l.pos)}</b>of ${FIELD + 1}</div><div><b>${par(p)}</b>${sum(l.scores)} putts</div><div><b>${l.pts}</b>points</div></div>
      <table class="sc"><tr>${l.ft.map(f => `<th>${f} ft</th>`).join('')}</tr><tr>${l.scores.map(s => `<td class="${s === 1 ? 'one' : ''}">${s}</td>`).join('')}</tr></table>${ranks(l.top.map(x => ({ me: !x[0], name: x[1], v: par(x[2]) })), 'Score')}<p class="small">Level scores go to the better finish over the last greens.</p><div class="acts"></div>`,
      [[over(c) ? 'End of season' : 'Season table', careerSheet, 1], ['Share', e => send(`True Roll career, ${T.name}: ${won ? 'won' : nth(l.pos) + ' in'} the ${name.replace(/^The /, '')} on ${par(p)}\n${l.scores.join(' ')}`, e.target)], ['Menu', home]]);
  }
  function seasonEnd() {
    const c = S.car, T = TOURS[c.tour], top = c.tour === TOURS.length - 1, up = !top && c.end <= UP, champ = c.end === 1;
    sheet(`<h2>${champ ? top ? 'World champion!' : `${T.name} champion!` : up ? 'You are going up!' : 'End of season'}</h2><p>You finished ${nth(c.end)} on the ${T.name}.${up ? ` Next stop: the ${TOURS[c.tour + 1].name}.` : top ? champ ? ' There is nobody left to beat. Can you do it again?' : ' Top the table next season to be world champion.' : ` The top ${UP} go up, so you go again next season.`}</p>${seasonTable(c)}<div class="acts"></div>`,
      [[up ? `Join the ${TOURS[c.tour + 1].name}` : 'Start the next season', () => { S.car = newSeason(c.tour + (up ? 1 : 0), c.season + 1, c); save(); careerSheet(); }, 1], ['Menu', home]]);
  }

  /* ---------- head to head ---------- */
  // A match is five greens on one course, made from a seed. Every stroke is kept as [x, z, angle, speed], so a friend's phone can roll it again as a ghost beside their own putt.
  // The ghost sets off when they strike the ball and never before, so it gives no help with the read. Fewest putts wins, then the closer first putts.
  const near4 = v => Math.round(v * 1e4) / 1e4, CODE = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', MATCHES = 20;
  let drawn = 0, ghostB = null, ghostT = null, ghostAcc = 0, ghostPath = [];
  const duelOf = (id = set.id) => S.duels.find(d => d.id === id), feetLeft = (sc, near) => Math.round(sum(sc.map((_, i) => (near || [])[i] ?? 199)) * 10) / 10;
  function startGhost() {
    const f = duelOf().foe, q = f && f.putts[set.i] && f.putts[set.i][set.n - 1]; if (!q) return;
    ghostB = TR.newBall(q[0], q[1]); ghostT = TR.newTable({}); ghostAcc = 0; ghostPath = [[q[0], q[1]]]; TR.strike(ghostB, q[2], q[3]); say(`The purple ball is ${f.name}`);
  }
  function rollGhost(dt) {
    if (!ghostB || (phase !== 'roll' && phase !== 'done')) return; ghostAcc += Math.min(dt, 0.05); let n = 0;
    while (ghostAcc >= 1 / 240 && !TR.settled(ghostB, ghostT, P.green)) { TR.stepAll(ghostB, ghostT, P.green, 1 / 240); ghostAcc -= 1 / 240; if (++n % 6 === 0 && ghostB.st === 'roll') ghostPath.push([ghostB.x, ghostB.z]); }
    SCENE.ghost(ghostB); if (n) SCENE.ghostR.set(ghostPath.slice(-690), 0.008);
  }
  function duelLine(n) { // how the match stands after n greens
    const f = duelOf().foe, gap = sum(f.s.slice(0, n)) - sum(set.scores.slice(0, n)); return `${f.name} took ${f.s[n - 1]}. ${gap ? `You ${gap > 0 ? 'lead' : 'trail'} by ${Math.abs(gap)}` : 'All square'}.`;
  }
  const duelMine = d => ({ name: 'You', s: d.rd.scores, m: feetLeft(d.rd.scores, d.rd.near), me: 1 }), duelDone = d => !!d.rd && d.rd.done >= 5;
  const duelRows = d => [...(duelDone(d) ? [duelMine(d)] : []), ...d.them].sort((a, b) => sum(a.s) - sum(b.s) || a.m - b.m);
  const beaten = d => duelDone(d) ? d.them.filter(x => { const a = sum(x.s) - sum(d.rd.scores); return a > 0 || (!a && x.m > duelMine(d).m); }).length : 0;
  function duelState(d) {
    if (!duelDone(d)) return d.rd ? `Carry on, green ${Math.min(5, (d.rd.done > d.rd.i ? d.rd.done : d.rd.i) + 1)}` : d.foe ? `${d.foe.name} set ${sum(d.foe.s)}. Your turn` : 'Not started';
    if (!d.them.length) return `You took ${sum(d.rd.scores)}. Waiting for a friend`; const n = duelRows(d).findIndex(x => x.me) + 1, x = d.them[0];
    return d.them.length > 1 ? `You are ${nth(n)} of ${d.them.length + 1}` : `You ${sum(d.rd.scores)}, ${x.name} ${sum(x.s)}: ${n === 1 ? 'won' : 'lost'}`;
  }
  // Ask for anything new in a match. Returns whether somebody else has finished it since last time.
  async function duelFetch(d) {
    const x = await fetch(`${LB}/duel?id=${d.id}&uid=${uid()}`); if (!x.ok) return false; const o = await x.json(), was = d.them.length; d.them = o.p.filter(p => !p.me).map(({ name, s, m }) => ({ name, s, m })); save(); return d.them.length > was;
  }
  async function duelNews() { // on opening the app: has anyone played a match of yours?
    if (!LB) return; try { await flush(); for (const d of S.duels.filter(duelDone).slice(0, 8)) if (await duelFetch(d)) { d.news = 1; save(); } } catch (e) { /* no signal */ } if (mode === 'menu') menu();
  }
  function duelSheet(msg = '') {
    if (mode !== 'menu') home(); const list = () => S.duels.map(d => `<button data-d="${d.id}"><span><b>${TR.COURSES[d.course].name}, ${LEVELS[d.level].name}</b>${esc(duelState(d))}</span>${d.news ? '<u>New</u>' : ''}</button>`).join('');
    sheet(`<h2>Head to head</h2><p>Play five greens, then send a friend the link. They get the same greens, with your ball rolling beside theirs as a ghost.</p><button id="duelNew" class="go">Start a match</button>
      <label for="duelCode">Got a code from a friend?</label><div class="ask"><input id="duelCode" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false"><button id="duelJoin">Join</button></div>${msg ? `<p class="bad">${esc(msg)}</p>` : ''}${S.duels.length ? `<h3>Your matches</h3><div class="ml" id="duelList">${list()}</div>` : ''}<div class="acts"></div>`, [['Close', closeSheet]]);
    $('duelNew').onclick = () => { sheet(`<h2>Pick a course</h2><p>You both play on ${level().name}, the level set on your menu.</p>${courseGrid(() => null)}<div class="acts"></div>`, [['Back', () => duelSheet()]]); pickCourse(newDuel); };
    $('duelJoin').onclick = () => joinDuel($('duelCode').value); $('duelCode').onkeydown = e => { if (e.key === 'Enter') $('duelJoin').click(); };
    const wire = () => { for (const b of $('card').querySelectorAll('[data-d]')) b.onclick = () => openDuel(duelOf(b.dataset.d)); }; wire();
    const el = $('duelList'); if (el) duelNews().then(() => { if (el.isConnected) { el.innerHTML = list(); wire(); } });
  }
  function keepDuel(d) { S.duels = [d, ...S.duels].slice(0, MATCHES); save(); return d; }
  function newDuel(course) {
    const id = [...crypto.getRandomValues(new Uint8Array(6))].map(b => CODE[b % CODE.length]).join(''); playDuel(keepDuel({ id, course, level: S.level, seed: Math.floor(Math.random() * 1e8), foe: null, them: [], rd: null }));
  }
  async function joinDuel(text) {
    const id = String(text).toUpperCase().replace(/[^A-Z0-9]/g, ''); if (duelOf(id)) { openDuel(duelOf(id)); return; } if (id.length !== 6) { duelSheet('A code has six letters and numbers.'); return; }
    try {
      const x = await fetch(`${LB}/duel?id=${id}&uid=${uid()}`); if (x.status === 404) { duelSheet('There is no match with that code.'); return; } if (!x.ok) throw 0; const o = await x.json(), foe = o.p.find(p => !p.me);
      if (!foe || !TR.COURSES[o.course] || !LEVELS[o.level]) { duelSheet('That match is not ready yet.'); return; }
      openDuel(keepDuel({ id, course: o.course, level: o.level, seed: o.seed, foe, them: o.p.filter(p => !p.me).map(({ name, s, m }) => ({ name, s, m })), rd: null }));
    } catch (e) { duelSheet('That needs a signal. Try again in a moment.'); }
  }
  function openDuel(d) {
    if (duelDone(d)) { duelCard(d); return; } if (d.rd || !d.foe) { playDuel(d); return; } const c = TR.COURSES[d.course];
    sheet(`<h2>${esc(d.foe.name)} has challenged you</h2><div class="tc"><img src="courses/${d.course}.jpg" alt="" width="300" height="170"><p><b>${c.name}</b>${c.note}</p></div><div class="big"><div><b>${sum(d.foe.s)}</b>putts to beat</div><div><b>5</b>greens on ${LEVELS[d.level].name}</div></div><p>Their ball sets off when you hit yours. It is the purple one.</p><div class="acts"></div>`, [['Play', first(() => playDuel(d)), 1], ['Later', () => duelSheet()]]);
  }
  function playDuel(d) {
    closeSheet(); mode = 'duel'; set = { id: d.id, level: d.level, course: d.course, near: [], list: TR.dailySet(d.seed), i: 0, n: 0, scores: [], cur: null, putts: [] };
    if (d.rd) { resume({ ...d.rd, level: d.level }); set.putts = d.rd.putts.map(x => x.slice()); } playHole();
  }
  function duelCard(d, msg = '') {
    if (!d.sent && !S.queue.some(q => q.id === d.id)) { S.queue.push({ id: d.id, course: d.course, seed: d.seed, level: d.level, s: d.rd.scores.slice(), m: feetLeft(d.rd.scores, d.rd.near), putts: d.rd.putts }); d.sent = 1; } d.news = 0; save();
    const rows = duelRows(d), pos = rows.findIndex(x => x.me) + 1, tot = sum(d.rd.scores), c = TR.COURSES[d.course], one = d.them.length === 1 && d.them[0], ft = TR.dailySet(d.seed).map(s => s.feet), waiting = S.queue.some(q => q.id === d.id);
    const title = !d.them.length ? 'Your round is in' : one ? pos === 1 ? `You beat ${esc(one.name)}!` : `${esc(one.name)} beat you` : `You are ${nth(pos)} of ${rows.length}`, close = one && sum(one.s) === tot;
    sheet(`<h2>${title}</h2><p>${c.name}, ${LEVELS[d.level].name}. ${close ? 'Level on putts, so the closer first putts decide it.' : !d.them.length ? `You took ${tot} putts. Now send it to a friend and see if they can beat it.` : ''}</p>${msg ? `<p class="bad">${esc(msg)}</p>` : ''}
      <table class="lb dl" id="dt${d.id}"><tr><th></th>${ft.map(f => `<th>${f} ft</th>`).join('')}<th>Total</th></tr>${rows.map(x => `<tr class="${x.me ? 'me' : ''}"><td>${esc(x.name)}</td>${x.s.map(v => `<td>${+v}</td>`).join('')}<td><b>${sum(x.s)}</b></td></tr>`).join('')}</table>
      ${S.name ? waiting ? '<p>Your round will be sent when you have a signal.</p>' : `<p class="small">Match code: <b>${d.id}</b></p>` : '<label for="duelName">Add a nickname so your friend knows who it is.</label><div class="ask"><input id="duelName" maxlength="16" autocomplete="off" autocapitalize="words"><button id="duelNameOk">Save</button></div>'}<div class="acts"></div>`,
      [...(S.name && !waiting ? [[d.them.length ? 'Send to another friend' : 'Send the challenge', e => send(`${S.name} took ${tot} putts on five greens at ${c.name}. Can you beat it? True Roll match code: ${d.id}`, e.target, '#d=' + d.id), !d.them.length]] : []), ...(d.them.length ? [['New match', () => { duelSheet(); $('duelNew').click(); }, 1]] : []), ['Matches', () => duelSheet()], ['Menu', home]]);
    const again = bad => { if (!$('dt' + d.id) || $('sheet').hidden) return; /* they have moved on */ duelCard(d, bad ? 'Please pick another ' + bad + '.' : ''); };
    if ($('duelNameOk')) { $('duelNameOk').onclick = async () => { const v = $('duelName').value.trim(); if (!v) return; S.name = v; const bad = await flush(); if (bad === 'name') S.name = ''; if (bad === 'group') S.grp = ''; save(); again(bad); }; $('duelName').onkeydown = e => { if (e.key === 'Enter') $('duelNameOk').click(); }; }
    else if (waiting) flush().then(async bad => { if (S.queue.some(q => q.id === d.id) && !bad) return; if (bad === 'name') S.name = ''; if (bad === 'group') S.grp = ''; save(); again(bad); });
  }

  /* ---------- pressure putts ---------- */
  // One putt on each green, a little longer each time. Miss and the run is over.
  const STAGES = [['your club match', 0], ['the Club Championship', 1], ['the County Final', 5], ['the National Final', 3], ['the Volcano Masters', 4], ['The True Roll Open', 2], ['the Midnight Final', 6]];
  const pressStage = n => STAGES[Math.floor(n / 5) % STAGES.length], pressFt = n => Math.min(10, 4 + n * 0.5), half = f => String(f).replace('.5', '½');
  function pressSheet() {
    const b = S.press.best, run = S.press.run;
    sheet(`<h2>Pressure putts</h2><p>This one to win. One putt a green, starting from ${pressFt(0)} ft and getting longer. Miss and it is over. How many can you hole in a row?</p><div class="big">${Object.keys(LEVELS).map(l => `<div><b>${b[l] || 0}</b>${LEVELS[l].name}</div>`).join('')}</div><p>${run ? `You have ${run.n} in a row on ${LEVELS[run.level].name}.` : `You are on ${LEVELS[S.level].name}.`}</p><div class="acts"></div>`,
      [[run ? 'Carry on' : 'Play', () => startPress(run), 1], ['Close', closeSheet]]);
  }
  function startPress(run) {
    closeSheet(); mode = 'press'; set = run ? { ...run } : { n: 0, seed: Math.floor(Math.random() * 1e9), level: S.level }; pressPutt(); moveSnap();
  }
  function pressPutt() {
    S.press.run = { n: set.n, seed: set.seed, level: set.level }; save(); const [what, course] = pressStage(set.n), ft = pressFt(set.n); let p = null; for (let k = 0; !p; k++) p = TR.makePutt((set.seed + set.n * 1009 + k * 7) >>> 0, ft, course ? { course } : {});
    $('menu').hidden = true; $('hud').hidden = false; setPutt(p.green, p.x, p.z, { best: p.best, tip: `${half(ft)} ft to win ${what}.${set.n ? ` ${set.n} in a row.` : ''}` }); moveSnap();
  }
  function pressed(inHole) { // what to say and offer after a pressure putt
    const b = S.press.best, l = set.level, was = b[l] || 0;
    if (inHole) { set.n++; b[l] = Math.max(was, set.n); S.press.run = { n: set.n, seed: set.seed, level: l }; save(); const won = set.n % 5 === 0; return { title: won ? 'You won it!' : '', text: `${won ? `That wins ${pressStage(set.n - 1)[0]}. ` : ''}${set.n} in a row. Next: ${half(pressFt(set.n))} ft${won ? ` to win ${pressStage(set.n)[0]}` : ''}.`, acts: [['Next putt', pressPutt, 1], ['Show the line', showLine]] }; }
    S.press.run = null; save(); const n = set.n;
    return { title: '', text: `${n ? `Your run ends at ${n}.` : 'Over before it began.'} ${set.n && n >= was ? 'That is your best.' : `Your best is ${was}.`}`, acts: [['Start again', () => startPress(null), 1], ...(n ? [['Share', e => send(`True Roll pressure putts, ${LEVELS[l].name}: ${n} in a row. Can you hold your nerve?`, e.target)]] : []), ['Show the line', showLine], ['Menu', home]] };
  }
  // A heartbeat while you stand over it, quicker as the run grows.
  let beat = 0; const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  function heart(dt) {
    const on = mode === 'press' && phase === 'putt', el = $('vig'); if (!on) { if (beat) { beat = 0; el.style.opacity = 0; } return; }
    const gap = Math.max(0.52, 1.05 - set.n * 0.035), was = beat; beat += dt; if (!was || beat >= gap) { beat = was ? beat - gap + 1e-6 : 1e-6; tone(62, 0.13, 0.5, 'sine', 0, 42); tone(54, 0.12, 0.34, 'sine', 0.17, 38); }
    if (!calm) el.style.opacity = Math.min(0.8, 0.3 + set.n * 0.03) * Math.exp(-beat * 4);
  }

  /* ---------- achievements ---------- */
  // Counted from putts in scored rounds and pressure putts, like the stats. Practice and trick shots have their own stars, so repeating one putt cannot farm these.
  const starCount = () => sum(Object.values(S.tricks)), topPress = () => Math.max(0, ...Object.values(S.press.best)), MEDAL = '<svg class="medal" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 1h4l2 7H9zM17 1h-4l-2 7h4z" fill="#c8202b"/><circle cx="12" cy="15" r="7.5" fill="#e0b23c"/><path d="M12 10.5l1.4 2.9 3.1.4-2.3 2.2.6 3.1-2.8-1.5-2.8 1.5.6-3.1-2.3-2.2 3.1-.4z" fill="#fff"/></svg>';
  function tally(ft, holed) { // every counted putt
    const a = S.ach; if (ft < 6) { a.safe = holed ? a.safe + 1 : 0; a.topSafe = Math.max(a.topSafe, a.safe); } if (!holed) return;
    a.putts++; a.feet += ft; a.long = Math.max(a.long, ft); if (ft >= 20) a.bombs++; if (!track) return; if (track.lipped) a.lips++;
    const p = track.path, h = P.green.hole, dx = h.x - P.x, dz = h.z - P.z, l = Math.hypot(dx, dz) || 1; let w = 0; for (const q of p) w = Math.max(w, Math.abs((q[0] - P.x) * dz - (q[1] - P.z) * dx) / l); a.bend = Math.max(a.bend, w / (2 * TR.HOLE_R));
  }
  function greenRun(n) { const a = S.ach; a.run = n === 1 ? a.run + 1 : 0; a.topRun = Math.max(a.topRun, a.run); a.tidy = n < 3 ? a.tidy + 1 : 0; a.topTidy = Math.max(a.topTidy, a.tidy); }
  function greenDone() { // every green finished in a scored round
    const a = S.ach; greenRun(set.n); if (set.level === 'pro') a.pro++; if (set.list.length === 9 && set.i === 8) { a.courses[set.course || 0] = 1; if (set.course === 6) a.night = (a.night || 0) + 1; const t = sum(set.scores); if (!a.nine || t < a.nine) a.nine = t; }
  }
  if (!S.ach) { // the first time: count what is already saved
    S.ach = { putts: 0, feet: 0, long: 0, bombs: 0, safe: 0, topSafe: 0, run: 0, topRun: 0, tidy: 0, topTidy: 0, pro: 0, nine: 0, bend: 0, lips: 0, week: S.cuts ? 2 : 0, courses: {} };
    for (const p of S.putts) tally(p[0], p[1]); for (const n of S.firsts) greenRun(n); S.ach.putts = Math.max(S.ach.putts, S.st.holes);
    for (const [k, v] of Object.entries(S.bests)) { S.ach.courses[+(k.match(/\d+$/) || [0])[0]] = 1; S.ach.nine = Math.min(S.ach.nine || 99, v); }
    for (const x of S.tour ? S.tour.r : []) if (x && x.done >= 9) { S.ach.week = Math.max(S.ach.week, 1); S.ach.courses[TR.tourCourse(S.tour.key)] = 1; }
  }
  // Each has a name, the tiers, how far you are, and the words for a tier. New tiers may be added at the end of a list, but never move the ones there: got keeps how many you have.
  const big = n => n.toLocaleString('en-GB'), A = S.ach, FEATS = {
    putts: ['Rattle it in', [25, 100, 250, 500, 1000], () => A.putts, n => `Hole ${big(n)} putts`],
    feet: ['The long haul', [250, 1000, 2500, 5280, 10560], () => Math.floor(A.feet), n => n === 5280 ? 'Hole a mile of putts, 5,280 ft' : n === 10560 ? 'Hole two miles of putts, 10,560 ft' : `Hole ${big(n)} ft of putts in total`],
    long: ['From downtown', [20, 30, 40, 50, 60], () => Math.floor(A.long), n => `Hole one from ${n} ft or more`],
    bombs: ['Bomber', [5, 25, 100], () => A.bombs, n => `Hole ${n} putts from 20 ft or more`],
    bend: ['Round the bend', [3, 6, 10], () => Math.floor(A.bend), n => `Hole one that swings ${n} cups wide`],
    lips: ['Round the houses', [1, 10], () => A.lips, n => n === 1 ? 'Hole one off the lip' : `Hole ${n} off the lip`],
    run: ['On a roll', [3, 5, 7, 9], () => A.topRun, n => `One putt ${n} greens in a row`],
    safe: ['Safe hands', [10, 25, 50], () => A.topSafe, n => `Hole ${n} in a row from inside 6 ft`],
    tidy: ['Tidy', [18, 36, 90], () => A.topTidy, n => `Play ${n} greens in a row without a three putt`],
    nine: ['Going low', [17, 15, 13], () => A.nine, n => `Finish nine greens in ${n} putts or fewer`, 1],
    press: ['Ice cold', [3, 5, 8, 10, 15], topPress, n => `Hole ${n} pressure putts in a row`],
    greens: ['Regular', [30, 60, 200, 500], () => S.st.holes, n => `Play ${n} greens`],
    days: ['Every day', [3, 7, 30], () => S.topStreak, n => `Play Today's five ${n} days running`],
    pro: ['No help needed', [9, 45, 90], () => A.pro, n => `Play ${n} greens on Pro`],
    courses: ['Well travelled', [3, 6, 7], () => Object.keys(A.courses).length, n => n === 7 ? 'Finish nine greens on all seven courses' : `Finish nine greens on ${n === 3 ? 'three' : 'six'} courses`],
    stars: ['Show off', [10, 15, 40, 80, 126], starCount, n => `Earn ${n} trick shot stars`],
    bowl: ['Pin splitter', [75, 100, 125, 150], () => Math.max(0, ...Object.values(S.bowls)), n => n === 150 ? 'Bowl a perfect 150' : `Score ${n} at bowling`],
    wins: ['Trophy cabinet', [1, 5, 15], () => S.car ? S.car.wins : 0, n => n === 1 ? 'Win a career event' : `Win ${n} career events`],
    tour: ['Moving up', [1, 2, 3, 4], () => S.car ? S.car.titles ? 4 : S.car.tour : 0, n => ['Reach the County tour', 'Reach the National tour', 'Reach the World tour', 'Become world champion'][n - 1]],
    week: ['Weekend warrior', [1, 2, 3], () => Math.max(A.week, S.cuts ? 2 : 0), n => ['Finish a tournament round', 'Make a tournament cut', 'Finish a tournament under par'][n - 1]],
    duel: ['Bragging rights', [1, 5, 20], () => sum(S.duels.map(beaten)), n => n === 1 ? 'Win a head to head' : `Win ${n} head to heads`],
    night: ['Night owl', [1, 3, 10], () => A.night || 0, n => n === 1 ? 'Finish nine greens on the Night course' : `Finish the Night course ${n} times`]
  };
  const FEAT_IDS = Object.keys(FEATS), tiersOf = f => { const [, need, at, , low] = FEATS[f], v = at(); return need.filter(n => low ? v && v <= n : v >= n).length; };
  const featCount = () => sum(FEAT_IDS.map(f => S.got[f] || 0)), featTotal = sum(FEAT_IDS.map(f => FEATS[f][1].length));
  function award() { // anything newly reached: [name, what it was for, gear it earned]
    const out = []; let any = false; for (const f of FEAT_IDS) { const was = S.got[f] || 0, is = tiersOf(f); if (is <= was) continue; any = true; S.got[f] = is; if (!S.gotNew.includes(f)) S.gotNew.push(f); const gear = []; for (let t = was; t < is; t++) for (const [k, x] of gearFor(f, t)) if (!S.owned[itemKey(k, x[0])]) { S.owned[itemKey(k, x[0])] = 1; S.fresh.push(itemKey(k, x[0])); gear.push(gearName(k, x)); } out.push([FEATS[f][0], FEATS[f][3](FEATS[f][1][is - 1]), gear.join(' and ')]); }
    if (any) save(); return out;
  }
  function featSheet() {
    award(); const fresh = S.gotNew.slice(); S.gotNew = []; save();
    const row = f => { const [name, need, at, words, low] = FEATS[f], n = S.got[f] || 0, all = n >= need.length, v = at(), next = need[n], gear = all ? [] : gearFor(f, n), w = all ? 100 : low ? v ? Math.min(100, next / v * 100) : 0 : Math.min(100, v / next * 100);
      return `<div class="ft ${n ? 'on' : ''}"><div class="fm">${MEDAL}<b>${n}/${need.length}</b></div><div><b>${name}${fresh.includes(f) ? '<u>New</u>' : ''}</b><span>${words(all ? need[need.length - 1] : next)}</span><div class="mk"><i style="width:${w}%"></i></div><small>${all ? 'All done' : `${low ? v ? `Best ${v}` : 'Not yet played' : `${big(v)} of ${big(next)}`}${gear.length ? `. Earns: ${gear.map(([k, x]) => gearName(k, x)).join(' and ')}` : ''}`}</small></div></div>`; };
    const order = FEAT_IDS.slice().sort((a, b) => fresh.includes(b) - fresh.includes(a));
    sheet(`<h2>Achievements</h2><p>${featCount()} of ${featTotal} earned. Putts count in scored rounds and pressure putts, not in practice or trick shots.</p>${order.map(row).join('')}<div class="acts"></div>`, [['Close', () => { closeSheet(); menu(); }, 1], ['Locker', locker]]);
  }

  /* ---------- the locker ---------- */
  // Looks only. Each item: id, name, look (see SCENE.look), then the achievement and tier (from 0) that earns it. Once earned it is yours. Never rename an id: they are saved.
  const LOCKER = {
    putter: ['Putters', [
      ['steel', 'Steel blade', [0x9aa4aa, 'blade']],
      ['wide', 'Wide blade', [0x9aa4aa, 'wide'], 'long', 0],
      ['spider', 'Tarantula', [0xa8322c, 'spider', 0x1b1f23], 'putts', 1],
      ['mallet', 'Half mallet', [0x9aa4aa, 'half', 0x6d767c], 'wins', 0],
      ['fang', 'Fang', [0xb4bcc0, 'fang', 0x2b3136], 'long', 1],
      ['twin', 'Twin disc', [0x8b959b, 'twin'], 'feet', 1],
      ['widow', 'Black widow', [0x23282c, 'spider', 0xb3202a, 0x23282c], 'bombs', 1],
      ['arrow', 'Arrowhead', [0xdfe4e6, 'arrow', 0x1f5fbf], 'press', 2],
      ['halo', 'Halo', [0x59646b, 'halo'], 'run', 1],
      ['centre', 'Brass centre shaft', [0xa8842f, 'centre'], 'nine', 1],
      ['copper', 'Copper blade', [0x8a5638, 'blade', 0, 0x8a5638], 'days', 1],
      ['black', 'Blackout', [0x23282c, 'wide', 0, 0x23282c], 'stars', 2],
      ['green', 'Racing green', [0x1f5a3a, 'half', 0xd9c88a], 'duel', 0],
      ['gold', 'Gold fang', [0xa8842f, 'fang', 0x5c430d], 'tour', 1],
      ['hickory', 'Hickory', [0x5b6166, 'iron', 0, 0x8a5a30], 'courses', 1],
      ['croquet', 'Croquet mallet', [0xb98a52, 'croquet', 0xc8202b, 0xb98a52], 'stars', 3],
      ['neon', 'Neon mallet', [0x23282c, 'half', 0x19f0ff, 0xff2d9b, 1], 'night', 2]
    ]],
    ball: ['Balls', [
      ['white', 'White', ['#fff', '#e2e5e8', '#c8202b', '#12331f']],
      ['yellow', 'Yellow', ['#ffe03a', '#ecc81f', '#12331f', '#12331f'], 'stars', 1],
      ['orange', 'Orange', ['#ff8a2b', '#ee7615', '#fff', '#fff'], 'greens', 0],
      ['sky', 'Sky blue', ['#7cc8f5', '#62b5e6', '#fff', '#12331f'], 'days', 0],
      ['pink', 'Pink', ['#ff8fc0', '#f078ae', '#fff', '#7a1746'], 'press', 1],
      ['tennis', 'Tennis', ['#d9f04a', '#c9e035', '#fff', '#d9f04a'], 'putts', 0],
      ['mint', 'Mint', ['#b9f5dd', '#9fe3c8', '#1f5a3a', '#1f5a3a'], 'feet', 0],
      ['cherry', 'Cherry', ['#d3202f', '#b81525', '#fff', '#fff'], 'run', 0],
      ['tiger', 'Tiger', ['#ff9a2e', '#1b1f23', '#1b1f23', '#fff'], 'tidy', 1],
      ['moon', 'Moon', ['#c9ccd1', '#9a9fa6', '#c9ccd1', '#7d828a'], 'long', 2],
      ['eight', 'Eight ball', ['#15181b', '#1d2125', '#15181b', '#fff'], 'bend', 1],
      ['night', 'Night', ['#22282e', '#343c44', '#7cc8f5', '#fff'], 'bowl', 1],
      ['lava', 'Lava', ['#2a1512', '#ff5a1f', '#ff5a1f', '#ffd23e'], 'week', 1],
      ['gold', 'Gold', ['#e0b23c', '#c7982a', '#fff6d8', '#5c430d'], 'tour', 3],
      ['neon', 'Neon', ['#a2f500', '#8adb00', '#ff2d9b', '#15181b', 1], 'night', 0]
    ]],
    trail: ['Trails', [
      ['chalk', 'Chalk', 0xffffff],
      ['ice', 'Ice', 0x8fe3ff, 'stars', 0],
      ['red', 'Red', 0xff5a4a, 'press', 0],
      ['pink', 'Pink', 0xff8fc0, 'safe', 0],
      ['lime', 'Lime', 0xc8ff4a, 'greens', 1],
      ['orange', 'Orange', 0xff9a3c, 'bowl', 2],
      ['fire', 'Fire', 'fire', 'long', 3],
      ['rainbow', 'Rainbow', 'rainbow', 'press', 3],
      ['neon', 'Neon', 'neon', 'night', 1]
    ]],
    flag: ['Flags', [
      ['red', 'Red', 0xd4212c],
      ['white', 'White', 0xffffff, 'lips', 0],
      ['navy', 'Navy', 0x1f3f8f, 'greens', 2],
      ['black', 'Black', 0x1b1f23, 'pro', 0],
      ['gold', 'Gold', 0xe0a81f, 'feet', 3],
      ['check', 'Chequered', 'check', 'week', 2]
    ]],
    grip: ['Grips', [
      ['black', 'Black', 0x1c2024],
      ['tan', 'Tan leather', 0xa8713f, 'courses', 0],
      ['white', 'White', 0xf2f3ee, 'pro', 1],
      ['lime', 'Lime', 0xb6e02c, 'putts', 2],
      ['red', 'Red', 0xc8202b, 'days', 2]
    ]]
  };
  const itemKey = (k, id) => k + '.' + id, has = (k, x) => !x[3] || !!S.owned[itemKey(k, x[0])], kinds = Object.keys(LOCKER), wearing = k => LOCKER[k][1].find(x => x[0] === S.look[k] && has(k, x)) || LOCKER[k][1][0];
  const gearName = (k, x) => x[1] + (k === 'putter' ? /mallet|blade/.test(x[1]) ? '' : ' putter' : x[1].endsWith(k) ? '' : ' ' + k);
  const gearFor = (f, t) => kinds.flatMap(k => LOCKER[k][1].filter(x => x[3] === f && x[4] === t).map(x => [k, x]));
  const dress = () => SCENE.look(Object.fromEntries(kinds.map(k => [k, wearing(k)[2]])));
  function earn() { // gear added later for something already reached
    award(); let n = 0; for (const k of kinds) for (const x of LOCKER[k][1]) if (!has(k, x) && (S.got[x[3]] || 0) > x[4]) { S.owned[itemKey(k, x[0])] = 1; S.fresh.push(itemKey(k, x[0])); n++; } if (n) save();
  }
  const hexOf = v => '#' + v.toString(16).padStart(6, '0');
  function swatch(k, v) {
    if (k === 'ball') return `<i class="sw" style="background:radial-gradient(circle at 34% 30%,#fff9,#fff0 42%),linear-gradient(${v[0]} 44%,${v[2]} 44% 55%,${v[0]} 55%)"></i>`;
    if (k === 'trail') return `<i class="sw tr" style="background:${v === 'rainbow' ? 'linear-gradient(90deg,#ff5a4a,#ffd23e,#58d68d,#5ab8ff,#b58cff)' : v === 'neon' ? 'linear-gradient(90deg,#ff2d9b,#9a5cff,#19f0ff)' : v === 'fire' ? 'linear-gradient(90deg,#ff2a00,#ff9a00,#ffd23e)' : hexOf(v)}"></i>`;
    if (k === 'flag') return `<svg class="sw pt" viewBox="0 0 44 44"><path d="M9 3V43" stroke="#7d857f" stroke-width="2.5"/>${v === 'check' ? Array.from({ length: 24 }, (_, i) => `<path fill="${(i % 6 + (i / 6 | 0)) % 2 ? '#fff' : '#111'}" d="M${10 + i % 6 * 5} ${4 + (i / 6 | 0) * 5}h5v5h-5z"/>`).join('') : `<path d="M10 4H40V24H10z" fill="${hexOf(v)}" stroke="#0003"/>`}</svg>`;
    if (k === 'grip') return `<svg class="sw pt" viewBox="0 0 44 44"><path d="M8 38L14 31" stroke="#9aa4aa" stroke-width="3"/><path d="M14 31L36 6" stroke="#0005" stroke-width="11" stroke-linecap="round"/><path d="M14 31L36 6" stroke="${hexOf(v)}" stroke-width="9" stroke-linecap="round"/><path d="M14 31L36 6" stroke="#0004" stroke-width="9" stroke-dasharray="1 4"/></svg>`;
    const C = { h: hexOf(v[0]), a: hexOf(v[2] || 0x1b1f23), d: '#14171a', w: '#fff' }, d = o => 'M' + o.map(([x, y]) => x.toFixed(1) + ' ' + y.toFixed(1)).join('L') + 'Z'; // the head from above, face at the top
    return `<svg class="sw hd" viewBox="-70 -8 140 ${v[1] === 'croquet' ? 160 : 112}">${SCENE.HEADS[v[1]].parts.map(([m, o, h, , hole]) => `<path fill-rule="evenodd" d="${d(o)}${hole ? d(hole) : ''}" fill="${C[m]}" ${h > 4 ? 'stroke="#0006" stroke-width="1.5"' : ''}/>`).join('')}</svg>`;
  }
  let shelf = 'putter';
  function locker() {
    earn(); const fresh = S.fresh, k = shelf, [name, list] = LOCKER[k], count = q => LOCKER[q][1].filter(x => has(q, x)).length;
    sheet(`<h2>Locker</h2><p>New looks, earned from achievements. They change nothing about how the ball rolls.</p><div class="chips sh">${kinds.map(q => `<button data-s="${q}" aria-checked="${q === k}" role="radio">${LOCKER[q][0]}${fresh.some(f => f.startsWith(q + '.')) ? '<i></i>' : ''}</button>`).join('')}</div><p class="small">${count(k)} of ${list.length} ${name.toLowerCase()} earned</p>
      <div class="lk">${list.map(x => { const mine = has(k, x); return `<button data-i="${x[0]}" ${mine ? '' : 'disabled'} aria-pressed="${wearing(k) === x}">${swatch(k, x[2])}<b>${x[1]}</b><span>${mine ? wearing(k) === x ? 'In use' : fresh.includes(itemKey(k, x[0])) ? 'New' : 'Yours' : FEATS[x[3]][3](FEATS[x[3]][1][x[4]])}</span></button>`; }).join('')}</div><div class="acts"></div>`, [['Close', () => { closeSheet(); menu(); }, 1], ['Achievements', featSheet]]);
    S.fresh = fresh.filter(f => !f.startsWith(k + '.')); save();
    for (const b of $('card').querySelectorAll('[data-s]')) b.onclick = () => { shelf = b.dataset.s; locker(); };
    for (const b of $('card').querySelectorAll('[data-i]')) b.onclick = () => { S.look[k] = b.dataset.i; save(); dress(); for (const o of $('card').querySelectorAll('[data-i]:not([disabled])')) { const on = o === b; o.setAttribute('aria-pressed', on); o.querySelector('span').textContent = on ? 'In use' : 'Yours'; } };
  }

  /* ---------- the leaderboard for Today's five and the tournament (only in the app, which has a server to ask) ---------- */
  const LB = window.APP && window.APP.scores; let sending = null, lbAll = false;
  const uid = () => { if (!/^[a-z0-9]{20}$/.test(S.uid)) { S.uid = [...crypto.getRandomValues(new Uint8Array(20))].map(b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join(''); save(); } return S.uid; };
  // Scores wait here until there is a name and a signal. Returns the server's complaint about a name or group, if any.
  function flush() {
    if (!LB || !S.name || !S.queue.length) return Promise.resolve(''); if (sending) return sending;
    return sending = (async () => { let bad = '';
      try { for (const q of S.queue.slice()) { const r = await fetch(LB + (q.id ? '/duel' : q.r ? '/round' : '/score'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...q, uid: uid(), name: S.name, g: S.grp }) });
        if (r.status === 422) { bad = (await r.json()).error; break; } if (r.ok || r.status === 400) { S.queue = S.queue.filter(x => x !== q); save(); } } } catch (e) { /* no signal: try again later */ }
      sending = null; return bad; })();
  }
  // A new name or group is sent with the latest scores again: the server keeps the first score and updates the rest.
  function resend() { const d = S.daily; if (d && d.done >= 5 && d.level === DAILY && S.sent === d.key && !S.queue.some(q => q.k === d.key)) S.queue.push({ k: d.key, s: d.scores, m: d.scores.reduce((a, _, i) => a + ((d.near || [])[i] ?? 199), 0) });
    const t = S.tour; if (t && t.key === weekend().key) t.r.forEach((x, i) => { if (x && x.sent && !S.queue.some(q => q.k === tourKey(t.key) && q.r === i + 1)) S.queue.push(tourEntry(t.key, x, i + 1)); }); save(); }
  async function lbDraw(el, k, msg = '') {
    if (!el) return; if (!LB) { el.hidden = true; return; } const tour = String(k)[0] === 'T', g = S.grp && !lbAll ? S.grp : '';
    const field = (id, label, val, max, btn) => `<label for="${id}">${label}</label><div class="ask"><input id="${id}" maxlength="${max}" value="${esc(val)}" autocomplete="off" autocapitalize="${id === 'lbGrp' ? 'characters' : 'words'}"><button id="${id}Ok">${btn}</button></div>`;
    el.innerHTML = `<div class="lbh"><b>Leaderboard</b><div class="chips"><button id="lbE" aria-checked="${!g}" role="radio">Everyone</button><button id="lbG" aria-checked="${!!g}" role="radio">${S.grp ? esc(S.grp) : 'My group'}</button></div></div>${msg ? `<p class="bad">${esc(msg)}</p>` : ''}<div id="lbRows"><p>Loading</p></div><div id="lbAsk">${S.name ? '' : field('lbName', 'Add a nickname to join the board. Everyone can see it.', '', 16, 'Join')}</div>`;
    const ask = $('lbAsk'), rows = $('lbRows');
    const wire = () => {
      if ($('lbNameOk')) $('lbNameOk').onclick = async () => { const v = $('lbName').value.trim(), old = S.name; if (!v) return; S.name = v; resend(); const bad = await flush(); if (bad) { S.name = bad === 'name' ? old : S.name; if (bad === 'group') S.grp = ''; save(); } lbDraw(el, k, bad ? `Please pick another ${bad}.` : ''); };
      if ($('lbGrpOk')) $('lbGrpOk').onclick = async () => { const old = S.grp; S.grp = $('lbGrp').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12); lbAll = !S.grp; resend(); const bad = await flush(); if (bad === 'group') { S.grp = old; save(); } lbDraw(el, k, bad ? `Please pick another ${bad}.` : ''); };
      for (const i of ask.querySelectorAll('input')) i.onkeydown = e => { if (e.key === 'Enter') $(i.id + 'Ok').click(); };
      if ($('lbInv')) $('lbInv').onclick = e => send(`Join my True Roll group: ${S.grp}. Same greens for everyone, every day and every weekend.`, e.target, '#g=' + S.grp);
    };
    const edit = () => { ask.innerHTML = field('lbGrp', 'Group code. Pick any word and give it to your friends. Leave it empty for no group.', S.grp, 12, 'Save') + (S.name ? field('lbName', 'Your nickname', S.name, 16, 'Save') : '') + (S.grp ? '<button id="lbInv">Invite friends to this group</button>' : ''); wire(); };
    $('lbE').onclick = () => { lbAll = true; lbDraw(el, k); }; $('lbG').onclick = () => { if (S.grp && lbAll) { lbAll = false; lbDraw(el, k); } else edit(); }; wire();
    try {
      await flush(); const r = await fetch(`${LB}/${tour ? 'tour' : 'board'}?k=${k}&g=${g}&uid=${uid()}`); if (!r.ok) throw 0; const d = await r.json(); if (!rows.isConnected) return;
      if (tour) { rows.innerHTML = tourTable(d, g); return; }
      const line = x => `<tr class="${x.me ? 'me' : ''}"><td>${+x.rank}</td><td>${esc(x.name)}</td><td>${+x.v}</td><td>${x.m < 199 ? (+x.m).toFixed(1) + ' ft' : ''}</td></tr>`;
      rows.innerHTML = d.n ? `<table class="lb"><tr><th></th><th>Player</th><th>Putts</th><th>Left</th></tr>${d.top.map(line).join('')}${d.you && !d.top.some(x => x.me) ? line(d.you) : ''}</table><p class="small">${+d.n} player${d.n === 1 ? '' : 's'}${g ? ' in ' + esc(g) : ''}. Level on putts, the least left by your five first putts wins.</p>` : `<p>No scores yet${g ? ' in ' + esc(g) : ''}. Be the first.</p>`;
    } catch (e) { if (rows.isConnected) rows.innerHTML = '<p>The leaderboard needs a signal. Your score is saved and will be sent next time.</p>'; }
  }
  function tourTable(d, g) {
    if (!d.n) return `<p>No scores yet${g ? ' in ' + esc(g) : ''}. Be the first.</p>`; let split = false;
    const line = x => { const cut = x.out && !split ? '<tr class="cut"><td colspan="6">Missed the cut</td></tr>' : ''; if (x.out) split = true; return `${cut}<tr class="${x.me ? 'me' : ''}"><td>${+x.rank}</td><td>${esc(x.name)}</td>${[0, 1, 2].map(i => `<td>${x.rs[i] == null ? '' : par(+x.rs[i])}</td>`).join('')}<td><b>${par(+x.p)}</b></td></tr>`; };
    return `<table class="lb tour"><tr><th></th><th>Player</th><th>Fri</th><th>Sat</th><th>Sun</th><th>Total</th></tr>${d.top.map(line).join('')}${d.you && !d.top.some(x => x.me) ? line(d.you) : ''}</table><p class="small">${+d.n} player${d.n === 1 ? '' : 's'}${g ? ' in ' + esc(g) : ''}. Level scores are split by how close your first putts finish.</p>`;
  }
  function boardSheet(k = today()) {
    sheet(`<h2>Today's five</h2><div class="chips" role="radiogroup"><button id="lbT" role="radio" aria-checked="${k === today()}">Today</button><button id="lbY" role="radio" aria-checked="${k !== today()}">Yesterday</button></div><div id="lb"></div><div class="acts"></div>`, [['Close', closeSheet]]);
    $('lbT').onclick = () => boardSheet(); $('lbY').onclick = () => boardSheet(yesterday()); lbDraw($('lb'), k);
  }
  $('boardBtn').hidden = !LB; $('boardBtn').onclick = () => boardSheet();
  { const m = /^#g=([A-Za-z0-9]{1,12})$/.exec(location.hash); if (LB && m) { S.grp = m[1].toUpperCase(); resend(); history.replaceState(null, '', location.pathname); } }
  { const m = /^#d=([A-Za-z0-9]{6})$/.exec(location.hash); if (LB && m) { history.replaceState(null, '', location.pathname); setTimeout(() => joinDuel(m[1])); /* once the menu is up */ } }
  addEventListener('online', flush); duelNews();

  // The installed app has a link to send and can open the phone's share menu. Anywhere else the text is copied.
  async function send(text, btn, hash = '') {
    const url = window.APP ? window.APP.url + hash : '';
    if (url && navigator.share) { try { await navigator.share({ text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url ? text + '\n' + url : text); btn.textContent = 'Copied'; } catch (e) { btn.textContent = 'Could not copy'; }
  }
  window.TrueRoll = { sheet, closeSheet, send, onMenu: () => mode === 'menu' && $('sheet').hidden };
  const kindOf = k => TR.TRICKS.map((t, i) => i).filter(i => TR.TRICKS[i].kind === k), starsIn = l => l.reduce((a, i) => a + (S.tricks[i] || 0), 0);
  function trickSheet() {
    sheet(`<h2>Trick shots</h2><div class="tk">${TR.TRICK_KINDS.map(([k, name, note]) => { const l = kindOf(k); return `<button data-k="${k}"><span class="kn"><b>${name}</b><em>${note}</em></span><span class="kc"><u>★</u> ${starsIn(l)} of ${l.length * 3}</span></button>`; }).join('')}</div><div class="acts"></div>`, [['Close', closeSheet]]);
    for (const b of $('card').querySelectorAll('[data-k]')) b.onclick = () => kindSheet(b.dataset.k);
  }
  function pickTrick() { const k = TR.TRICKS[tn].kind; home(); kindSheet(k); } // back to the list this shot came from
  function kindSheet(k) {
    sheet(`<h2>${TR.TRICK_KINDS.find(q => q[0] === k)[1]}</h2><p>One star for doing it, two if it takes three tries or fewer, three for doing it twice running.</p><div class="tk">${kindOf(k).map(i => { const n = S.tricks[i] || 0; return `<button data-i="${i}"><b>${esc(TR.TRICKS[i].name)}</b><span class="st" aria-label="${n} stars"><u>${'★'.repeat(n)}</u>${'★'.repeat(3 - n)}</span></button>`; }).join('')}</div><div class="acts"></div>`, [['All categories', trickSheet, 1], ['Close', closeSheet]]);
    for (const b of $('card').querySelectorAll('[data-i]')) b.onclick = () => startTrick(+b.dataset.i);
  }
  function pracSheet() {
    const chips = (k, a, f) => `<div class="chips" role="radiogroup" data-k="${k}">${a.map(v => `<button role="radio" aria-checked="${S.prac[k] === v[0]}" data-n="${v[0]}">${f(v)}</button>`).join('')}</div>`;
    sheet(`<h2>Practice green</h2><p>Which course?</p>${chips('c', TR.COURSES.map((c, i) => [i, c.name]), v => v[1])}<p>How far?</p>${chips('ft', [[4], [6], [10], [15], [25], [40]], v => v[0] + ' ft')}<p>How quick is the green?</p>${chips('sp', [[0, 'As the course'], [8, 'Slow, 8'], [10, 'Medium, 10'], [12, 'Fast, 12']], v => v[1])}<div class="acts"></div>`, [['Putt', newPractice, 1], ['Close', closeSheet]]);
    for (const g of $('card').querySelectorAll('.chips')) for (const b of g.children) b.onclick = () => { S.prac[g.dataset.k] = +b.dataset.n; save(); for (const c of g.children) c.setAttribute('aria-checked', c === b); };
  }
  /* ---------- the guide ---------- */
  // Small pictures for the guide, drawn in the game's own colours.
  const pic = (inner, label) => `<svg class="pic" viewBox="0 0 320 140" role="img" aria-label="${label}"><rect width="320" height="140" fill="#43954a"/><path d="M0 0H80V140H0zM160 0H240V140H160z" fill="#4b9f50"/>${inner}</svg>`;
  const putterPic = (x, y) => `<g><rect x="${x - 20}" y="${y}" width="40" height="9" rx="2" fill="#dfe5ea" stroke="#59636a"/><path d="M${x} ${y}v9" stroke="#c8202b" stroke-width="2"/></g>`;
  const holePic = (x, y) => `<ellipse cx="${x}" cy="${y}" rx="11" ry="7" fill="#10251a"/><path d="M${x} ${y}V${y - 46}" stroke="#fff" stroke-width="3"/><path d="M${x + 1} ${y - 46}l24 8-24 8z" fill="#d4212c"/>`;
  const GUIDE = [
    () => ['Read the green', pic(['#bfeaff', '#ffe640', '#ff5a3c'].map((c, i) => { const y = 32 + i * 38; return `<path id="gl${i}" d="M10 ${y}Q160 ${y + 6 + i * 5} 310 ${y + 4}" fill="none" stroke="${c}" stroke-width="2.5"/>` + [0, 1, 2, 3].map(k => `<circle r="4.5" fill="#fff"><animateMotion dur="${[14, 6, 2.6][i]}s" begin="-${k * [14, 6, 2.6][i] / 4}s" repeatCount="indefinite" path="M10 ${y}Q160 ${y + 6 + i * 5} 310 ${y + 4}"/></circle>`).join(''); }).join(''), 'Dots rolling slowly along a blue line, faster along a yellow one and fastest along a red one'),
      `<p>The ball drifts downhill, most of all as it slows.</p><ul><li><b>Tap the grass</b> to feel the slope there. You get ${FEELS} looks a putt in a scored round.</li><li><b>Tap Grid</b> to see the whole green. Dots roll downhill, faster where it is steeper. Lines go from blue (nearly flat) to yellow to red (steep).</li><li><b>Drag</b> to walk round.</li></ul>`],
    () => ['Pick your line', pic(`${holePic(250, 62)}<path d="M50 112L236 26" stroke="#fff" stroke-width="3" stroke-dasharray="7 6"/><path id="gc" d="M50 112C140 68 226 26 250 60" fill="none" stroke="#ffd23e" stroke-width="4"/><circle r="8" fill="#fff"><animateMotion dur="3s" repeatCount="indefinite" calcMode="spline" keyTimes="0;.75;1" keyPoints="0;1;1" keySplines=".2 .6 .5 1;0 0 1 1" path="M50 112C140 68 226 26 250 60"/></circle><text x="150" y="40" text-anchor="end">Aim here</text>`, 'A ball starts along a straight line to the high side and curves down into the hole'),
      '<p>Take your stance, drag anywhere to aim, then tap <b>Set the line</b>.</p><p>You choose where the ball <b>starts</b>, not where it finishes. If the green slopes, aim to the high side and let it curl back.</p>'],
    () => { const t = S.stroke === 'true'; return [t ? 'Back and through' : 'Pull and release', pic(`<circle cx="160" cy="46" r="8" fill="#fff"/><g>${putterPic(160, 58)}<circle cx="160" cy="84" r="11" fill="#fff" opacity=".55"/><animateTransform attributeName="transform" type="translate" dur="2.4s" repeatCount="indefinite" keyTimes="0;.15;.6;.72;1" values="0 0;0 0;0 42;0 -4;0 -4" calcMode="spline" keySplines="0 0 1 1;.4 0 .6 1;.5 0 .9 .6;0 0 1 1"/></g>`, 'A putter drawn straight back, then through the ball'),
      t ? '<p>Put a finger anywhere, draw back, then stroke up through the ball in one smooth move.</p><ul><li><b>Slow into the ball</b> and it comes up short.</li><li><b>Jab at it</b> and it runs on.</li><li><b>Swing across it</b> and you push or pull it.</li></ul><p><b>Changed your mind?</b> Let go before you reach the ball, or slide onto the ✕ and let go. It does not count as a putt.</p>' : '<p>Pull back from anywhere on the screen and let go. How far you pull sets the pace. For more feel, switch the stroke to back and through on the menu.</p><p><b>Changed your mind?</b> Slide back up to the ball, or onto the ✕, and let go. It does not count as a putt.</p>']; },
    () => ['How far back?', `<div class="try"><div class="tryt"><b id="tryP"></b><span>backswing</span><b id="tryF"></b><span>of roll</span></div><div class="lane"><i id="tryB"></i></div><div class="chips cues">${CUES.map((c, i) => `<button data-t="${i * 25 + 25}" style="--c:${c}">${i * 25 + 25}%</button>`).join('')}</div></div>`,
      `<p><b>Tap the buttons above</b> to see how far each one goes on a flat, speed ${STANDARD} green.</p><p>Like real putting, power is not an even scale. Going a bit further back sends the ball a lot further.</p><p>As you draw back, the putter flashes and turns that colour when you reach each point.</p>`],
    () => ['Allow for the green', `<div class="spd">${[7, 10, 13].map(sp => { const f = TR.flatRoll(sp, back(20) / 100 * FULL * PACE) / FT; return `<div><span>Speed ${sp}</span><i style="width:${f * 2.1}%"></i><b>${Math.round(f)} ft</b></div>`; }).join('')}</div>`,
      `<p>The same ${back(20)}% backswing on three flat greens. The distances are always for a <b>flat, speed ${STANDARD} green</b>, so the rest is up to you. The speed is under the distance at the top.</p><ul><li><b>Faster green, or downhill:</b> less backswing, more curl.</li><li><b>Slower green, or uphill:</b> more backswing, less curl.</li></ul>
      <table class="sc"><tr>${[5, 10, 20, 30, 40, 60].map(f => `<th>${f} ft</th>`).join('')}</tr><tr>${[5, 10, 20, 30, 40, 60].map(f => `<td>${back(f)}%</td>`).join('')}</tr></table>`],
    () => ['Easy, Normal or Pro', '', `<ul>${Object.values(LEVELS).map(l => `<li><b>${l.name}</b> ${l.note}</li>`).join('')}</ul><p>The grid and the putter's colours are there on all three, and a yellow mark shows your last backswing. Today's five is always on ${LEVELS[DAILY].name}, so everyone gets the same test.</p>`]
  ];
  const back = ft => Math.round(TR.flatStrike(STANDARD, ft * FT) / PACE / FULL * 100);
  // after: what to start once the guide is finished or skipped. at: the page to open on.
  function help(after, at = 0) {
    const go = typeof after === 'function' ? after : null, n = GUIDE.length, [title, art, body] = GUIDE[at](), end = () => { closeSheet(); if (go) go(); };
    sheet(`<div class="gh"><h2>${title}</h2><span>${at + 1} of ${n}</span></div>${art}<div class="gb">${body}</div><div class="acts"></div>`,
      [at < n - 1 ? ['Next', () => help(after, at + 1), 1] : [go ? 'Play' : 'Got it', end, 1], ...(at ? [['Back', () => help(after, at - 1)]] : []), ...(at < n - 1 ? [[go ? 'Skip' : 'Close', end]] : [])]);
    if ($('tryP')) {
      const set = v => { $('tryP').textContent = v + '%'; $('tryF').textContent = Math.round(rolls(v / 100 * FULL)) + ' ft'; $('tryB').style.width = v + '%'; $('tryB').style.background = CUES[v / 25 - 1]; for (const b of $('card').querySelectorAll('[data-t]')) b.setAttribute('aria-checked', +b.dataset.t === v); };
      for (const b of $('card').querySelectorAll('[data-t]')) b.onclick = () => set(+b.dataset.t); set(25);
    }
  }
  function sheet(html, acts) { $('card').innerHTML = html; buttons($('card').querySelector('.acts'), acts); $('sheet').hidden = false; $('sheet').scrollTop = $('card').scrollTop = 0; const f = $('card').querySelector('.acts button'); if (f) f.focus({ preventScroll: true }); }
  function closeSheet() { $('sheet').hidden = true; }

  function home() {
    closeSheet(); mode = 'menu'; phase = 'menu'; $('hud').hidden = true; $('menu').hidden = false; const p = TR.makePutt(4242, 22); P = null; table = TR.newTable({}); SCENE.setTable(table); SCENE.load(p.green); P = { green: p.green, x: p.x, z: p.z, D: 6, base: 0 };
    B = TR.newBall(p.x, p.z); SCENE.placeBall(B, 0); SCENE.pin(true, true); SCENE.setPutter(B, 0, 0, false); menu();
  }
  function menu() {
    const d = S.daily && S.daily.key === today() ? S.daily : null, tot = d ? d.scores.reduce((a, b) => a + b, 0) : 0, stars = Object.values(S.tricks).reduce((a, b) => a + b, 0);
    const dl = d ? (LEVELS[d.level] || LEVELS.normal).name : '';
    for (const b of $('levels').children) b.setAttribute('aria-checked', b.dataset.l === levelKey()); $('lvNote').textContent = level().note;
    $('dailySub').textContent = d ? (d.done >= 5 ? `Done in ${tot}, ${dl}. Back tomorrow` : `Carry on, hole ${Math.min(5, (d.done > d.i ? d.done : d.i) + 1)}, ${dl}`) : S.streak && S.lastDone === yesterday() ? `${S.streak} day streak. Keep it going` : 'Same for everyone, on Normal';
    earn(); const owned = Object.keys(S.owned).length + kinds.length, all = sum(kinds.map(k => LOCKER[k][1].length)), news = S.duels.find(d => d.news), turn = S.duels.find(d => !duelDone(d)), run = S.press.run, top = S.press.best[S.level];
    $('lockSub').textContent = S.fresh.length ? `${S.fresh.length} new` : `${owned} of ${all}`; $('featSub').textContent = S.gotNew.length ? `${S.gotNew.length} new` : `${featCount()} of ${featTotal}`; $('featBtn').classList.toggle('hot', !!S.gotNew.length); $('lockBtn').classList.toggle('hot', !!S.fresh.length);
    $('duelBtn').hidden = !LB; $('duelSub').textContent = news ? `${news.them[news.them.length - 1].name} has played` : turn ? turn.foe && !turn.rd ? `${turn.foe.name} is waiting` : 'Carry on your match' : 'Challenge a friend'; $('duelBtn').classList.toggle('hot', !!news || !!(turn && turn.foe));
    $('pressSub').textContent = run && run.n ? `Carry on: ${run.n} in a row` : top ? `Best: ${top} in a row` : 'This one to win';
    const w = weekend(), t = tourOf(w.key), n = tourNext(t), c = k => TR.COURSES[TR.tourCourse(k)].name;
    $('tourSub').textContent = !w.open ? `From Friday: ${c(w.next)}` : !n ? `Finished on ${par(tourSum(t))}` : n > w.open ? `${par(tourSum(t))}. Round ${n} on ${DAYS[n - 1]}` : t.r[n - 1] ? `Round ${n}, hole ${tourAt(t.r[n - 1])}` : `Round ${n} open, ${c(w.key)}`;
    const k = S.car; if (k) settleEvent(k); $('carSub').textContent = !k ? 'Start on the Club circuit' : over(k) ? `${TOURS[k.tour].name}, season over` : k.rd ? `${TOURS[k.tour].ev[k.ev][0]}, hole ${tourAt(k.rd)}` : `Next: ${TOURS[k.tour].ev[k.ev][0]}`;
    $('nineSub').textContent = S.nine && S.nine.done < 9 ? `Carry on, hole ${Math.min(9, (S.nine.done > S.nine.i ? S.nine.done : S.nine.i) + 1)}, ${(LEVELS[S.nine.level] || LEVELS.normal).name}` : 'Seven courses';
    $('bowlSub').textContent = S.bowl ? `Carry on, frame ${TR.bowlScore(S.bowl.rolls).findIndex(f => !f.over) + 1}, ${LEVELS[S.bowl.level].name}` : S.bowls[S.level] != null ? `Your ${level().name} best: ${S.bowls[S.level]}` : 'Five frames';
    $('trickSub').textContent = `${stars} of ${TR.TRICKS.length * 3} stars`; $('strokeOpt').textContent = S.stroke === 'true' ? 'Stroke: back and through' : 'Stroke: pull and release'; $('soundOpt').textContent = S.sound ? 'Sound on' : 'Sound off';
    $('stats').textContent = S.st.holes ? `${Math.round(S.st.one / S.st.holes * 100)}% one putts` : 'And tips';
  }
  const first = f => () => { wake(); if (!S.seen) { S.seen = 1; save(); help(f); } else f(); };
  $('dailyBtn').onclick = first(startDaily); $('tourBtn').onclick = first(tourSheet); $('carBtn').onclick = first(careerSheet); $('duelBtn').onclick = () => { wake(); duelSheet(); }; $('pressBtn').onclick = first(pressSheet); $('lockBtn').onclick = () => { shelf = (S.fresh[0] || 'putter.').split('.')[0]; locker(); }; $('featBtn').onclick = featSheet; $('statBtn').onclick = () => statsSheet(); $('nineBtn').onclick = first(nineSheet); $('trickBtn').onclick = first(trickSheet); $('pracBtn').onclick = first(pracSheet); $('bowlBtn').onclick = first(() => startBowl(false));
  $('levels').onclick = e => { const l = e.target.dataset.l; if (l) { S.level = l; save(); menu(); } };
  $('strokeOpt').onclick = () => { S.stroke = S.stroke === 'true' ? 'simple' : 'true'; save(); menu(); }; $('soundOpt').onclick = () => { S.sound = S.sound ? 0 : 1; save(); wake(); menu(); };
  // The ? button opens the guide at the step you are on.
  $('howOpt').onclick = () => help(); $('helpBtn').onclick = () => help(null, phase === 'putt' ? (aiming ? 1 : 3) : 0); $('homeBtn').onclick = () => mode === 'trick' ? pickTrick() : home(); $('toPutt').onclick = $('toAim').onclick = () => enterPutt(); $('toStroke').onclick = () => enterPutt('stroke'); $('toRead').onclick = () => enterRead('ball');
  const flipGrid = () => { grid = !grid; drawGrid(true); if (grid) say('Dots roll downhill. The faster they go, the steeper it is.'); };
  $('gridBtn2').onclick = flipGrid;
  $('views').onclick = e => { const v = e.target.dataset.v; if (v === 'grid') flipGrid(); else if (v) viewFrom(v); };

  /* ---------- fingers, mouse, keys ---------- */
  const pts = new Map();
  view.addEventListener('pointerdown', e => {
    wake(); try { view.setPointerCapture(e.pointerId); } catch (x) { /* synthetic pointer */ } pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (phase === 'putt' && pts.size === 1) { if (aiming) g0 = { t: 'aim', x: e.clientX, id: e.pointerId }; else beginStroke(e.clientX, e.clientY, e.timeStamp, e.pointerId); }
    else if ((phase === 'read' || phase === 'line') && orbit) g0 = { t: 'orbit', x: e.clientX, y: e.clientY, moved: 0, pin: pts.size > 1 ? gap() : 0 };
  });
  const gap = () => { const [a, b] = [...pts.values()]; return Math.hypot(a[0] - b[0], a[1] - b[1]); };
  view.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (stroke) { if (e.pointerId !== stroke.id) return; const l = e.getCoalescedEvents ? e.getCoalescedEvents() : []; for (const c of l.length ? l : [e]) if (stroke) moveStroke(c.clientX, c.clientY, c.timeStamp); return; }
    if (!g0) return;
    if (g0.t === 'aim') { if (e.pointerId !== g0.id) return; aimAt(aim - (e.clientX - g0.x) * AIM * (table.balls.length ? 0.6 : 1)); g0.x = e.clientX; }
    else if (pts.size > 1) { const k = gap(); if (g0.pin) orbit.d = clamp(orbit.d * g0.pin / k, 1.4, 24); g0.pin = k; g0.moved = 99; }
    else { const dx = e.clientX - g0.x, dy = e.clientY - g0.y; g0.moved += Math.abs(dx) + Math.abs(dy); if (g0.moved > 7) { orbit.a -= dx * 0.006; orbit.h = clamp(orbit.h + dy * 0.012 * (1 + orbit.h * 0.4), 0.3, 11); for (const b of $('views').children) if (b.dataset.v !== 'grid') b.setAttribute('aria-pressed', false); } g0.x = e.clientX; g0.y = e.clientY; }
  });
  const up = e => { if (!pts.delete(e.pointerId)) return; if (stroke) { if (e.pointerId === stroke.id) endStroke(e.type !== 'pointerup'); } else if (g0 && g0.t === 'orbit' && g0.moved <= 7 && phase === 'read' && e.type === 'pointerup' && !pts.size) feelAt(e.clientX, e.clientY); if (g0) { g0.pin = 0; if (pts.size) [g0.id, [g0.x, g0.y]] = [...pts][0]; else g0 = null; } };
  view.addEventListener('pointerup', up); view.addEventListener('pointercancel', up);
  // Leaving the app or losing the window part way through a stroke cancels it too.
  const dropStroke = () => { pts.clear(); g0 = null; if (hold) { hold = 0; SCENE.setPutter(B, aim, 0, true); cue(0); gauge(); } endStroke(true); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) dropStroke(); }); addEventListener('blur', dropStroke);
  view.addEventListener('wheel', e => { if ((phase === 'read' || phase === 'line') && orbit) orbit.d = clamp(orbit.d * (1 + e.deltaY * 0.001), 1.4, 24); }, { passive: true });
  addEventListener('keydown', e => {
    if (!$('sheet').hidden) { if (e.key === 'Escape' && mode !== 'daily' && mode !== 'nine') closeSheet(); return; } if (phase !== 'putt' || e.target.tagName === 'BUTTON' && e.key === ' ') return;
    if (aiming && e.key === 'Enter' && e.target.tagName !== 'BUTTON') { enterPutt('stroke'); return; }
    if (!aiming && e.key === 'Escape') { if (hold || stroke) { dropStroke(); say('Cancelled. Your line is still set.'); } else enterPutt(); return; }
    if (aiming && e.key === 'ArrowLeft') aimAt(aim + (e.shiftKey ? 0.02 : 0.003)); if (aiming && e.key === 'ArrowRight') aimAt(aim - (e.shiftKey ? 0.02 : 0.003));
    if (e.key === ' ' && !aiming && !hold && !stroke) { e.preventDefault(); wake(); hold = 1; } });
  addEventListener('keyup', e => { if (e.key === ' ' && hold) { const p = hold; hold = 0; if (phase === 'putt' && p > 9) putt(p, 1, 0); } });

  /* ---------- every frame ---------- */
  let last = 0;
  function frame(ms) {
    const dt = Math.min(0.1, (ms - last) / 1000 || 0.016); last = ms; now += dt;
    if (hold && phase === 'putt') { hold = Math.min(330, hold + dt * 110); SCENE.setPutter(B, aim, hold * 0.0028, true); cue(hold); stroke = { pull: hold }; gauge(); stroke = null; }
    if (phase === 'menu') camOrbit({ x: P.green.hole.x, z: P.green.hole.z, a: now * 0.06, d: portrait() ? 9 : 5.2, h: portrait() ? 2 : 1.5, up: portrait() ? -2.1 : 0.4 });
    else if (phase === 'read' || phase === 'line') camOrbit(orbit); else if (phase === 'putt') camPutt(); else { if (phase === 'roll') roll(dt); if (phase !== 'putt') camRoll(); }
    rollGhost(dt); heart(dt); moveCam(dt); SCENE.render(dt);
    if (fx && !$('feel').hidden) { const p = SCENE.project(fx.x, fx.z, 0.1); $('feel').style.transform = `translate3d(${Math.round(clamp(p.x, 70, SCENE.size()[0] - 70))}px,${Math.round(p.y)}px,0) translate(-50%,-135%)`; }
    if (phase === 'putt') { const y = ballY(); $('gauge').style.top = y + 'px'; $('aimText').style.top = y + 26 + 'px'; }
    requestAnimationFrame(frame);
  }
  document.querySelector('h1').querySelectorAll('span').forEach(s => { s.innerHTML = [...s.textContent].map(c => `<i>${c}</i>`).join(''); });
  dress(); home(); camOrbit({ x: P.green.hole.x, z: P.green.hole.z, a: 0, d: 5.2, h: 1.5 }); moveCam(0, true); requestAnimationFrame(frame);
}

/* True Roll: everything that is drawn. Heights are exaggerated by VE so that a 2% slope can be seen on a phone. */
const VE = 2.1;
const SCENE = (() => {
  const T = THREE, canvas = document.getElementById('view');
  const R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(50, 1, 0.05, 400);
  let W = 1, H = 1, green = null, t = 0;
  // three times of day: sun direction, sun and shade tint, sky
  const LOOKS = [
    { sun: [-0.72, 0.42, 0.55], lit: 0xfff4d6, top: 0x3f8fd0, low: 0xd5ebf2, grass: 0x4f9a3c, rough: 0x3a7431 },
    { sun: [0.8, 0.3, -0.52], lit: 0xffdca0, top: 0x5a8fc4, low: 0xffe3b5, grass: 0x5b9a37, rough: 0x4a7030 },
    { sun: [0.35, 0.5, 0.79], lit: 0xffffff, top: 0x2f7fc6, low: 0xc6e4f3, grass: 0x43954a, rough: 0x2f6f3b }
  ];
  const col = h => new T.Color(h), gh = (x, z) => green ? TR.height(green, x, z) * VE : 0;

  /* ---------- ground ---------- */
  const U = {
    sun: { value: new T.Vector3() }, lit: { value: col(0xffffff) }, fogC: { value: col(0xffffff) }, grass: { value: col(0) }, rough: { value: col(0) },
    base: { value: 10 }, sh: { value: [new T.Vector3(), new T.Vector3(), new T.Vector3()] }, sand: { value: [new T.Vector3(), new T.Vector3()] },
    hole: { value: new T.Vector2() }, ball: { value: new T.Vector3() }, pole: { value: 1 }, mow: { value: new T.Vector2(1, 0) }, grid: { value: 0 }, gdir: { value: new T.Vector2(0, 1) }, feet: { value: new T.Vector3(0, 0, 0) }
  };
  const N = 230, geo = new T.BufferGeometry(), pos = new Float32Array((N + 1) ** 2 * 3), gr = new Float32Array((N + 1) ** 2 * 2), idx = [];
  const spread = u => 13 * u + 72 * Math.pow(u, 5);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1; idx.push(a, c, b, b, c, c + 1); }
  geo.setIndex(idx); geo.setAttribute('position', new T.BufferAttribute(pos, 3)); geo.setAttribute('sl', new T.BufferAttribute(gr, 2));
  const ground = new T.Mesh(geo, new T.ShaderMaterial({
    uniforms: U, extensions: { derivatives: true }, side: T.DoubleSide,
    vertexShader: `attribute vec2 sl; varying vec3 p; varying vec2 s; varying float dist;
      void main(){ p=position; s=sl; vec4 m=modelViewMatrix*vec4(position,1.); dist=-m.z; gl_Position=projectionMatrix*m; }`,
    fragmentShader: `precision highp float;
      varying vec3 p; varying vec2 s; varying float dist;
      uniform vec3 sun,lit,fogC,grass,rough,ball,feet; uniform float base,pole,grid; uniform vec3 sh[3]; uniform vec3 sand[2]; uniform vec2 hole,mow,gdir;
      float hash(vec2 q){ q=fract(q*vec2(123.34,456.21)); q+=dot(q,q+45.32); return fract(q.x*q.y); }
      float ns(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      float band(float x,float w){ float a=abs(fract(x)-.5)-.25; return smoothstep(-w,w,a); }
      float cap(vec2 q,vec2 a,vec2 d,float len,float r,float soft){ vec2 v=q-a; float k=clamp(dot(v,d),0.,len); return 1.-smoothstep(r-soft,r+soft,length(v-d*k)); }
      void main(){
        vec2 q=p.xz; float hd=length(q-hole); if(hd<${TR.HOLE_R}) discard;
        float px=max(length(fwidth(q)),1e-4);
        float th=atan(q.y,q.x),k=1.; for(int i=0;i<3;i++) k+=sh[i].y*cos(sh[i].x*th+sh[i].z);
        float e=length(q)-base*k;
        float fine=mix(ns(q*170.),.5,clamp(px*90.,0.,1.)), mid=mix(ns(q*26.),.5,clamp(px*14.,0.,1.)), big=ns(q*.55);
        // putting surface: mown in two directions
        float w1=clamp(px/1.1,.02,.5), a=band(dot(q,mow)/1.1,w1), b=band(dot(q,vec2(-mow.y,mow.x))/1.1,w1);
        vec3 c=grass*(1.02+.055*(a-.5)+.055*(b-.5)+.2*(fine-.5)+.05*(mid-.5)+.05*(big-.5));
        // fringe, then rough
        float ft=smoothstep(-.03,.03,e), rt=smoothstep(.72,.88,e+.06*(mid-.5));
        c=mix(c,grass*(.84+.3*(fine-.5)+.16*(mid-.5)),ft);
        c=mix(c,rough*(.92+.55*(fine-.5)+.5*(mid-.5)+.32*(big-.5)+.14*(band(dot(q,mow)/5.,clamp(px/5.,.02,.5))-.5)),rt);
        for(int i=0;i<2;i++){ if(sand[i].z>0.){ float d=length(q-sand[i].xy)-sand[i].z+.35*(ns(q*1.1)-.5);
          c=mix(c,rough*.62,1.-smoothstep(.0,.16,d)); c=mix(c,vec3(.93,.85,.66)*(1.+.12*(fine-.5)+.06*sin((q.x+q.y)*18.)*(1.-clamp(px*9.,0.,1.))),1.-smoothstep(-.09,-.05,d)); } }
        // low sun across an exaggerated surface shows the shape of the ground
        float kx=${(VE * 2.5).toFixed(2)}*mix(1.,.45,rt); vec3 n=normalize(vec3(-s.x*kx,1.,-s.y*kx));
        float dif=max(dot(n,sun),0.)/sun.y; dif=dif<.7?.7*(.45+.55*dif/.7):dif; dif=min(dif,1.45);
        vec2 sd=-normalize(sun.xz); float ta=length(sun.xz)/sun.y, shade=0.;
        if(ball.z>.5){ shade=max(shade,.75*cap(q,ball.xy,sd,.03*ta,.019,.006+px)); shade=max(shade,.5*(1.-smoothstep(.006,.034,length(q-ball.xy)))); }
        shade=max(shade,pole*.45*cap(q,hole,sd,2.1*ta,.008,.006+px)*min(1.,.016/(px+.008)));
        c*=mix(vec3(.60,.70,.78),lit,.0)*.42+lit*.6*pow(dif,1.15)*(1.-shade);
        // the edge of the cup
        c=mix(c,vec3(.93),(1.-smoothstep(.0,.0045+px*.6,hd-${TR.HOLE_R}))*.6);
        if(feet.z>0.){ float r=length(q-feet.xy); c=mix(c,vec3(1.,.85,.25),.8*feet.z*(1.-smoothstep(.012+px,.02+px*2.,abs(r-.32)))); }
        if(grid>0. && e<0.){ vec2 g=vec2(dot(q-hole,gdir),dot(q-hole,vec2(-gdir.y,gdir.x)))/.6; vec2 f=abs(fract(g-.5)-.5)/max(fwidth(g),vec2(1e-4));
          float l=1.-min(min(f.x,f.y)/1.2,1.), st=length(s); vec3 gc=mix(vec3(.75,.92,1.),vec3(1.,.9,.25),smoothstep(.008,.026,st)); gc=mix(gc,vec3(1.,.32,.2),smoothstep(.03,.055,st));
          c=mix(c,gc,l*grid*.75*(1.-smoothstep(14.,30.,dist))); }
        c=mix(c,fogC,smoothstep(20.,95.,dist)*.6);
        gl_FragColor=vec4(c,1.);
      }` }));
  ground.frustumCulled = false; scene.add(ground);

  /* ---------- sky ---------- */
  const SU = { top: { value: col(0) }, low: { value: col(0) }, sun: U.sun, lit: U.lit };
  const sky = new T.Mesh(new T.SphereGeometry(300, 24, 16), new T.ShaderMaterial({
    uniforms: SU, side: T.BackSide, depthWrite: false,
    vertexShader: `varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `precision highp float; varying vec3 d; uniform vec3 top,low,sun,lit;
      float hash(vec2 q){ q=fract(q*vec2(123.34,456.21)); q+=dot(q,q+45.32); return fract(q.x*q.y); }
      float ns(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec3 n=normalize(d); float y=max(n.y,0.); vec3 c=mix(low,top,pow(min(y*2.1,1.),.6));
        vec2 u=n.xz/(y+.16)*1.7; float f=ns(u)*.55+ns(u*2.3)*.28+ns(u*5.1)*.17; c=mix(c,vec3(1.),smoothstep(.52,.8,f)*.8*smoothstep(.02,.2,y));
        c+=lit*.35*pow(max(dot(n,sun),0.),24.); gl_FragColor=vec4(c,1.); }` }));
  sky.renderOrder = -1; scene.add(sky);

  /* ---------- lights, trees ---------- */
  const sunL = new T.DirectionalLight(0xffffff, 0.95), hemi = new T.HemisphereLight(0xdfefff, 0x4a6a3a, 0.62); scene.add(sunL, hemi);
  const NT = 170, blob = new T.SphereGeometry(1, 14, 10), bp = blob.attributes.position;
  for (let i = 0; i < bp.count; i++) { const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), k = 1 + 0.13 * Math.sin(x * 6 + y * 5) * Math.cos(z * 6 + y * 4); bp.setXYZ(i, x * k, y * k, z * k); }
  blob.computeVertexNormals();
  const leaves = new T.InstancedMesh(blob, new T.MeshLambertMaterial({}), NT * 3), trunks = new T.InstancedMesh(new T.CylinderGeometry(0.16, 0.26, 1, 6), new T.MeshLambertMaterial({ color: 0x5b4330 }), NT);
  leaves.frustumCulled = trunks.frustumCulled = false; scene.add(leaves, trunks);
  function plant(g) {
    const r = TR.rng(g.seed + 99), m = new T.Matrix4(), q = new T.Quaternion(), c = new T.Color(); let n = 0;
    const tones = [0x2f6b34, 0x3d7d38, 0x275c36, 0x5a8a35, 0x1f5133];
    for (let i = 0; i < NT; i++) {
      const a = r() * 6.283, d = 33 + Math.pow(r(), 0.8) * 42, x = Math.cos(a) * d, z = Math.sin(a) * d, s = 1.3 + r() * 1.5, y = gh(x, z), tall = r() < 0.35;
      m.compose(new T.Vector3(x, y + s * 0.5, z), q, new T.Vector3(1, s * 1.6, 1)); trunks.setMatrixAt(i, m);
      c.set(tones[Math.floor(r() * 5)]);
      for (let k = 0; k < 3; k++) {
        const o = tall ? [0, s * (1 + k * 0.85), 0] : [(r() - 0.5) * s * 1.3, s * (1.25 + r() * 0.8), (r() - 0.5) * s * 1.3], w = tall ? s * (0.85 - k * 0.22) : s * (0.75 + r() * 0.35);
        q.setFromEuler(new T.Euler(0, r() * 6, 0)); m.compose(new T.Vector3(x + o[0], y + o[1], z + o[2]), q, new T.Vector3(w, tall ? w * 1.15 : w * 0.85, w)); leaves.setMatrixAt(n, m);
        leaves.setColorAt(n++, c.clone().offsetHSL(0, 0, (r() - 0.5) * 0.05)); q.identity();
      }
    }
    leaves.instanceMatrix.needsUpdate = trunks.instanceMatrix.needsUpdate = leaves.instanceColor.needsUpdate = true;
  }

  /* ---------- ball, cup, flag, putter ---------- */
  const bc = document.createElement('canvas'); bc.width = 256; bc.height = 128;
  { const x = bc.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 256, 128); x.fillStyle = '#e2e5e8';
    for (let j = 0; j < 11; j++) for (let i = 0; i < 22; i++) { x.beginPath(); x.arc(i * 11.64 + (j % 2) * 5.8, j * 12 + 5, 3.1, 0, 7); x.fill(); }
    x.fillStyle = '#c8202b'; x.fillRect(0, 60, 256, 8); x.fillStyle = '#12331f'; x.fillRect(36, 40, 16, 12); x.fillRect(166, 76, 16, 12); }
  const ballM = new T.Mesh(new T.SphereGeometry(TR.BALL_R, 28, 20), new T.MeshLambertMaterial({ map: new T.CanvasTexture(bc), emissive: 0x6c7072 })); scene.add(ballM);
  const cup = new T.Group(), D = 0.1 * 1.0;
  const cyl = (top, bot, c) => { const m = new T.Mesh(new T.CylinderGeometry(TR.HOLE_R, TR.HOLE_R, top - bot, 40, 1, true), new T.MeshBasicMaterial({ color: c, side: T.BackSide })); m.position.y = (top + bot) / 2; return m; };
  const floor = new T.Mesh(new T.CircleGeometry(TR.HOLE_R, 32), new T.MeshBasicMaterial({ color: 0x20261f })); floor.rotation.x = -Math.PI / 2; floor.position.y = -D - 0.01;
  cup.add(cyl(0.002, -0.022, 0x31411f), cyl(-0.022, -0.05, 0xf2f3ee), cyl(-0.05, -D - 0.01, 0xa9aea6), floor); scene.add(cup);
  const flag = new T.Group(), pole = new T.Mesh(new T.CylinderGeometry(0.009, 0.009, 2.2, 8), new T.MeshLambertMaterial({ color: 0xffffff, emissive: 0x777755, transparent: true }));
  pole.position.y = 1.0; const cloth = new T.Mesh(new T.PlaneGeometry(0.5, 0.34, 10, 4), new T.MeshLambertMaterial({ color: 0xd4212c, emissive: 0x5a0a10, side: T.DoubleSide, transparent: true }));
  cloth.position.y = 1.9; flag.add(pole, cloth); scene.add(flag);
  const cp = cloth.geometry.attributes.position, cp0 = Array.from(cp.array);
  const putter = new T.Group(), steel = new T.MeshPhongMaterial({ color: 0x9aa4aa, shininess: 80, specular: 0xffffff });
  { const box = (w, h, d, m, x, y, z) => { const b = new T.Mesh(new T.BoxGeometry(w, h, d), m); b.position.set(x, y, z); putter.add(b); return b; };
    box(0.118, 0.026, 0.012, steel, 0, 0.017, 0); box(0.118, 0.012, 0.03, steel, 0, 0.01, -0.02); box(0.004, 0.0126, 0.03, new T.MeshBasicMaterial({ color: 0xffffff }), 0, 0.0105, -0.02);
    const sh = new T.Mesh(new T.CylinderGeometry(0.0055, 0.0045, 0.86, 8), steel); sh.position.set(0.19, 0.44, -0.012); sh.rotation.z = -0.35; putter.add(sh);
    const gp = new T.Mesh(new T.CylinderGeometry(0.014, 0.011, 0.26, 8), new T.MeshLambertMaterial({ color: 0x1c2024 })); gp.position.set(0.355, 0.9, -0.012); gp.rotation.z = -0.35; putter.add(gp); }
  putter.visible = false; scene.add(putter);

  /* ---------- lines on the grass ---------- */
  function ribbon(color, op) {
    const g = new T.BufferGeometry(), n = 700; g.setAttribute('position', new T.BufferAttribute(new Float32Array(n * 6), 3)); g.setAttribute('al', new T.BufferAttribute(new Float32Array(n * 2), 1));
    const ix = []; for (let i = 0; i < n - 1; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); g.setIndex(ix);
    const m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { c: { value: col(color) }, o: { value: op } },
      vertexShader: 'attribute float al; varying float a; void main(){ a=al; vec4 m=modelViewMatrix*vec4(position,1.); m.xyz*=.9985; gl_Position=projectionMatrix*m; }', fragmentShader: 'varying float a; uniform vec3 c; uniform float o; void main(){ gl_FragColor=vec4(c,a*o); }' }));
    m.frustumCulled = false; m.visible = false; scene.add(m);
    m.set = (pts, w, fade) => { // fade(i, n) gives the opacity along the line
      const P = g.attributes.position.array, A = g.attributes.al.array, c = Math.min(pts.length, n);
      for (let i = 0; i < c; i++) {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(c - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l * w, nz = (b[0] - a[0]) / l * w;
        for (let s = 0; s < 2; s++) { const x = pts[i][0] + (s ? nx : -nx), z = pts[i][1] + (s ? nz : -nz), k = i * 6 + s * 3; P[k] = x; P[k + 1] = gh(x, z) + 0.006; P[k + 2] = z; A[i * 2 + s] = fade ? fade(i, c) : 1; }
      }
      g.setDrawRange(0, Math.max(0, c - 1) * 6); g.attributes.position.needsUpdate = g.attributes.al.needsUpdate = true; m.visible = c > 1;
    };
    return m;
  }
  const aimR = ribbon(0xffffff, 0.95), traceR = ribbon(0xffffff, 0.8), idealR = ribbon(0xffd23e, 0.95), lastR = ribbon(0xcfe9ff, 0.5), potR = ribbon(0xff5a4a, 0.95), slopeR = ribbon(0xffd23e, 1);

  /* ---------- beads that run downhill along the grid ---------- */
  const NB = 1500, bg = new T.BufferGeometry(), bpA = new Float32Array(NB * 3); bg.setAttribute('position', new T.BufferAttribute(bpA, 3));
  const dot = document.createElement('canvas'); dot.width = dot.height = 32; { const x = dot.getContext('2d'); x.fillStyle = '#fff'; x.beginPath(); x.arc(16, 16, 15, 0, 7); x.fill(); }
  const beads = new T.Points(bg, new T.PointsMaterial({ color: 0xffffff, size: 0.045, sizeAttenuation: true, map: new T.CanvasTexture(dot), alphaTest: 0.5 })); beads.frustumCulled = false; beads.visible = false; scene.add(beads); let segs = [];
  function setGrid(on, dir) {
    U.grid.value = on ? 1 : 0; beads.visible = on; if (!on) return;
    U.gdir.value.set(dir[0], dir[1]); segs = []; const C = 0.6, h = green.hole, n = [], g = [0, 0];
    for (let i = -22; i <= 22; i++) for (let j = -22; j <= 22; j++) for (let k = 0; k < 2; k++) {
      const u = (i + (k ? 0 : 0.5)) * C, v = (j + (k ? 0.5 : 0)) * C, x = h.x + u * dir[0] - v * dir[1], z = h.z + u * dir[1] + v * dir[0];
      if (TR.edge(green, x, z) > -0.3) continue;
      const dx = k ? -dir[1] : dir[0], dz = k ? dir[0] : dir[1]; TR.grad(green, x, z, g); n.push([x, z, dx, dz, -(g[0] * dx + g[1] * dz) * 9, Math.hypot(x - h.x, z - h.z)]);
    }
    segs = n.sort((a, b) => a[5] - b[5]).slice(0, NB); bg.setDrawRange(0, segs.length);
  }

  /* ---------- pegs, mugs, boards ---------- */
  const props = new T.Group(); scene.add(props);
  function buildProps(g) {
    while (props.children.length) props.remove(props.children[0]);
    for (const w of g.walls) {
      const y = gh((w.x1 + w.x2) / 2, (w.z1 + w.z2) / 2);
      if (w.kind === 'board') {
        const l = Math.hypot(w.x2 - w.x1, w.z2 - w.z1), m = new T.Mesh(new T.BoxGeometry(l + w.r * 2, 0.16, w.r * 2), new T.MeshLambertMaterial({ color: 0x8a5a33 }));
        m.position.set((w.x1 + w.x2) / 2, y + 0.06, (w.z1 + w.z2) / 2); m.rotation.y = -Math.atan2(w.z2 - w.z1, w.x2 - w.x1); props.add(m);
      } else if (w.kind === 'mug') {
        const m = new T.Mesh(new T.CylinderGeometry(w.r, w.r * 0.92, 0.11, 24), new T.MeshLambertMaterial({ color: 0xf4f4f0 })); m.position.set(w.x1, y + 0.055, w.z1);
        const tea = new T.Mesh(new T.CircleGeometry(w.r * 0.88, 24), new T.MeshBasicMaterial({ color: 0x8c5a2b })); tea.rotation.x = -Math.PI / 2; tea.position.set(w.x1, y + 0.1105, w.z1);
        const band = new T.Mesh(new T.CylinderGeometry(w.r * 0.99, w.r * 0.96, 0.03, 24, 1, true), new T.MeshLambertMaterial({ color: 0xc8202b })); band.position.set(w.x1, y + 0.06, w.z1);
        const han = new T.Mesh(new T.TorusGeometry(0.03, 0.007, 8, 16), m.material); han.position.set(w.x1 + w.r + 0.012, y + 0.055, w.z1); props.add(m, tea, band, han);
      } else {
        const m = new T.Mesh(new T.CylinderGeometry(0.009, 0.004, 0.07, 10), new T.MeshLambertMaterial({ color: 0xff7a1a, emissive: 0x7a2c00 })); m.position.set(w.x1, y + 0.03, w.z1); props.add(m);
      }
    }
  }

  /* ---------- other balls, and bowling pins ---------- */
  const table = new T.Group(); scene.add(table); let kit = [];
  const sc = document.createElement('canvas'); sc.width = 128; sc.height = 32; // a soft shadow that starts at the foot and fades along the ground
  { const x = sc.getContext('2d'), g = x.createLinearGradient(0, 0, 128, 0); g.addColorStop(0, 'rgba(8,24,10,.62)'); g.addColorStop(0.35, 'rgba(8,24,10,.5)'); g.addColorStop(1, 'rgba(8,24,10,0)'); x.filter = 'blur(2px)'; x.fillStyle = g; x.beginPath(); x.arc(16, 16, 11, 1.571, 4.713); x.lineTo(126, 8); x.lineTo(126, 24); x.fill(); }
  const shadeM = new T.MeshBasicMaterial({ map: new T.CanvasTexture(sc), transparent: true, depthWrite: false }), shadeG = new T.PlaneGeometry(1, 1); shadeG.rotateX(-Math.PI / 2); shadeG.translate(0.375, 0, 0);
  const pc = document.createElement('canvas'); pc.width = 8; pc.height = 256; // white with two red bands at the neck
  { const x = pc.getContext('2d'); x.fillStyle = '#fbfaf4'; x.fillRect(0, 0, 8, 256); x.fillStyle = '#c8202b'; x.fillRect(0, 74, 8, 11); x.fillRect(0, 93, 8, 11); }
  const pinG = new T.LatheGeometry([[0, 0], [0.45, 0], [0.62, 0.06], [0.88, 0.2], [1, 0.32], [0.9, 0.45], [0.62, 0.58], [0.42, 0.68], [0.39, 0.74], [0.48, 0.83], [0.53, 0.9], [0.44, 0.96], [0.24, 0.99], [0, 1]].map(q => new T.Vector2(q[0] * TR.PIN.r, q[1] * TR.PIN.h)), 20);
  { const u = pinG.attributes.uv, q = pinG.attributes.position; for (let i = 0; i < u.count; i++) u.setY(i, q.getY(i) / TR.PIN.h); }
  const pinM = new T.MeshLambertMaterial({ map: new T.CanvasTexture(pc), emissive: 0x55574f }), ballG = new T.SphereGeometry(TR.BALL_R, 28, 20);
  function setTable(k) {
    while (table.children.length) table.remove(table.children[0]); kit = []; potR.visible = false;
    for (const o of k.balls) kit.push({ o, m: new T.Mesh(ballG, new T.MeshLambertMaterial({ color: o.c, emissive: new T.Color(o.c).multiplyScalar(0.3) })), len: TR.BALL_R * 2 });
    for (const o of k.pins) kit.push({ o, pin: 1, m: new T.Mesh(pinG, pinM), len: TR.PIN.h });
    for (const e of kit) { e.s = new T.Mesh(shadeG, shadeM); table.add(e.m, e.s); } drawTable(0);
  }
  const lean = new T.Vector3();
  function drawTable(dt) {
    const sx = -U.sun.value.x, sz = -U.sun.value.z, l = Math.hypot(sx, sz), ta = Math.min(2.2, l / U.sun.value.y);
    for (const { o, m, s, pin, len } of kit) {
      const y = gh(o.x, o.z), sunk = !pin && (o.st === 'cup' || o.st === 'in'); let sl = len * ta;
      if (pin) {
        const th = o.th + (o.st === 'up' && o.wob > 0.02 ? Math.sin(t * 26 + o.n) * 0.07 * o.wob : 0), si = Math.sin(th), up = Math.cos(th);
        lean.set(o.dz, 0, -o.dx); m.quaternion.setFromAxisAngle(lean, th); m.position.set(o.x, y + TR.PIN.r * 0.95 * si, o.z);
        const ax = o.dx * si * len + sx / l * sl * up, az = o.dz * si * len + sz / l * sl * up; sl = Math.max(0.05, Math.hypot(ax, az)); s.rotation.y = -Math.atan2(az, ax);
      } else {
        m.position.set(o.x, sunk ? cup.position.y + o.y : y + TR.BALL_R, o.z); s.rotation.y = -Math.atan2(sz, sx);
        const w = Math.hypot(o.wx, o.wz); if (w > 1e-4 && dt) { ax.set(o.wz / w, 0, -o.wx / w); qd.setFromAxisAngle(ax, w * dt / TR.BALL_R); m.quaternion.premultiply(qd); }
      }
      s.visible = !sunk; s.position.set(o.x, y + 0.004, o.z); s.scale.set(sl + 0.05, 1, pin ? 0.07 : 0.055);
    }
  }

  /* ---------- load a green ---------- */
  function load(g) {
    green = g; const L = LOOKS[g.look % 3], s = new T.Vector3(...L.sun).normalize();
    U.sun.value.copy(s); U.lit.value.set(L.lit); U.fogC.value.set(L.low); U.grass.value.set(L.grass); U.rough.value.set(L.rough); SU.top.value.set(L.top); SU.low.value.set(L.low);
    sunL.position.copy(s).multiplyScalar(50); sunL.color.set(L.lit);
    U.base.value = g.base; for (let i = 0; i < 3; i++) { const c = g.shape[i] || [0, 0, 0]; U.sh.value[i].set(c[0], c[1], c[2]); }
    for (let i = 0; i < 2; i++) { const b = g.bunkers[i]; U.sand.value[i].set(b ? b.x : 0, b ? b.z : 0, b ? b.r : 0); }
    U.hole.value.set(g.noHole ? 900 : g.hole.x, g.hole.z); cup.visible = !g.noHole; bare = !!g.noHole; U.mow.value.set(Math.cos(g.mow), Math.sin(g.mow));
    const o = [0, 0]; let k = 0, m = 0;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = spread(i / N * 2 - 1), z = spread(j / N * 2 - 1); TR.grad(g, x, z, o); let y = gh(x, z); for (const b of g.bunkers) { const d = 1 - Math.hypot(x - b.x, z - b.z) / b.r; if (d > 0) y -= 0.5 * Math.min(1, d * 1.8); }
      pos[k++] = x; pos[k++] = y; pos[k++] = z; gr[m++] = o[0]; gr[m++] = o[1];
    }
    geo.attributes.position.needsUpdate = geo.attributes.sl.needsUpdate = true;
    const hy = gh(g.hole.x, g.hole.z); cup.position.set(g.hole.x, hy, g.hole.z); flag.position.set(g.hole.x, hy, g.hole.z);
    plant(g); buildProps(g); setGrid(false); aimR.visible = traceR.visible = idealR.visible = slopeR.visible = lastR.visible = false; feet(null);
  }

  /* ---------- moving things ---------- */
  const qd = new T.Quaternion(), ax = new T.Vector3();
  function placeBall(b, dt) {
    const y = gh(b.x, b.z); ballM.position.set(b.x, (b.st === 'cup' || b.st === 'in') ? cup.position.y + b.y : y + TR.BALL_R, b.z);
    const w = Math.hypot(b.wx, b.wz); if (w > 1e-4 && dt) { ax.set(b.wz / w, 0, -b.wx / w); qd.setFromAxisAngle(ax, w * dt / TR.BALL_R); ballM.quaternion.premultiply(qd); }
    U.ball.value.set(b.x, b.z, b.y < TR.BALL_R * 0.5 ? 0 : 1);
  }
  function lineBall(a) { ballM.quaternion.setFromEuler(new T.Euler(-0.5, a, 0, 'YXZ')).multiply(new T.Quaternion().setFromEuler(new T.Euler(0, 0, Math.PI / 2))); }
  let lift = 0, liftTo = 0, bare = false; // bare: a bowling lane, with no hole or flag
  function pin(inHole, now) { liftTo = inHole ? 0 : 1; if (now) lift = liftTo; }
  function setPutter(b, a, back, show) { // back: metres behind the ball
    putter.visible = show; if (!show) return; const d = back + TR.BALL_R + 0.008, x = b.x - Math.sin(a) * d, z = b.z - Math.cos(a) * d;
    putter.position.set(x, gh(x, z) + 0.004 + back * back * 0.12, z); putter.rotation.set(0, a, 0);
  }
  function feet(f) {
    U.feet.value.set(f ? f.x : 0, f ? f.z : 0, f ? 1 : 0); slopeR.visible = false; if (!f || f.pc < 0.25) return;
    const l = 0.55, p = [], dx = -f.g[0] / f.m, dz = -f.g[1] / f.m; for (let i = 0; i <= 12; i++) p.push([f.x + dx * l * i / 12, f.z + dz * l * i / 12]); slopeR.set(p, 0.03, i => i < 1 ? 0.2 : 1);
    const P = slopeR.geometry.attributes.position; // taper to an arrow head
    for (let i = 7; i <= 12; i++) { const w = (12 - i) / 5 * 0.085; for (let s = 0; s < 2; s++) { P.array[(i * 2 + s) * 3] = p[i][0] + (s ? -dz : dz) * w; P.array[(i * 2 + s) * 3 + 2] = p[i][1] + (s ? dx : -dx) * w; } }
  }
  function resize() { W = innerWidth; H = canvas.clientHeight || innerHeight; R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.setSize(W, H, false); cam.aspect = W / H; cam.fov = W / H < 0.62 ? 54 : 46; cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize();
  const v3 = new T.Vector3(), ray = new T.Raycaster();
  function project(x, z, up = 0) { v3.set(x, gh(x, z) + up, z).project(cam); return { x: (v3.x + 1) / 2 * W, y: (1 - v3.y) / 2 * H, on: v3.z < 1 }; }
  function pick(sx, sy) { // march the ray to the ground
    ray.setFromCamera(new T.Vector2(sx / W * 2 - 1, 1 - sy / H * 2), cam); const o = ray.ray.origin, d = ray.ray.direction;
    for (let s = 0.2; s < 60; s += 0.05) { const x = o.x + d.x * s, z = o.z + d.z * s; if (o.y + d.y * s < gh(x, z)) return { x, z }; } return null;
  }
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  function render(dt) {
    t += dt; lift += (liftTo - lift) * Math.min(1, dt * 5); flag.position.y = cup.position.y + lift * 1.6; pole.material.opacity = cloth.material.opacity = 1 - lift; flag.visible = lift < 0.97 && !bare; U.pole.value = bare ? 0 : 1 - lift;
    if (flag.visible) {
      flag.rotation.y = 0.6 + (still ? 0 : Math.sin(t * 0.5) * 0.15);
      for (let i = 0; i < cp.count; i++) { const x = cp0[i * 3] + 0.25, k = still ? 0 : t * 5; cp.setXYZ(i, x + 0.01, cp0[i * 3 + 1] - x * x * 0.25, Math.sin(x * 11 - k) * 0.09 * x * 2); } cp.needsUpdate = true;
    }
    if (beads.visible) {
      const k = t; for (let i = 0; i < segs.length; i++) { const s = segs[i]; let f = (s[4] * k + i * 0.37) % 1; if (f < 0) f += 1; if (Math.abs(s[4]) < 0.03) f = 0.5; f = (f - 0.5) * 0.6; const x = s[0] + s[2] * f, z = s[1] + s[3] * f; bpA[i * 3] = x; bpA[i * 3 + 1] = gh(x, z) + 0.012; bpA[i * 3 + 2] = z; } bg.attributes.position.needsUpdate = true;
    }
    R.render(scene, cam);
  }
  return { cam, load, render, placeBall, lineBall, pin, setPutter, setGrid, feet, project, pick, gh, aimR, traceR, idealR, lastR, potR, setTable, drawTable, size: () => [W, H] };
})();

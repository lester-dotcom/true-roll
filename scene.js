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
    { sun: [0.35, 0.5, 0.79], lit: 0xffffff, top: 0x2f7fc6, low: 0xc6e4f3, grass: 0x43954a, rough: 0x2f6f3b },
    // the themed courses. lake: [direction, distance, colour, glow], hills: [colour, height, snow line or none]
    { sun: [-0.62, 0.34, -0.7], lit: 0xfff0d8, top: 0x6f93b0, low: 0xd3dde2, grass: 0x6f9a45, rough: 0x7d7a48, sand: 0xe4dcc0, flora: 'moor', lake: [0.7, 27, 0x3f6d86, 0], hills: [0x6d7f7c, 1, 0] },
    { sun: [0.7, 0.36, 0.6], lit: 0xfff6ea, top: 0x4f9bdc, low: 0xe8f3fa, grass: 0x78bcd2, rough: 0xf4f8fb, sand: 0xffffff, flora: 'snow', lake: [2.6, 26, 0x9fd3e6, 0.1], hills: [0xc4d6e4, 1.25, 0] },
    { sun: [0.45, 0.72, -0.5], lit: 0xfff3c4, top: 0x5fb0a8, low: 0xcfe6cf, grass: 0x3f8f34, rough: 0x24592a, sand: 0xc9a56b, flora: 'jungle', hills: [0x5f9a80, 0.9, 0] },
    { sun: [-0.78, 0.36, 0.5], lit: 0xffc79a, top: 0x3a2440, low: 0xf08a5a, grass: 0x5d8f3a, rough: 0x3b3435, sand: 0x1f1b1e, flora: 'ash', lake: [-0.6, 25, 0xff5a14, 1], hills: [0x4a3038, 1.1, 1] },
    { sun: [0.8, 0.42, 0.42], lit: 0xffe6b8, top: 0x3f8fd6, low: 0xffe2bd, grass: 0x6aa83e, rough: 0xd9a868, sand: 0xf3dcae, flora: 'cactus', hills: [0xc98a5e, 0.75, 0] },
    { sun: [-0.62, 0.44, 0.66], lit: 0xf4f7ff, top: 0x04050f, low: 0x2b1a4e, grass: 0x3f9a4a, rough: 0x23604a, sand: 0xd9d6e6, night: 1, tones: [0x1b4a4a, 0x24406a, 0x3c2f70, 0x1a5240, 0x542f70] }
  ];
  const NEON = { ball: ['#a2f500', '#8adb00', '#ff2d9b', '#15181b', 1], flag: { 0xd4212c: 0xff2d9b, 0x1f3f8f: 0x3a7bff, 0x1b1f23: 0x9a5cff, 0xe0a81f: 0xffc21a }, pole: 0x19f0ff }; // how things look on the Night course
  const col = h => new T.Color(h), gh = (x, z) => green ? TR.height(green, x, z) * VE : 0, top = (x, z) => green ? gh(x, z) + TR.surface(green, x, z) - TR.height(green, x, z) : 0; // gh is the grass, top is whatever the ball would be sitting on

  /* ---------- ground ---------- */
  const U = {
    sun: { value: new T.Vector3() }, lit: { value: col(0xffffff) }, fogC: { value: col(0xffffff) }, grass: { value: col(0) }, rough: { value: col(0) },
    base: { value: 10 }, sh: { value: [new T.Vector3(), new T.Vector3(), new T.Vector3()] }, sand: { value: [new T.Vector3(), new T.Vector3()] },
    hole: { value: new T.Vector2() }, ball: { value: new T.Vector3() }, pole: { value: 1 }, mow: { value: new T.Vector2(1, 0) }, grid: { value: 0 }, sandc: { value: col(0xeed9a8) }, lakec: { value: col(0) }, lake: { value: new T.Vector4(1, 0, 900, 0) }, time: { value: 0 }, gdir: { value: new T.Vector2(0, 1) }, feet: { value: new T.Vector3(0, 0, 0) },
    night: { value: 0 }, fl: { value: [0, 1, 2, 3].map(() => new T.Vector2(1, 0)) }, glowB: { value: col(0) }, glowF: { value: col(0) }, sp: { value: [0, 1, 2, 3, 4, 5].map(() => new T.Vector4()) }, sd2: { value: [0, 1, 2, 3, 4, 5].map(() => new T.Vector2(1, 0)) }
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
      uniform vec3 sun,lit,fogC,grass,rough,ball,feet,sandc,lakec; uniform vec4 lake; uniform float base,pole,grid,time,night; uniform vec2 fl[4]; uniform vec4 sp[6]; uniform vec2 sd2[6]; uniform vec3 glowB,glowF; uniform vec3 sh[3]; uniform vec3 sand[2]; uniform vec2 hole,mow,gdir;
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
          c=mix(c,rough*.62,1.-smoothstep(.0,.16,d)); c=mix(c,sandc*(1.+.12*(fine-.5)+.06*sin((q.x+q.y)*18.)*(1.-clamp(px*9.,0.,1.))),1.-smoothstep(-.09,-.05,d)); } }
        // low sun across an exaggerated surface shows the shape of the ground
        float kx=${(VE * 2.5).toFixed(2)}*mix(1.,.45,rt); vec3 n=normalize(vec3(-s.x*kx,1.,-s.y*kx));
        float dif=max(dot(n,sun),0.)/sun.y; dif=dif<.7?.7*(.45+.55*dif/.7):dif; dif=min(dif,1.45);
        vec2 sd=-normalize(sun.xz); float ta=length(sun.xz)/sun.y, shade=0.;
        if(night>.5){ // four floodlights, so four faint shadows
          for(int i=0;i<4;i++){ if(ball.z>.5){ vec2 v=ball.xy-fl[i]; float l=length(v); shade+=.26*cap(q,ball.xy,v/l,.03*l/9.,.018,.006+px); } vec2 v=hole-fl[i]; float l=length(v); shade+=pole*.17*cap(q,hole,v/l,2.1*l/9.,.008,.008+px)*min(1.,.016/(px+.008)); }
          if(ball.z>.5) shade=max(shade,.5*(1.-smoothstep(.006,.034,length(q-ball.xy)))); shade=min(shade,.75);
        } else {
        if(ball.z>.5){ shade=max(shade,.75*cap(q,ball.xy,sd,.03*ta,.019,.006+px)); shade=max(shade,.5*(1.-smoothstep(.006,.034,length(q-ball.xy)))); }
        shade=max(shade,pole*.45*cap(q,hole,sd,2.1*ta,.008,.006+px)*min(1.,.016/(px+.008))); }
        c*=mix(vec3(.60,.70,.78),lit,.0)*.42+lit*.6*pow(dif,1.15)*(1.-shade);
        if(night>.5){ float li=0.; for(int i=0;i<6;i++){ vec2 v=q-sp[i].xy; float a=dot(v,sd2[i])/sp[i].w, b=dot(v,vec2(-sd2[i].y,sd2[i].x))/sp[i].z, d=length(vec2(a,b)); li+=(1.-smoothstep(.72,1.04,d))*(.86+.3*(1.-d))+.1*exp(-d*d*.45); } li=1.-exp(-li*1.5); // each floodlight throws a spot on the green, stretched away from its tower
          c*=mix(vec3(.05,.05,.11),vec3(.24,.27,.4),1.-smoothstep(base*.8,base+12.,length(q)))+li*vec3(.96,.95,.9);
          float tube=abs(e-.8), an=.5+.5*sin(th*3.+time*.25); vec3 nc=mix(vec3(1.,.12,.6),vec3(.05,.9,1.),an); c+=nc*(.22*exp(-tube*3.2)+.95*(1.-smoothstep(.02+px*.5,.05+px*1.2,tube))); // a neon tube round the fringe
          vec2 bv=q-ball.xy; c+=glowB*(.42*exp(-dot(bv,bv)*110.)+.13*exp(-dot(bv,bv)*9.)); c+=glowF*pole*.3*exp(-hd*hd*5.); }
        // the edge of the cup
        c=mix(c,vec3(.93),(1.-smoothstep(.0,.0045+px*.6,hd-${TR.HOLE_R}))*.6);
        if(feet.z>0.){ float r=length(q-feet.xy); c=mix(c,vec3(1.,.85,.25),.8*feet.z*(1.-smoothstep(.012+px,.02+px*2.,abs(r-.32)))); }
        if(grid>0. && e<0.){ vec2 g=vec2(dot(q-hole,gdir),dot(q-hole,vec2(-gdir.y,gdir.x)))/.6; vec2 f=abs(fract(g-.5)-.5)/max(fwidth(g),vec2(1e-4));
          float l=1.-min(min(f.x,f.y)/1.2,1.), st=length(s); vec3 gc=mix(vec3(.75,.92,1.),vec3(1.,.9,.25),smoothstep(.008,.026,st)); gc=mix(gc,vec3(1.,.32,.2),smoothstep(.03,.055,st));
          c=mix(c,gc,l*grid*.75*(1.-smoothstep(14.,30.,dist))); }
        // a lake beyond the green: still water, ice or lava
        float sh2=dot(q,lake.xy)-lake.z-2.6*(ns(q*.13)-.5)-1.2*(ns(q*.5)-.5);
        if(sh2>-.8){ float w=ns(q*vec2(.7,.7)+vec2(time*.12,time*.07)), w2=ns(q*2.3-vec2(time*.1)); vec3 lk=lakec*(.86+.22*w+.1*w2);
          lk=mix(mix(lk,fogC,.25+.35*smoothstep(25.,80.,dist)),mix(lakec*.28,lakec*vec3(1.05,1.5,1.6),smoothstep(.42,.72,w*.65+w2*.35)),lake.w);
          c=mix(c,mix(rough*.55,lakec*.8,lake.w*.5),smoothstep(-.8,-.1,sh2)); c=mix(c,lk,smoothstep(-.05,.12,sh2)); }
        c=mix(c,fogC,smoothstep(20.,95.,dist)*.6);
        gl_FragColor=vec4(c,1.);
      }` }));
  ground.frustumCulled = false; scene.add(ground);

  /* ---------- sky ---------- */
  const SU = { night: U.night, top: { value: col(0) }, low: { value: col(0) }, sun: U.sun, lit: U.lit };
  const sky = new T.Mesh(new T.SphereGeometry(300, 24, 16), new T.ShaderMaterial({
    uniforms: SU, side: T.BackSide, depthWrite: false,
    vertexShader: `varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
    fragmentShader: `precision highp float; varying vec3 d; uniform vec3 top,low,sun,lit; uniform float night;
      float hash(vec2 q){ q=fract(q*vec2(123.34,456.21)); q+=dot(q,q+45.32); return fract(q.x*q.y); }
      float ns(vec2 q){ vec2 i=floor(q),f=fract(q); f=f*f*(3.-2.*f); return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
      void main(){ vec3 n=normalize(d); float y=max(n.y,0.); vec3 c=mix(low,top,pow(min(y*2.1,1.),.6));
        if(night>.5){ vec2 g=vec2(atan(n.z,n.x)*28.,n.y*44.), id=floor(g), f=fract(g)-.5; float s=hash(id+7.); vec2 o=vec2(hash(id+1.3),hash(id+4.1))*.6-.3;
          c+=vec3(.85,.9,1.)*step(.82,s)*(1.-smoothstep(.02,.11,length(f-o)))*(s-.8)*5.*smoothstep(.04,.3,y);
          vec3 md=normalize(vec3(.55,.5,.67)); float m=dot(n,md); c+=vec3(.95,.93,.82)*smoothstep(.99885,.9991,m)*(.82+.18*ns(n.xy*60.))+vec3(.3,.3,.5)*pow(max(m,0.),90.)*.5; gl_FragColor=vec4(c,1.); return; }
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
  const NC = 420, coneG = new T.ConeGeometry(1, 1, 7); coneG.translate(0, 0.5, 0);
  const cones = new T.InstancedMesh(coneG, new T.MeshLambertMaterial({}), NC), hillG = new T.CylinderGeometry(0.1, 1, 1, 9, 4); hillG.translate(0, 0.5, 0);
  { const q = hillG.attributes.position, r = TR.rng(5), at = {}; for (let i = 0; i < q.count; i++) { const k = [q.getX(i), q.getY(i), q.getZ(i)].map(v => v.toFixed(2)).join(), j = at[k] || (at[k] = [0.8 + r() * 0.4, (r() - 0.5) * 0.09]), y = q.getY(i); q.setXYZ(i, q.getX(i) * j[0], y > 0.01 && y < 0.99 ? y + j[1] : y, q.getZ(i) * j[0]); } hillG.computeVertexNormals(); }
  const hills = new T.InstancedMesh(hillG, new T.MeshLambertMaterial({}), 16); cones.frustumCulled = hills.frustumCulled = false; scene.add(cones, hills);
  for (const M of [cones, hills]) M.setColorAt(0, col(0xffffff)); // so that both are drawn with a colour for each one from the start
  const glow = new T.Mesh(new T.SphereGeometry(1, 16, 10), new T.MeshBasicMaterial({ color: 0xff7a2a })); glow.visible = false; scene.add(glow);
  // Everything beyond the green on a themed course: heather, firs, palms, rocks or cacti, and hills on the skyline.
  function landscape(g, L) {
    const r = TR.rng(g.seed + 99), m = new T.Matrix4(), q = new T.Quaternion(), c = new T.Color(), e = new T.Euler(), v = new T.Vector3(), z3 = new T.Vector3(); let nl = 0, nt = 0, nc = 0;
    const put = (M, i, x, y, z, sx, sy, sz, hex, rx = 0, rz = 0) => { q.setFromEuler(e.set(rx, r() * 6.28, rz)); M.setMatrixAt(i, m.compose(v.set(x, y, z), q, z3.set(sx, sy, sz))); if (hex != null) M.setColorAt(i, c.set(hex).offsetHSL(0, 0, (r() - 0.5) * 0.06)); };
    const blobAt = (...a) => { if (nl < NT * 3) put(leaves, nl++, ...a); }, cone = (...a) => { if (nc < NC) put(cones, nc++, ...a); }, trunk = (x, y, z, w, h, lean = 0) => { if (nt < NT) put(trunks, nt++, x, y + h / 2, z, w, h, w, null, lean, lean); };
    const wet = (x, z, by) => L.lake && x * Math.cos(L.lake[0]) + z * Math.sin(L.lake[0]) > L.lake[1] - by;
    const sand = (x, z) => g.bunkers.some(b => Math.hypot(x - b.x, z - b.z) < b.r + 1.5), pick = a => a[Math.floor(r() * a.length)];
    const spot = (near, far, by = 2) => { for (let i = 0; i < 12; i++) { const a = r() * 6.283, d = near + Math.pow(r(), 0.8) * (far - near), x = Math.cos(a) * d, z = Math.sin(a) * d; if (!wet(x, z, by) && !sand(x, z)) return [x, gh(x, z), z]; } return null; };
    const many = (n, near, far, f, by) => { for (let i = 0; i < n; i++) { const p = spot(near, far, by); if (p) f(...p); } };
    const fir = (x, y, z, s, tone, tip) => { trunk(x, y, z, s * 0.35, s); for (let k = 0; k < 3; k++) cone(x, y + s * (0.55 + k * 0.75), z, s * (0.95 - k * 0.24), s * 1.35, s * (0.95 - k * 0.24), k === 2 && tip ? tip : tone); };
    if (L.flora === 'moor') {
      many(260, 20, 60, (x, y, z) => { const s = 0.35 + r() * 0.6; blobAt(x, y + s * 0.15, z, s * 1.5, s * 0.6, s * 1.5, pick([0x8a5a8e, 0x9c6a9a, 0x7a6a48, 0x6f7a44, 0x8a5a8e])); });
      many(40, 24, 62, (x, y, z) => { const s = 0.5 + r() * 0.9; blobAt(x, y + s * 0.2, z, s, s * 0.6, s * 0.8, pick([0x8b8d88, 0x74787a])); });
      many(34, 36, 72, (x, y, z) => fir(x, y, z, 1.4 + r() * 1.1, pick([0x2f5238, 0x3a5f3c])));
    } else if (L.flora === 'snow') {
      many(118, 28, 74, (x, y, z) => fir(x, y, z, 1.3 + r() * 1.3, pick([0x4f7f74, 0x9fc0c4, 0xdfeaf0]), 0xf6fafc)); many(70, 19, 55, (x, y, z) => { const s = 0.4 + r() * 0.9; blobAt(x, y, z, s * 1.6, s * 0.5, s * 1.4, 0xf8fbfd); });
    } else if (L.flora === 'jungle') {
      many(120, 27, 60, (x, y, z) => { // palms
        const h = 5 + r() * 5, l = (r() - 0.5) * 0.12; trunk(x, y, z, 0.8, h, l); const n = 2 + Math.floor(r() * 2), t = pick([0x3f8f3a, 0x2f7a34, 0x5aa03a]); for (let k = 0; k < n; k++) blobAt(x + (r() - 0.5) * 0.8, y + h + (r() - 0.5) * 0.5, z + (r() - 0.5) * 0.8, 2.6, 0.35, 0.8, t, (r() - 0.5) * 0.5, (r() - 0.5) * 0.7); });
      many(230, 21, 48, (x, y, z) => { const s = 0.7 + r() * 1.5; blobAt(x, y + s * 0.4, z, s * 1.1, s, s * 1.1, r() < 0.07 ? pick([0xe8447a, 0xffa23e]) : pick([0x1f6a30, 0x2c7f36, 0x3f8f34, 0x18552c])); });
    } else if (L.flora === 'ash') {
      many(170, 20, 66, (x, y, z) => { const s = 0.4 + r() * r() * 2.6; blobAt(x, y + s * 0.2, z, s, s * (0.5 + r() * 0.5), s * 0.8, pick([0x2c2629, 0x3a3134, 0x1f1b1e, 0x4a3a38])); });
      many(46, 26, 60, (x, y, z) => { const h = 2 + r() * 3; trunk(x, y, z, 0.7, h, (r() - 0.5) * 0.3); }); trunks.material.color.set(0x1d181a);
    } else {
      many(56, 21, 62, (x, y, z) => { const s = 0.9 + r() * 1.1, t = pick([0x4f8a46, 0x5f9a4e, 0x3f7a42]), a = r() * 6.28; blobAt(x, y + s * 1.1, z, s * 0.34, s * 1.5, s * 0.34, t);
        for (const k of [1, -1]) if (r() < 0.8) { const ox = Math.cos(a) * k * s * 0.55, oz = Math.sin(a) * k * s * 0.55, up = s * (1.1 + r() * 0.5); blobAt(x + ox, y + up, z + oz, s * 0.2, s * 0.6, s * 0.2, t); blobAt(x + ox * 0.55, y + up - s * 0.35, z + oz * 0.55, s * 0.3, s * 0.17, s * 0.3, t); } });
      many(110, 20, 66, (x, y, z) => { const s = 0.3 + r() * r() * 2.2; blobAt(x, y + s * 0.2, z, s, s * 0.6, s * 0.8, pick([0xb87a4e, 0xc98a5a, 0xa56a44, 0xd9b27a])); });
    }
    if (L.flora !== 'ash') trunks.material.color.set(L.flora === 'jungle' ? 0x7a6046 : 0x4f3d30);
    const N0 = 13; for (let i = 0; i < N0; i++) { const a = i / N0 * 6.283 + r() * 0.3, d = 125 + r() * 45, h = (16 + r() * 22) * L.hills[1], w = 26 + r() * 22; put(hills, i, Math.cos(a) * d, -4, Math.sin(a) * d, w, h, w * 0.8, c.set(L.hills[0]).lerp(col(L.low), 0.2 + r() * 0.25).getHex()); }
    hills.count = N0; if (L.hills[2]) { const a = L.lake[0] + 0.5, x = Math.cos(a) * 130, z = Math.sin(a) * 130; put(hills, N0, x, -4, z, 58, 58, 58, L.hills[0]); hills.count = N0 + 1; glow.position.set(x, 53.5, z); glow.scale.set(6.4, 2.4, 6.4); glow.visible = true; }
    leaves.count = nl; trunks.count = nt; cones.count = nc;
    for (const M of [leaves, trunks, cones, hills]) { M.instanceMatrix.needsUpdate = true; if (M.instanceColor) M.instanceColor.needsUpdate = true; }
  }
  function plant(g) {
    glow.visible = false; if (LOOKS[g.look].flora) { landscape(g, LOOKS[g.look]); return; }
    const r = TR.rng(g.seed + 99), m = new T.Matrix4(), q = new T.Quaternion(), c = new T.Color(); let n = 0;
    const tones = LOOKS[g.look].tones || [0x2f6b34, 0x3d7d38, 0x275c36, 0x5a8a35, 0x1f5133];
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
    leaves.count = n; trunks.count = NT; cones.count = hills.count = 0; trunks.material.color.set(0x5b4330);
    leaves.instanceMatrix.needsUpdate = trunks.instanceMatrix.needsUpdate = leaves.instanceColor.needsUpdate = true;
  }

  /* ---------- the Night course: floodlights, a city on the skyline, neon ---------- */
  const glowC = document.createElement('canvas'); glowC.width = glowC.height = 64; { const x = glowC.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, '#fff'); g.addColorStop(0.18, '#999'); g.addColorStop(0.5, '#2a2a2a'); g.addColorStop(1, '#000'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
  const glowT = new T.CanvasTexture(glowC), shine = (c, w, h, o = 1) => { const s = new T.Sprite(new T.SpriteMaterial({ map: glowT, color: c, opacity: o, transparent: true, depthWrite: false, blending: T.AdditiveBlending })); s.scale.set(w, h, 1); return s; };
  const beams = [0, 1, 2, 3, 4, 5].map(() => { const n = 28, g = new T.BufferGeometry(), ix = [], v = []; for (let i = 0; i <= n; i++) { v.push(0, 0); if (i < n) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3); } for (let i = 0; i < v.length; i++) v[i] = i % 2; g.setAttribute('position', new T.BufferAttribute(new Float32Array((n + 1) * 6), 3)); g.setAttribute('al', new T.Float32BufferAttribute(v, 1)); g.setIndex(ix);
    const m = new T.Mesh(g, new T.ShaderMaterial({ transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, vertexShader: 'attribute float al; varying float a; void main(){ a=al; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }', fragmentShader: 'varying float a; void main(){ gl_FragColor=vec4(.8,.88,1.,.13*pow(1.-a,1.6)+.012*(1.-a)); }' })); m.frustumCulled = false; return m; });
  function beam(i, tx, ty, tz, x, z, dx, dz, w, l) { // from the lamp to the edge of its spot
    const A = beams[i].geometry.attributes.position; for (let k = 0; k <= 28; k++) { const a = k / 28 * 6.2832, u = Math.cos(a) * l * 0.95, v = Math.sin(a) * w * 0.95, px = x + dx * u - dz * v, pz = z + dz * u + dx * v; A.setXYZ(k * 2, tx - dz * Math.sin(a) * 1.4, ty + Math.cos(a) * 0.7, tz + dx * Math.sin(a) * 1.4); A.setXYZ(k * 2 + 1, px, gh(px, pz) + 0.02, pz); } A.needsUpdate = true;
  }
  const city = new T.Group(); city.visible = false; scene.add(city); const towers = [];
  { const lc = document.createElement('canvas'); lc.width = 128; lc.height = 64; const x = lc.getContext('2d'); x.fillStyle = '#20242c'; x.fillRect(0, 0, 128, 64); for (let i = 0; i < 8; i++) { x.fillStyle = '#fff'; x.beginPath(); x.arc(16 + i % 4 * 32, 16 + (i >> 2) * 32, 12.5, 0, 7); x.fill(); }
    const lamp = new T.MeshBasicMaterial({ map: new T.CanvasTexture(lc) }), mast = new T.MeshBasicMaterial({ color: 0x343a4c });
    for (let i = 0; i < 8; i++) { const g = new T.Group(), m = new T.Mesh(new T.CylinderGeometry(0.09, 0.17, 9, 8), mast), p = new T.Mesh(new T.PlaneGeometry(3.4, 1.7), lamp), b = new T.Mesh(new T.BoxGeometry(3.6, 1.9, 0.25), mast), s = shine(0xdfe8ff, 9, 7.5, 0.7); m.position.y = 4.5; p.position.set(0, 9, 0.3); b.position.set(0, 9, 0.1); p.rotation.x = b.rotation.x = 0.35; s.position.set(0, 9, 0.6); g.add(m, b, p, s); city.add(g); towers.push(g); }
    const r = TR.rng(21), wc = document.createElement('canvas'); wc.width = 64; wc.height = 256; const y = wc.getContext('2d'); y.fillStyle = '#12132a'; y.fillRect(0, 0, 64, 256);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 32; j++) { if (r() < 0.55) continue; y.globalAlpha = 0.45 + r() * 0.55; y.fillStyle = ['#ffd58a', '#ffe9bf', '#8fd4ff', '#ff7ac0'][Math.floor(r() * 4)]; y.fillRect(i * 8 + 2, j * 8 + 2, 4, 4); }
    const n = 84, B = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new T.MeshBasicMaterial({ map: new T.CanvasTexture(wc) }), n), m = new T.Matrix4(), q = new T.Quaternion(), c = new T.Color(); B.frustumCulled = false;
    for (let i = 0; i < n; i++) { const a = i / n * 6.283 + r() * 0.05, d = 125 + r() * 45, h = 12 + r() * r() * 42, w = 6 + r() * 6; q.setFromEuler(new T.Euler(0, -a + (r() - 0.5) * 0.5, 0)); m.compose(new T.Vector3(Math.cos(a) * d, -4, Math.sin(a) * d), q, new T.Vector3(w, h, w)); B.setMatrixAt(i, m); B.setColorAt(i, c.setHSL(0.6 + r() * 0.28, 0.35, 0.62 + r() * 0.2)); } city.add(B, ...beams); }

  /* ---------- ball, cup, flag, putter ---------- */
  const bc = document.createElement('canvas'); bc.width = 256; bc.height = 128;
  function paint([base, dots, band, mark]) { const x = bc.getContext('2d'); x.fillStyle = base; x.fillRect(0, 0, 256, 128); x.fillStyle = dots;
    for (let j = 0; j < 11; j++) for (let i = 0; i < 22; i++) { x.beginPath(); x.arc(i * 11.64 + (j % 2) * 5.8, j * 12 + 5, 3.1, 0, 7); x.fill(); }
    x.fillStyle = band; x.fillRect(0, 60, 256, 8); x.fillStyle = mark; x.fillRect(36, 40, 16, 12); x.fillRect(166, 76, 16, 12); }
  paint(['#fff', '#e2e5e8', '#c8202b', '#12331f']);
  const ballM = new T.Mesh(new T.SphereGeometry(TR.BALL_R, 28, 20), new T.MeshLambertMaterial({ map: new T.CanvasTexture(bc), emissive: 0x6c7072 })); scene.add(ballM);
  const ghostM = new T.Mesh(ballM.geometry, new T.MeshLambertMaterial({ color: 0xb58cff, emissive: 0x6a45b8, transparent: true, opacity: 0.72 })); ghostM.visible = false; scene.add(ghostM); // a friend's ball in head to head
  const cup = new T.Group(), D = 0.1 * 1.0;
  const cyl = (top, bot, c) => { const m = new T.Mesh(new T.CylinderGeometry(TR.HOLE_R, TR.HOLE_R, top - bot, 40, 1, true), new T.MeshBasicMaterial({ color: c, side: T.BackSide })); m.position.y = (top + bot) / 2; return m; };
  const floor = new T.Mesh(new T.CircleGeometry(TR.HOLE_R, 32), new T.MeshBasicMaterial({ color: 0x20261f })); floor.rotation.x = -Math.PI / 2; floor.position.y = -D - 0.01;
  cup.add(cyl(0.002, -0.022, 0x31411f), cyl(-0.022, -0.05, 0xf2f3ee), cyl(-0.05, -D - 0.01, 0xa9aea6), floor); scene.add(cup);
  const flag = new T.Group(), pole = new T.Mesh(new T.CylinderGeometry(0.009, 0.009, 2.2, 8), new T.MeshLambertMaterial({ color: 0xffffff, emissive: 0x777755, transparent: true }));
  pole.position.y = 1.0; const cloth = new T.Mesh(new T.PlaneGeometry(0.5, 0.34, 10, 4), new T.MeshLambertMaterial({ color: 0xd4212c, emissive: 0x5a0a10, side: T.DoubleSide, transparent: true }));
  cloth.position.y = 1.9; flag.add(pole, cloth); scene.add(flag);
  const poleS = shine(NEON.pole, 0.34, 2.9, 0.5), clothS = shine(0xff2d9b, 1.5, 1.2, 0.5); poleS.position.y = 1; clothS.position.set(0.25, 1.88, 0); poleS.visible = clothS.visible = false; flag.add(poleS, clothS);
  const cp = cloth.geometry.attributes.position, cp0 = Array.from(cp.array);
  const putter = new T.Group(), steel = new T.MeshPhongMaterial({ color: 0x9aa4aa, shininess: 80, specular: 0xffffff }), head = steel.clone(); // steel: only copied from
  // Putter heads, drawn from above in millimetres: x across the face, y back from it. Each part is [material, outline, height, base, hole].
  // h is the metal that flashes with the backswing, a the accent, d dark, w white. shaft is how far the shaft stands from the usual heel position.
  const box2 = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], flip = o => o.map(([x, y]) => [-x, y]).reverse(), arc = (x, y, rx, ry, a0 = 0, a1 = 360, n = 28) => Array.from({ length: n + 1 }, (_, i) => { const a = (a0 + (a1 - a0) * i / n) * Math.PI / 180; return [x + rx * Math.cos(a), y + ry * Math.sin(a)]; });
  const face = ['h', box2(-59, 0, 59, 11), 25, 3], both = (m, o, h, b) => [[m, o, h, b], [m, flip(o), h, b]], line = (y0, y1, z, w = 1.6) => ['w', box2(-w, y0, w, y1), 0.8, z];
  const HEADS = {
    blade: { parts: [face, ['h', box2(-59, 10, 59, 30), 9, 3], ...both('h', [[-59, 10], [-40, 10], [-44, 26], [-59, 26]], 17, 3), line(11, 30, 11.6)] },
    wide: { parts: [face, ['h', [[-59, 10], [59, 10], [59, 38], [52, 46], [-52, 46], [-59, 38]], 12, 3], ...both('d', box2(-33, 11, -31, 46), 0.8, 14.6), ...both('d', box2(-17, 11, -15, 46), 0.8, 14.6), line(11, 46, 14.6)] },
    half: { parts: [face, ['h', [[-59, 10], [59, 10], ...arc(0, 14, 59, 46, 0, 180)], 13, 3], ['a', arc(0, 14, 43, 33, 0, 180), 1.2, 15], line(12, 58, 16)] },
    fang: { parts: [face, ['h', [[-59, 10], [59, 10], [60, 84], [44, 84], [27, 38], [-27, 38], [-44, 84], [-60, 84]], 14, 3], ...both('a', [[-55, 14], [-46, 14], [-49, 78], [-56, 78]], 0.8, 16.6), ...[-9, 0, 9].map(x => ['w', arc(x, 23, 2, 2, 0, 360, 10), 0.8, 16.6])] },
    twin: { parts: [face, ['h', box2(-59, 10, 59, 22), 12, 3], ['h', [[-25, 12], [25, 12], ...arc(0, 78, 25, 25, 0, 180)], 12, 3], ...both('h', [[-59, 12], [-47, 12], [-50, 88], [-59, 88]], 12, 3), ['w', arc(0, 34, 20, 20), 1, 14.6], ['w', arc(0, 77, 20, 20), 1, 14.6]] },
    spider: { parts: [face, ...both('h', [[-59, 8], [-48, 8], [-55, 34], [-50, 52], [-60, 58], [-67, 36]], 13, 3), ...both('h', arc(-50, 66, 14, 14), 20, 1), ['h', box2(-26, 66, 26, 80), 13, 3], ['h', [[-44, 10], [44, 10], [30, 36], [46, 64], [30, 74], [-30, 74], [-46, 64], [-30, 36]], 11, 3], ['a', [[-36, 12], [36, 12], [24, 36], [36, 60], [26, 66], [-26, 66], [-36, 60], [-24, 36]], 2, 13], line(12, 66, 14.6), ...both('d', arc(-50, 66, 7, 7, 0, 360, 14), 0.8, 20.6)] },
    arrow: { parts: [face, ['h', [[-59, 10], [59, 10], [6, 92], [-6, 92]], 12, 3, [[-24, 24], [0, 62], [24, 24]]], ['a', [[-9, 78], [9, 78], [4, 92], [-4, 92]], 1, 14.6], line(62, 78, 14.6)] },
    halo: { parts: [face, ['h', arc(0, 52, 45, 45), 12, 3, arc(0, 52, 27, 27).reverse()], ...both('h', [[-59, 10], [-20, 10], [-38, 30]], 12, 3), line(80, 96, 14.6)] },
    centre: { shaft: -0.037, parts: [['h', [[-52, 0], [52, 0], ...arc(52, 7, 7, 7, -90, 90, 8), [52, 14], [-52, 14], ...arc(-52, 7, 7, 7, 90, 270, 8)], 21, 3], ['h', arc(0, 7, 11, 11), 25, 3], ['d', box2(-1, 0, 1, 14), 0.8, 24.6]] },
    iron: { shaft: 0.012, parts: [['h', [[-56, 0], [56, 0], [58, 8], [-50, 8]], 28, 3], ['h', arc(52, 4, 7, 7), 40, 3]] },
    croquet: { shaft: -0.037, parts: [['h', box2(-26, -4, 26, 146), 44, 2], ['a', box2(-27, 6, 27, 16), 46, 1], ['a', box2(-27, 126, 27, 136), 46, 1], line(20, 122, 46, 2)] }
  };
  const accent = new T.MeshPhongMaterial({ color: 0x1b1f23, shininess: 30, specular: 0x333333 }), dark = new T.MeshLambertMaterial({ color: 0x14171a }), white = new T.MeshBasicMaterial({ color: 0xffffff }), shaftM = steel.clone(), gripM = new T.MeshLambertMaterial({ color: 0x1c2024 });
  const headG = new T.Group(), shaftG = new T.Group(); putter.add(headG, shaftG); let headNow = '';
  function build(shape) {
    if (shape === headNow) return; headNow = shape; while (headG.children.length) { headG.children[0].geometry.dispose(); headG.remove(headG.children[0]); } const M = { h: head, a: accent, d: dark, w: white };
    for (const [m, o, h, base, hole] of HEADS[shape].parts) {
      const s = new T.Shape(o.map(([x, y]) => new T.Vector2(x / 1000, y / 1000))), big = h > 4, e = big ? 0.0012 : 0; if (hole) s.holes.push(new T.Path(hole.map(([x, y]) => new T.Vector2(x / 1000, y / 1000))));
      const g = new T.ExtrudeGeometry(s, { depth: h / 1000 - 2 * e, bevelEnabled: big, bevelThickness: e, bevelSize: 0.0009, bevelOffset: -0.0009, bevelSegments: 1, curveSegments: 1 }); g.rotateX(-Math.PI / 2); // up the page becomes away from the target
      g.translate(0, base / 1000 + e, 0.006); headG.add(new T.Mesh(g, M[m]));
    }
    shaftG.position.x = HEADS[shape].shaft || 0;
  }
  { const sh = new T.Mesh(new T.CylinderGeometry(0.0055, 0.0045, 0.86, 8), shaftM); sh.position.set(0.19, 0.44, -0.012); sh.rotation.z = -0.35; shaftG.add(sh);
    const gp = new T.Mesh(new T.CylinderGeometry(0.014, 0.011, 0.26, 8), gripM); gp.position.set(0.355, 0.9, -0.012); gp.rotation.z = -0.35; shaftG.add(gp); }
  build('blade');
  const halo = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { col: { value: new T.Color() }, a: { value: 0 } },
    vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'varying vec2 v; uniform vec3 col; uniform float a; void main(){ float d = 1. - length(v); if (d < 0.) discard; gl_FragColor = vec4(col, d * d * a); }' }));
  halo.position.y = 0.01; halo.renderOrder = 5; putter.add(halo); putter.visible = false; scene.add(putter);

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
        for (let s = 0; s < 2; s++) { const x = pts[i][0] + (s ? nx : -nx), z = pts[i][1] + (s ? nz : -nz), k = i * 6 + s * 3; P[k] = x; P[k + 1] = top(x, z) + 0.006; P[k + 2] = z; A[i * 2 + s] = fade ? fade(i, c) : 1; }
      }
      g.setDrawRange(0, Math.max(0, c - 1) * 6); g.attributes.position.needsUpdate = g.attributes.al.needsUpdate = true; m.visible = c > 1;
    };
    return m;
  }
  const aimR = ribbon(0xffffff, 0.95), traceR = ribbon(0xffffff, 0.8), idealR = ribbon(0xffd23e, 0.95), lastR = ribbon(0xcfe9ff, 0.5), potR = ribbon(0xff5a4a, 0.95), slopeR = ribbon(0xffd23e, 1), ghostR = ribbon(0xb58cff, 0.75);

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
      const dx = k ? -dir[1] : dir[0], dz = k ? dir[0] : dir[1]; TR.grad(green, x, z, g); n.push([x, z, dx, dz, -(g[0] * dx + g[1] * dz) * 14, Math.hypot(x - h.x, z - h.z)]);
    }
    segs = n.sort((a, b) => a[5] - b[5]).slice(0, NB); bg.setDrawRange(0, segs.length);
  }

  /* ---------- pegs, mugs, boards ---------- */
  const props = new T.Group(); scene.add(props);
  const boards = document.createElement('canvas'); boards.width = 64; boards.height = 256; // planks laid across a ramp or a bridge
  { const x = boards.getContext('2d'); for (let i = 0; i < 8; i++) { x.fillStyle = ['#b98551', '#ad7a48', '#c08d59', '#b28050'][i % 4]; x.fillRect(0, i * 32, 64, 32); x.fillStyle = '#6d4726'; x.fillRect(0, i * 32, 64, 2); } }
  const boardT = new T.CanvasTexture(boards), boardM = new T.MeshLambertMaterial({ map: boardT, side: T.DoubleSide }), sideM = new T.MeshLambertMaterial({ color: 0x7a4f2b, side: T.DoubleSide });
  const deck = document.createElement('canvas'); deck.width = 128; deck.height = 256; // a ramp gets lighter as it climbs, with arrows and a red and white lip, so it reads as a slope from behind
  { const x = deck.getContext('2d'); x.drawImage(boards, 0, 0, 128, 256); const g = x.createLinearGradient(0, 256, 0, 0); g.addColorStop(0, 'rgba(40,20,5,.45)'); g.addColorStop(0.5, 'rgba(255,240,210,0)'); g.addColorStop(1, 'rgba(255,244,220,.55)'); x.fillStyle = g; x.fillRect(0, 0, 128, 256);
    x.strokeStyle = '#fff'; x.lineWidth = 9; for (const y of [70, 130, 190]) { x.beginPath(); x.moveTo(36, y + 22); x.lineTo(64, y); x.lineTo(92, y + 22); x.stroke(); } for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#fff' : '#d4212c'; x.fillRect(i * 16, 0, 16, 18); } }
  const deckM = new T.MeshLambertMaterial({ map: new T.CanvasTexture(deck), side: T.DoubleSide });
  const rail = document.createElement('canvas'); rail.width = 32; rail.height = 4; { const x = rail.getContext('2d'); x.fillStyle = '#d4212c'; x.fillRect(0, 0, 16, 4); x.fillStyle = '#fff'; x.fillRect(16, 0, 16, 4); }
  const railT = new T.CanvasTexture(rail), railM = new T.MeshLambertMaterial({ map: railT, side: T.DoubleSide }); railT.wrapS = boardT.wrapT = T.RepeatWrapping;
  const pool = document.createElement('canvas'); pool.width = pool.height = 256;
  { const x = pool.getContext('2d'), r = TR.rng(9); x.fillStyle = '#1f6f9f'; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 90; i++) { x.strokeStyle = r() < 0.6 ? 'rgba(150,215,240,.35)' : 'rgba(8,50,85,.4)'; x.lineWidth = 2 + r() * 4; const a = r() * 256, b = r() * 256, l = 14 + r() * 46; x.beginPath(); x.moveTo(a, b); x.quadraticCurveTo(a + l / 2, b - 7, a + l, b); x.stroke(); } }
  const poolT = new T.CanvasTexture(pool); poolT.wrapS = poolT.wrapT = T.RepeatWrapping;
  const waterM = new T.MeshBasicMaterial({ map: poolT, side: T.DoubleSide }), bankM = new T.MeshLambertMaterial({ color: 0x5b4a35, side: T.DoubleSide });
  // A sheet laid along a strip: nu by nv squares, with y giving the height at each place.
  function sheet(q, u0, u1, v0, v1, nu, nv, y, mat) {
    const sa = Math.sin(q.a), ca = Math.cos(q.a), p = [], uv = [], ix = [], g = new T.BufferGeometry();
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const u = u0 + (u1 - u0) * i / nu, v = v0 + (v1 - v0) * j / nv, x = q.x + u * sa + v * ca, z = q.z + u * ca - v * sa; p.push(x, y(x, z, u, j), z); uv.push(...(mat === waterM ? [v / 0.75, u / 0.6] : [j / nv, i / nu])); if (i < nu && j < nv) { const k = i * (nv + 1) + j; ix.push(k, k + nv + 1, k + 1, k + 1, k + nv + 1, k + nv + 2); } }
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); const m = new T.Mesh(g, mat); props.add(m); return m;
  }
  function wall(q, pts, y0, y1) { // an upright face following pts, each [along, across]
    const sa = Math.sin(q.a), ca = Math.cos(q.a), p = [], ix = [], g = new T.BufferGeometry();
    pts.forEach(([u, v], i) => { const x = q.x + u * sa + v * ca, z = q.z + u * ca - v * sa; p.push(x, y0(x, z), z, x, y1(x, z, u), z); if (i) ix.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1); });
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setIndex(ix); g.computeVertexNormals(); props.add(new T.Mesh(g, sideM));
  }
  // A banked curve: planks across it, a red and white rail along the top, and a skirt down to the grass behind.
  function curve(q) {
    const nu = 48, nv = 10, at = (i, d) => { const t = q.t0 + (q.t1 - q.t0) * i / nu; return [q.x + Math.sin(t) * d, q.z + Math.cos(t) * d]; }, R = q.r + q.w - 1e-6;
    const up = (i, d) => { const [x, z] = at(Math.min(nu - 1e-4, Math.max(1e-4, i)), Math.min(R, Math.max(q.r + 1e-6, d))), p = TR.rampAt(q, x, z); return gh(x, z) + (p ? p[0] : 0); };
    const mesh = (n, m, f, mat) => { const p = [], uv = [], ix = [], g = new T.BufferGeometry(); for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const v = f(i, j); p.push(v[0], v[1], v[2]); uv.push(v[3], v[4]); if (i < n && j < m) { const k = i * (m + 1) + j; ix.push(k, k + m + 1, k + 1, k + 1, k + m + 1, k + m + 2); } }
      g.setAttribute('position', new T.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); props.add(new T.Mesh(g, mat)); };
    const len = (q.t1 - q.t0) * (q.r + q.w); // the planks keep the same width whatever the curve
    mesh(nu, nv, (i, j) => { const d = q.r + q.w * j / nv, [x, z] = at(i, d); return [x, up(i, d) + 0.003, z, j / nv, i / nu * len / 0.55]; }, boardM);
    mesh(nu, 1, (i, j) => { const [x, z] = at(i, R); return [x, j ? up(i, R) + 0.003 : gh(x, z), z, 0, 0]; }, sideM);
    mesh(nu, 1, (i, j) => { const [x, z] = at(i, R + (j ? 0.03 : -0.012)); return [x, up(i, R) + 0.012, z, i / nu * len / 0.5, j]; }, railM);
  }
  function buildStrips(g) {
    for (const q of g.water || []) { // the banks show as a dark edge either side
      const w = Math.min(q.w, 30) / 2; sheet(q, -0.025, q.l + 0.025, -w, w, 2, 150, (x, z) => gh(x, z) + 0.004, bankM); sheet(q, 0, q.l, -w, w, 2, 150, (x, z) => gh(x, z) + 0.007, waterM);
    }
    for (const q of g.planks || []) { sheet(q, 0, q.l, -q.w / 2, q.w / 2, 12, 1, (x, z) => gh(x, z) + 0.012, boardM); }
    for (const q of g.ramps || []) {
      if (q.r) { curve(q); continue; }
      const lift = (x, z, u) => gh(x, z) + TR.rampAt({ ...q, x: 0, z: 0, a: 0 }, 0, Math.min(u, q.l))[0] + 0.002, e = [...Array(17)].map((_, i) => q.l * i / 16), h = q.w / 2;
      sheet(q, 0, q.l, -h, h, 16, 1, (x, z, u) => lift(x, z, u), deckM); for (const v of [-h, h]) wall(q, e.map(u => [u, v]), gh, lift); wall(q, [[q.l, -h], [q.l, h]], gh, lift);
    }
  }
  const ring = new T.Mesh(new T.RingGeometry(0.8, 1, 32).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false })); ring.visible = false; scene.add(ring); let ripple = 1;
  function splash(b) { ripple = 0; ring.position.set(b.x, gh(b.x, b.z) + 0.014, b.z); }
  function buildProps(g) {
    while (props.children.length) { const m = props.children[0]; props.remove(m); m.geometry.dispose(); } ripple = 1; buildStrips(g);
    for (const w of g.walls) {
      const y = gh((w.x1 + w.x2) / 2, (w.z1 + w.z2) / 2);
      if (w.kind === 'board') {
        const l = Math.hypot(w.x2 - w.x1, w.z2 - w.z1), h = w.h ?? 0.14, m = new T.Mesh(new T.BoxGeometry(l + w.r * 2, h + 0.02, w.r * 2), new T.MeshLambertMaterial({ color: 0x8a5a33 }));
        m.position.set((w.x1 + w.x2) / 2, y + h / 2 - 0.01, (w.z1 + w.z2) / 2); m.rotation.y = -Math.atan2(w.z2 - w.z1, w.x2 - w.x1); props.add(m);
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
    green = g; const L = LOOKS[g.look], s = new T.Vector3(...L.sun).normalize();
    U.sun.value.copy(s); U.lit.value.set(L.lit); U.fogC.value.set(L.low); U.grass.value.set(L.grass); U.rough.value.set(L.rough); SU.top.value.set(L.top); SU.low.value.set(L.low);
    U.sandc.value.set(L.sand || 0xeed9a8); if (L.lake) { U.lake.value.set(Math.cos(L.lake[0]), Math.sin(L.lake[0]), L.lake[1], L.lake[3]); U.lakec.value.set(L.lake[2]); } else U.lake.value.set(1, 0, 900, 0);
    sunL.position.copy(s).multiplyScalar(50); sunL.color.set(L.lit);
    U.base.value = g.base; for (let i = 0; i < 3; i++) { const c = g.shape[i] || [0, 0, 0]; U.sh.value[i].set(c[0], c[1], c[2]); }
    for (let i = 0; i < 2; i++) { const b = g.bunkers[i]; U.sand.value[i].set(b ? b.x : 0, b ? b.z : 0, b ? b.r : 0); }
    U.hole.value.set(g.noHole ? 900 : g.hole.x, g.hole.z); cup.visible = !g.noHole; bare = !!g.noHole; U.mow.value.set(Math.cos(g.mow), Math.sin(g.mow));
    city.visible = !!L.night; U.night.value = L.night ? 1 : 0; hemi.intensity = L.night ? 0.5 : 0.62; hemi.color.set(L.night ? 0xb9b4ff : 0xdfefff); hemi.groundColor.set(L.night ? 0x5a2f6a : 0x4a6a3a); dress();
    if (L.night) { const a0 = Math.atan2(s.z, s.x), d = g.base + 17; towers.forEach((w, i) => { const a = a0 + i * Math.PI / 4, x = Math.cos(a) * d, z = Math.sin(a) * d; w.position.set(x, gh(x, z), z); w.rotation.y = Math.atan2(-x, -z); if (i % 2 === 0) U.fl.value[i / 2].set(x, z); });
      const r = TR.rng(g.seed + 7); for (let i = 0; i < 6; i++) { // the first spot is always on the hole, the others are spread round the green
        const a = a0 + (i + r() * 0.5) * 1.2566, x = i ? Math.cos(a) * g.base * 0.58 : g.hole.x, z = i ? Math.sin(a) * g.base * 0.58 : g.hole.z, w = towers[i ? (Math.round((a - a0) / (Math.PI / 4)) + 1) % 8 : 0].position, l = Math.hypot(x - w.x, z - w.z), dx = (x - w.x) / l, dz = (z - w.z) / l, R = i ? 2.5 + r() * 0.8 : 2.3, L2 = R * (1 + l * 0.018);
        U.sp.value[i].set(x, z, R, L2); U.sd2.value[i].set(dx, dz); beam(i, w.x, w.y + 9, w.z, x, z, dx, dz, R, L2); } }
    const o = [0, 0]; let k = 0, m = 0;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
      const x = spread(i / N * 2 - 1), z = spread(j / N * 2 - 1); TR.grad(g, x, z, o); let y = gh(x, z); for (const b of g.bunkers) { const d = 1 - Math.hypot(x - b.x, z - b.z) / b.r; if (d > 0) y -= 0.5 * Math.min(1, d * 1.8); }
      pos[k++] = x; pos[k++] = y; pos[k++] = z; gr[m++] = o[0]; gr[m++] = o[1];
    }
    geo.attributes.position.needsUpdate = geo.attributes.sl.needsUpdate = true;
    const hy = gh(g.hole.x, g.hole.z); cup.position.set(g.hole.x, hy, g.hole.z); flag.position.set(g.hole.x, hy, g.hole.z);
    plant(g); buildProps(g); setGrid(false); aimR.visible = traceR.visible = idealR.visible = slopeR.visible = lastR.visible = false; ghost(null); feet(null);
  }

  /* ---------- moving things ---------- */
  const qd = new T.Quaternion(), ax = new T.Vector3();
  function sit(m, b) { // put a ball where it is: on the grass, in the air, in water or in the hole
    const y = top(b.x, b.z); m.position.set(b.x, b.wet ? y - TR.BALL_R * 0.35 : b.st === 'air' ? gh(b.x, b.z) + b.y + TR.height(green, green.hole.x, green.hole.z) - TR.height(green, b.x, b.z) : b.st === 'cup' || b.st === 'in' ? cup.position.y + b.y : y + TR.BALL_R, b.z);
  }
  function ghost(b) { ghostM.visible = !!b; if (b) sit(ghostM, b); else ghostR.visible = false; }
  function placeBall(b, dt) {
    sit(ballM, b); const w = Math.hypot(b.wx, b.wz); if (w > 1e-4 && dt) { ax.set(b.wz / w, 0, -b.wx / w); qd.setFromAxisAngle(ax, w * dt / TR.BALL_R); ballM.quaternion.premultiply(qd); }
    U.ball.value.set(b.x, b.z, b.y < TR.BALL_R * 0.5 ? 0 : 1);
  }
  function lineBall(a) { ballM.quaternion.setFromEuler(new T.Euler(-0.5, a, 0, 'YXZ')).multiply(new T.Quaternion().setFromEuler(new T.Euler(0, 0, Math.PI / 2))); }
  let lift = 0, liftTo = 0, bare = false; // bare: a bowling lane, with no hole or flag
  function pin(inHole, now) { liftTo = inHole ? 0 : 1; if (now) lift = liftTo; }
  function setPutter(b, a, back, show) { // back: metres behind the ball
    putter.visible = show; if (!show) return; const d = back + TR.BALL_R + 0.008, x = b.x - Math.sin(a) * d, z = b.z - Math.cos(a) * d;
    putter.position.set(x, gh(x, z) + 0.004 + back * back * 0.12, z); putter.rotation.set(0, a, 0);
  }
  // Looks only: none of these change how the ball rolls. trail 'rainbow' cycles through the colours.
  let metal = 0x9aa4aa, cycle = '';
  const check = document.createElement('canvas'); check.width = 8; check.height = 6; { const x = check.getContext('2d'); for (let i = 0; i < 48; i++) { x.fillStyle = (i % 8 + (i >> 3)) % 2 ? '#fff' : '#111'; x.fillRect(i % 8, i >> 3, 1, 1); } }
  const checkT = new T.CanvasTexture(check); checkT.magFilter = checkT.minFilter = T.NearestFilter; checkT.generateMipmaps = false;
  // putter: [metal, shape, accent, shaft colour]. flag: a colour, or 'check'.
  let worn = null;
  function dress() { // the ball, flag and stick, which change on the Night course: a white ball turns neon, and the flag and stick light up
    if (!worn) return; const { ball: own, flag: f } = worn, dark = U.night.value > 0, ball = dark && own[0] === '#fff' ? NEON.ball : own, neon = !!ball[4], m = cloth.material, map = f === 'check' ? checkT : null, fc = dark && NEON.flag[f] || f;
    paint(ball); ballM.material.map.needsUpdate = true; ballM.material.emissive.set(ball[0]).multiplyScalar(neon ? 0.75 : 0.42); U.glowB.value.set(neon ? ball[0] : 0);
    if (m.map !== map) { m.map = map; m.needsUpdate = true; } m.color.set(map ? 0xffffff : fc); m.emissive.set(map ? dark ? 0x777777 : 0x333333 : fc).multiplyScalar(map ? 1 : dark ? 0.85 : 0.4);
    pole.material.color.set(dark ? NEON.pole : 0xffffff); pole.material.emissive.set(dark ? NEON.pole : 0x777755); poleS.visible = clothS.visible = dark; clothS.material.color.set(map ? 0xffffff : fc); U.glowF.value.set(NEON.pole);
  }
  function look(w) {
    worn = w; dress(); const { putter: p, trail, grip } = w;
    build(p[1]); metal = p[0]; if (!cueCol) head.color.set(metal); accent.color.set(p[2] ?? 0x1b1f23); accent.emissive.set(p[4] ? p[2] : 0).multiplyScalar(0.7); shaftM.color.set(p[3] ?? 0x9aa4aa);
    for (const [m, v] of [[head, metal], [shaftM, p[3] ?? 0x9aa4aa]]) { if (v === 0x9aa4aa) m.specular.set(0xffffff); else m.specular.set(v).multiplyScalar(0.8); }
    cycle = typeof trail === 'string' ? trail : ''; if (!cycle) traceR.material.uniforms.c.value.copy(col(trail)); gripM.color.set(grip);
  }
  function dim(on) { for (const m of [shaftM, head, accent, dark, white]) { m.transparent = on; m.opacity = on ? 0.35 : 1; m.needsUpdate = true; } } // letting go now would cancel the putt
  let cueCol = null, flash = 0; // flash: 1 as the colour changes, fading to 0
  function cue(c = null) { // a colour for the putter head, or none for plain steel
    if (c === cueCol) return; flash = c ? 1 : 0; cueCol = c;
    head.color.set(c || metal); head.emissive.set(c || 0); if (c) halo.material.uniforms.col.value.set(c);
  }
  function feet(f) {
    U.feet.value.set(f ? f.x : 0, f ? f.z : 0, f ? 1 : 0); slopeR.visible = false; if (!f || f.pc < 0.25) return;
    const l = 0.55, p = [], dx = -f.g[0] / f.m, dz = -f.g[1] / f.m; for (let i = 0; i <= 12; i++) p.push([f.x + dx * l * i / 12, f.z + dz * l * i / 12]); slopeR.set(p, 0.03, i => i < 1 ? 0.2 : 1);
    const P = slopeR.geometry.attributes.position; // taper to an arrow head
    for (let i = 7; i <= 12; i++) { const w = (12 - i) / 5 * 0.085; for (let s = 0; s < 2; s++) { P.array[(i * 2 + s) * 3] = p[i][0] + (s ? -dz : dz) * w; P.array[(i * 2 + s) * 3 + 2] = p[i][1] + (s ? dx : -dx) * w; } }
  }
  function resize() {
    W = innerWidth; H = canvas.clientHeight || innerHeight; R.setPixelRatio(Math.min(devicePixelRatio || 1, 2)); R.setSize(W, H, false); cam.aspect = W / H; cam.fov = W / H < 0.62 ? 54 : 46; cam.updateProjectionMatrix(); }
  addEventListener('resize', resize); resize(); if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas); // an iPhone home screen app can grow just after it opens
  const v3 = new T.Vector3(), ray = new T.Raycaster();
  function project(x, z, up = 0) { v3.set(x, top(x, z) + up, z).project(cam); return { x: (v3.x + 1) / 2 * W, y: (1 - v3.y) / 2 * H, on: v3.z < 1 }; }
  function pick(sx, sy) { // march the ray to the ground
    ray.setFromCamera(new T.Vector2(sx / W * 2 - 1, 1 - sy / H * 2), cam); const o = ray.ray.origin, d = ray.ray.direction;
    for (let s = 0.2; s < 60; s += 0.05) { const x = o.x + d.x * s, z = o.z + d.z * s; if (o.y + d.y * s < gh(x, z)) return { x, z }; } return null;
  }
  const still = matchMedia('(prefers-reduced-motion:reduce)').matches;
  function render(dt) {
    t += dt; U.time.value = still ? 0 : t % 1000; lift += (liftTo - lift) * Math.min(1, dt * 5); flag.position.y = cup.position.y + lift * 1.6; pole.material.opacity = cloth.material.opacity = 1 - lift; poleS.material.opacity = clothS.material.opacity = 0.5 * (1 - lift); flag.visible = lift < 0.97 && !bare; U.pole.value = bare ? 0 : 1 - lift;
    if (flag.visible) {
      flag.rotation.y = 0.6 + (still ? 0 : Math.sin(t * 0.5) * 0.15);
      for (let i = 0; i < cp.count; i++) { const x = cp0[i * 3] + 0.25, k = still ? 0 : t * 5; cp.setXYZ(i, x + 0.01, cp0[i * 3 + 1] - x * x * 0.25, Math.sin(x * 11 - k) * 0.09 * x * 2); } cp.needsUpdate = true;
    }
    if (beads.visible) {
      const k = t; for (let i = 0; i < segs.length; i++) { const s = segs[i]; let f = (s[4] * k + i * 0.37) % 1; if (f < 0) f += 1; if (Math.abs(s[4]) < 0.03) f = 0.5; f = (f - 0.5) * 0.6; const x = s[0] + s[2] * f, z = s[1] + s[3] * f; bpA[i * 3] = x; bpA[i * 3 + 1] = gh(x, z) + 0.012; bpA[i * 3 + 2] = z; } bg.attributes.position.needsUpdate = true;
    }
    flash = Math.max(0, flash - dt * 2.5); head.emissiveIntensity = 0.55 + flash; halo.visible = !!cueCol; halo.material.uniforms.a.value = 0.5 + flash; { const w = still ? 0 : flash * 0.45; halo.scale.set(0.34 + w, 1, 0.24 + w); }
    if (cycle && traceR.visible) { const c = traceR.material.uniforms.c.value; if (cycle === 'fire') c.setHSL(0.045 + 0.045 * Math.sin(t * 9), 1, 0.55); else if (cycle === 'neon') c.setHSL(0.7 + 0.2 * Math.sin(t * 3), 1, 0.62); else c.setHSL(t * 0.25 % 1, 0.9, 0.62); }
    if (!still) poolT.offset.x = t * 0.03 % 1; ripple = Math.min(1, ripple + dt * 1.3); ring.visible = ripple < 1; ring.scale.setScalar(0.03 + ripple * 0.22); ring.material.opacity = 1 - ripple;
    R.render(scene, cam);
  }
  return { cam, load, render, placeBall, lineBall, pin, setPutter, cue, dim, setGrid, feet, project, pick, gh, aimR, traceR, idealR, lastR, potR, ghostR, ghost, look, HEADS, setTable, drawTable, splash, size: () => [W, H] };
})();

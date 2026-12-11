/* Soakstride — 3D world renderer (three.js r128). Own low-poly cartoon models built in code, no external assets.
   The 2D game (game.js) keeps all logic, HUD and menus; this file only draws the world between the sky layer and the HUD layer.
   Projection matches game.js P(x,y,z) exactly, so 2D particles / floating texts line up with the 3D objects. */
(function () {
  'use strict';
  const T = window.THREE;
  if (!T) { window.World3D = null; return; }
  const TAU = Math.PI * 2;
  let R3 = null, scene, cam, sun, hemi, fill, canvas, K = null, Q = 2, gfx = 'auto';
  let lastLay = '', curCrew = '', player = null, sprayIM = null, shieldM = null;
  const live = new Map(); // ob/b -> mesh
  const pool = {};        // kind -> [mesh]
  const mats = {};
  const store = {
    get(k, d) { try { const v = localStorage.getItem('soakstride_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('soakstride_' + k, JSON.stringify(v)); } catch (e) {} }
  };
  function guessQ() {
    const hc = navigator.hardwareConcurrency || 4, dm = navigator.deviceMemory || 4, mob = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent);
    if (hc <= 4 || dm <= 2) return 0; if (mob && (hc <= 6 || dm <= 4)) return 1; return 2;
  }
  const QN = ['low', 'med', 'high'];

  // ---------- materials / helpers ----------
  function lam(c, o) { const k = 'l' + c + (o ? JSON.stringify(o) : ''); if (!mats[k]) mats[k] = new T.MeshLambertMaterial(Object.assign({ color: c }, o || {})); return mats[k]; }
  function bas(c, o) { const k = 'b' + c + (o ? JSON.stringify(o) : ''); if (!mats[k]) mats[k] = new T.MeshBasicMaterial(Object.assign({ color: c }, o || {})); return mats[k]; }
  function mesh(geo, mat, x, y, z, rx, ry, rz, sx, sy, sz) {
    const m = new T.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.rotation.set(rx || 0, ry || 0, rz || 0);
    if (sx) m.scale.set(sx, sy || sx, sz || sx); m.castShadow = true; return m;
  }
  const G = {
    box: new T.BoxGeometry(1, 1, 1), sph: new T.SphereGeometry(1, 14, 10), sphL: new T.SphereGeometry(1, 8, 6), cyl: new T.CylinderGeometry(1, 1, 1, 14),
    cyl6: new T.CylinderGeometry(1, 1, 1, 6), cone: new T.ConeGeometry(1, 1, 12), cone4: new T.ConeGeometry(1, 1, 4), cone7: new T.ConeGeometry(1, 1, 7),
    tor: new T.TorusGeometry(1, 0.25, 8, 20), dode: new T.DodecahedronGeometry(1, 0), oct: new T.OctahedronGeometry(1, 0)
  };
  // flame body: lathe profile (round bottom, pointy top)
  G.flame = (() => { const pts = []; for (let i = 0; i <= 14; i++) { const a = i / 14; const y = a * 1.25; const r = Math.sin(Math.min(1, a * 1.9) * Math.PI * 0.5) * (1 - a) * 0.8 + (a < 0.3 ? 0 : 0); pts.push(new T.Vector2(Math.max(0.001, r), y)); } return new T.LatheGeometry(pts, 16); })();
  function canvasTex(w, h, draw, rep) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); if (rep) { t.wrapS = t.wrapT = T.RepeatWrapping; } t.anisotropy = 4; return t; }

  // ---------- init ----------
  function init(cv, consts) {
    K = consts; canvas = cv;
    gfx = store.get('gfx', 'auto'); Q = gfx === 'auto' ? guessQ() : Math.max(0, QN.indexOf(gfx));
    try { R3 = new T.WebGLRenderer({ canvas, antialias: Q >= 1, alpha: true, powerPreference: 'high-performance' }); }
    catch (e) { R3 = null; return false; }
    if (!R3.getContext()) { R3 = null; return false; }
    R3.setClearColor(0x000000, 0);
    R3.shadowMap.enabled = true; R3.shadowMap.type = T.PCFSoftShadowMap;
    scene = new T.Scene();
    scene.fog = new T.Fog(0xcdeeff, K.FAR * 0.55, K.FAR * 1.02);
    cam = new T.PerspectiveCamera(50, 1, 0.3, K.FAR + K.CD + 60);
    hemi = new T.HemisphereLight(0xffffff, 0x8a9a7a, 0.62); scene.add(hemi);
    sun = new T.DirectionalLight(0xfff4e0, 0.75); sun.position.set(-6, 14, 6); sun.target.position.set(0, 0, -8); scene.add(sun, sun.target);
    sun.shadow.camera.left = -9; sun.shadow.camera.right = 9; sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -14; sun.shadow.camera.near = 1; sun.shadow.camera.far = 50; sun.shadow.bias = -0.0008;
    fill = new T.DirectionalLight(0xbfd8ff, 0.22); fill.position.set(5, 6, 8); scene.add(fill);
    buildGround();
    // water spray: instanced droplets along a curve
    sprayIM = new T.InstancedMesh(G.sphL, new T.MeshBasicMaterial({ color: 0xbfe8ff, transparent: true, opacity: 0.85, fog: true }), 34); sprayIM.frustumCulled = false; sprayIM.count = 0; scene.add(sprayIM);
    applyQuality();
    return true;
  }
  function applyQuality() {
    if (!R3) return;
    const dpr = window.devicePixelRatio || 1;
    R3.setPixelRatio([Math.min(dpr, 1), Math.min(dpr, 1.5), Math.min(dpr, 2)][Q]);
    sun.castShadow = Q > 0; const ms = [512, 1024, 2048][Q];
    if (sun.shadow.mapSize.x !== ms) { sun.shadow.mapSize.set(ms, ms); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
    scene.fog.far = K.FAR * (Q === 0 ? 0.8 : 1.02); scene.fog.near = scene.fog.far * 0.55;
    lastLay = '';
  }
  function setGfx(v) { gfx = v; store.set('gfx', v); Q = v === 'auto' ? guessQ() : Math.max(0, QN.indexOf(v)); applyQuality(); }
  let fAcc = 0, fN = 0, autoChecks = 0;
  function autoTune(raw) {
    if (gfx !== 'auto' || Q === 0 || autoChecks > 6 || raw > 0.2 || document.hidden) return;
    fAcc += raw; fN++;
    if (fAcc >= 2.5) { const fps = fN / fAcc; fAcc = 0; fN = 0; autoChecks++; if (fps < 45) { Q--; applyQuality(); } }
  }

  // ---------- ground: grass, sidewalks, road (textures scroll with the distance) ----------
  let road, walkL, walkR, grass, curbL, curbR, roadTex, walkTex, grassTex, lampN = 0, lampPole, lampArm, lampBulb;
  const _o = new T.Object3D();
  function buildGround() {
    roadTex = canvasTex(256, 512, (c, w, h) => {
      c.fillStyle = '#5a6272'; c.fillRect(0, 0, w, h);
      for (let i = 0; i < 900; i++) { c.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.05)' : 'rgba(0,0,0,0.07)'; c.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
      c.fillStyle = 'rgba(255,255,255,0.85)'; for (const lx of [w / 3, w * 2 / 3]) { c.fillRect(lx - 3, 0, 6, h * 0.43); }
      c.fillStyle = 'rgba(255,255,255,0.55)'; c.fillRect(4, 0, 4, h); c.fillRect(w - 8, 0, 4, h);
    }, true);
    walkTex = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#d8d2c4'; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(0,0,0,0.13)'; c.lineWidth = 3; for (let i = 0; i <= 2; i++) { c.beginPath(); c.moveTo(0, i * h / 2); c.lineTo(w, i * h / 2); c.stroke(); } c.beginPath(); c.moveTo(w / 2, 0); c.lineTo(w / 2, h); c.stroke(); }, true);
    grassTex = canvasTex(128, 128, (c, w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { c.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.2)'; c.fillRect(Math.random() * w, Math.random() * h, 3, 3); } }, true);
    const L = K.FAR + K.CD + 40;
    const plane = (w, mat) => { const m = new T.Mesh(new T.PlaneGeometry(w, L), mat); m.rotation.x = -Math.PI / 2; m.position.z = -L / 2 + K.CD + 2; m.receiveShadow = true; scene.add(m); return m; };
    road = plane(K.RW * 2, new T.MeshLambertMaterial({ map: roadTex }));
    roadTex.repeat.set(1, L / 7.2);
    walkTex.repeat.set(1, L / 2.5);
    walkL = plane(K.SW, new T.MeshLambertMaterial({ map: walkTex })); walkL.position.set(-(K.RW + K.SW / 2), 0.12, walkL.position.z);
    walkR = plane(K.SW, walkL.material); walkR.position.set(K.RW + K.SW / 2, 0.12, walkL.position.z);
    grassTex.repeat.set(30, L / 4);
    grass = plane(240, new T.MeshLambertMaterial({ map: grassTex, color: 0x7ac65a })); grass.position.y = -0.04;
    const cg = new T.BoxGeometry(0.25, 0.16, L);
    curbL = new T.Mesh(cg, lam(0xeeeae0)); curbL.position.set(-(K.RW + 0.12), 0.06, walkL.position.z); curbL.receiveShadow = true;
    curbR = curbL.clone(); curbR.position.x = K.RW + 0.12; scene.add(curbL, curbR);
    // street lamps along both sidewalks (instanced, scroll with the distance)
    lampN = 12;
    const pole = new T.CylinderGeometry(0.07, 0.09, 4.2, 6); pole.translate(0, 2.1, 0);
    const arm = new T.BoxGeometry(0.9, 0.08, 0.08); arm.translate(-0.4, 4.15, 0);
    lampPole = new T.InstancedMesh(pole, lam(0x4a5468), lampN); lampArm = new T.InstancedMesh(arm, lam(0x4a5468), lampN);
    lampBulb = new T.InstancedMesh(new T.SphereGeometry(0.2, 10, 8), new T.MeshBasicMaterial({ color: 0xfff1c0 }), lampN);
    for (const m of [lampPole, lampArm, lampBulb]) { m.frustumCulled = false; scene.add(m); }
    lampPole.castShadow = true;
  }
  const _ca = new T.Color(), _cb = new T.Color(), BASE_ROAD = new T.Color('#5a6272'), BASE_WALK = new T.Color('#d8d2c4');
  function rel(c, b) { c.r = Math.min(1.6, c.r / b.r); c.g = Math.min(1.6, c.g / b.g); c.b = Math.min(1.6, c.b / b.b); }
  function zoneLook(Z, nextZ, k) {
    // colours of the current zone, blended into the next one near the border
    const mix = (a, b) => _ca.set(a).lerp(_cb.set(b), k).getHex();
    road.material.color.setHex(mix(Z.road[0], nextZ.road[0])); rel(road.material.color, BASE_ROAD);
    walkL.material.color.setHex(mix(Z.walk, nextZ.walk)); rel(walkL.material.color, BASE_WALK);
    grass.material.color.setHex(mix(Z.ground, nextZ.ground));
    const fogC = mix(Z.sky[1], nextZ.sky[1]); scene.fog.color.setHex(fogC);
    const night = (Z.night ? 1 - k : 0) + (nextZ.night ? k : 0), lava = (Z.kind === 'rock' ? 1 - k : 0) + (nextZ.kind === 'rock' ? k : 0);
    lampBulb.material.color.setRGB(1, 0.94 - night * 0.1, 0.75 - night * 0.35);
    hemi.intensity = 0.62 - night * 0.3; sun.intensity = 0.75 - night * 0.45; fill.intensity = 0.22 + night * 0.1;
    sun.color.setRGB(1, 0.96 - lava * 0.15, 0.88 - lava * 0.3); hemi.color.setRGB(1 - night * 0.35, 1 - night * 0.3, 1);
  }

  // ---------- models ----------
  function flameModel(big) {
    const g = new T.Group();
    const o = mesh(G.flame, bas(0xff7a1a, { fog: true }), 0, 0, 0, 0, 0, 0, 1, 1, 1); o.castShadow = false;
    const m = mesh(G.flame, bas(0xffb52e), 0, 0.02, 0.06, 0, 0, 0, 0.72, 0.8, 0.72); m.castShadow = false;
    const i = mesh(G.flame, bas(0xfff07a), 0, 0.03, 0.12, 0, 0, 0, 0.42, 0.55, 0.42); i.castShadow = false;
    g.add(o, m, i);
    for (const sd of [-1, 1]) { g.add(mesh(G.sph, bas(0xffffff), sd * 0.15, 0.42, 0.5, 0, 0, 0, 0.09)); g.add(mesh(G.sph, bas(0x3a1204), sd * 0.15, 0.42, 0.57, 0, 0, 0, 0.05)); }
    const mouth = mesh(G.sph, bas(0x7a2004), 0, 0.3, 0.55, 0, 0, 0, 0.07, 0.04, 0.03); g.add(mouth);
    if (big) for (const sd of [-1, 1]) g.add(mesh(G.box, bas(0x7a2004), sd * 0.16, 0.55, 0.56, 0, 0, sd * 0.45, 0.2, 0.035, 0.03));
    const gl = sprite(glowTex(), 2.2); gl.position.set(0, 0.55, -0.1); gl.material.depthWrite = false; gl.material.opacity = 0.75; g.add(gl);
    g.userData.layers = [o, m, i];
    return g;
  }
  function catModel(br) {
    const g = new T.Group(), c0 = br.c[0], c1 = br.c[1];
    const body = mesh(G.sph, lam(c0), 0, 0.3, 0, 0, 0, 0, 0.26, 0.24, 0.36); g.add(body);
    const head = mesh(G.sph, lam(c0), 0, 0.58, 0.22, 0, 0, 0, 0.22); g.add(head);
    for (const sd of [-1, 1]) {
      g.add(mesh(G.cone4, lam(c1), sd * 0.13, 0.8, 0.2, 0, Math.PI / 4, sd * -0.25, 0.08, 0.14, 0.08));
      g.add(mesh(G.sph, bas(br.eye ? new T.Color(br.eye).getHex() : 0x2a3a2a), sd * 0.08, 0.62, 0.41, 0, 0, 0, 0.04, 0.05, 0.03));
      for (const fz of [-0.18, 0.18]) g.add(mesh(G.cyl, lam(c1), sd * 0.12, 0.08, fz, 0, 0, 0, 0.06, 0.16, 0.06));
    }
    g.add(mesh(G.sph, lam(0xff8ab0), 0, 0.56, 0.43, 0, 0, 0, 0.03, 0.025, 0.02));
    if (br.pat === 'tux' || br.pat === 'points' || br.pat === 'calico') g.add(mesh(G.sph, lam(br.pat === 'points' ? 0x6a4a3a : 0xffffff), 0, 0.34, 0.2, 0, 0, 0, 0.16, 0.16, 0.14));
    if (br.pat === 'calico') g.add(mesh(G.sph, lam(0xff9a3a), 0.12, 0.42, -0.1, 0, 0, 0, 0.14, 0.1, 0.16));
    if (br.pat === 'spots' || br.pat === 'tabby') for (let k = 0; k < 3; k++) g.add(mesh(G.sph, lam(c1), (k - 1) * 0.1, 0.52, -0.12 + k * 0.08, 0, 0, 0, 0.07, 0.03, 0.05));
    const tail = mesh(G.cyl, lam(c1), 0, 0.5, -0.38, -0.6, 0, 0, 0.045, 0.42, 0.045); g.add(tail); g.userData.tail = tail;
    if (br.acc === 'collar' || br.acc === 'bell') g.add(mesh(G.tor, lam(br.acc === 'bell' ? 0x3a8ae0 : 0xe0303a), 0, 0.45, 0.2, Math.PI / 2 - 0.3, 0, 0, 0.14, 0.14, 0.3));
    if (br.acc === 'bell') g.add(mesh(G.sph, lam(0xffd23a), 0, 0.4, 0.34, 0, 0, 0, 0.04));
    if (br.acc === 'bow') for (const sd of [-1, 1]) g.add(mesh(G.cone4, lam(0xff5a9a), sd * 0.07, 0.8, 0.28, 0, 0, sd * Math.PI / 2, 0.05, 0.1, 0.05));
    if (br.acc === 'crown') g.add(mesh(G.cyl6, lam(0xffd23a, { emissive: 0x553300 }), 0, 0.84, 0.22, 0, 0, 0, 0.09, 0.07, 0.09));
    g.traverse(m => { if (m.isMesh) m.castShadow = true; });
    return g;
  }
  const bubbleTex = {};
  function iconTex(key, draw) { if (!bubbleTex[key]) bubbleTex[key] = canvasTex(128, 128, (c, w, h) => draw(c, w, h)); return bubbleTex[key]; }
  function emojiTex(e, bg) { return iconTex('e' + e + bg, (c, w, h) => { if (bg) { c.fillStyle = bg; c.beginPath(); c.arc(64, 64, 58, 0, TAU); c.fill(); c.lineWidth = 8; c.strokeStyle = '#fff'; c.stroke(); } c.font = '72px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fff'; c.fillText(e, 64, 70); }); }
  function textTex(s, bg, fg) { return iconTex('t' + s + bg, (c) => { c.fillStyle = bg; c.beginPath(); c.arc(64, 64, 58, 0, TAU); c.fill(); c.lineWidth = 8; c.strokeStyle = '#fff'; c.stroke(); c.font = '900 64px "Trebuchet MS",sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 10; c.strokeStyle = '#8a5208'; c.strokeText(s, 64, 68); c.fillStyle = fg; c.fillText(s, 64, 68); }); }
  function glowTex() { return iconTex('glow', (c, w, h) => { const gr = c.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(255,200,80,0.9)'); gr.addColorStop(0.4, 'rgba(255,130,40,0.45)'); gr.addColorStop(1, 'rgba(255,100,20,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }); }
  function sprite(tex, s) { const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: true })); sp.scale.set(s, s, 1); return sp; }
  const carCols = [0x4a8aff, 0xff6a8a, 0x5ac86a, 0xffb03a, 0xb07aff, 0xe8e8f0];
  function model(kind, ob) {
    const g = new T.Group();
    switch (kind) {
      case 'coin': {
        const c = mesh(G.cyl, lam(0xffc21a, { emissive: 0x6a4000 }), 0, 0, 0, Math.PI / 2, 0, 0, 0.32, 0.08, 0.32); g.add(c);
        g.add(mesh(G.cyl, lam(0xfff07a, { emissive: 0x5a4a00 }), 0, 0, 0.045, Math.PI / 2, 0, 0, 0.2, 0.01, 0.2)); g.userData.spin = true; break; }
      case 'fire': case 'boss': { const f = flameModel(kind === 'boss'); g.add(f); g.userData.flame = f; break; }
      case 'wfire': { const f = flameModel(false); g.add(f); g.userData.flame = f;
        const glow = new T.Mesh(new T.PlaneGeometry(1.8, 1.6), bas(0xff8a2a, { transparent: true, opacity: 0.45, depthWrite: false })); glow.position.set(0, 0.4, 0); g.add(glow); g.userData.glow = glow; break; }
      case 'cat': break; // built per breed
      case 'cone': {
        g.add(mesh(G.box, lam(0xe8601a), 0, 0.03, 0, 0, 0, 0, 0.62, 0.06, 0.62));
        g.add(mesh(G.cone, lam(0xff8a2a), 0, 0.45, 0, 0, 0, 0, 0.26, 0.84, 0.26));
        g.add(mesh(G.cyl, lam(0xffffff), 0, 0.5, 0, 0, 0, 0, 0.165, 0.14, 0.165)); break; }
      case 'barrier': {
        for (const sd of [-1, 1]) { g.add(mesh(G.box, lam(0x8a8a96), sd * 0.9, 0.37, 0, 0, 0, 0, 0.08, 0.74, 0.08)); g.add(mesh(G.box, lam(0x6a6a76), sd * 0.9, 0.02, 0, 0, 0, 0, 0.3, 0.04, 0.4)); }
        const tex = iconTex('stripe', (c, w, h) => { c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.fillStyle = '#ff3a3a'; for (let i = -4; i < 8; i++) { c.beginPath(); c.moveTo(i * 32, h); c.lineTo(i * 32 + 16, h); c.lineTo(i * 32 + 48, 0); c.lineTo(i * 32 + 32, 0); c.fill(); } });
        g.add(mesh(G.box, new T.MeshLambertMaterial({ map: tex }), 0, 0.62, 0, 0, 0, 0, 2.05, 0.32, 0.08));
        const l1 = mesh(G.sph, bas(0xffd23a), -0.9, 0.82, 0, 0, 0, 0, 0.07), l2 = mesh(G.sph, bas(0xffd23a), 0.9, 0.82, 0, 0, 0, 0, 0.07); g.add(l1, l2); g.userData.lights = [l1, l2]; break; }
      case 'pipe': {
        for (const sd of [-1, 1]) g.add(mesh(G.box, lam(0x6a7a8a), sd * 1.05, 0.87, 0, 0, 0, 0, 0.12, 1.75, 0.12));
        g.add(mesh(G.cyl, lam(0x5aa0e8), 0, 1.45, 0, 0, 0, Math.PI / 2, 0.3, 2.3, 0.3));
        g.add(mesh(G.cyl, lam(0xffd23a), 0, 1.45, 0, 0, 0, Math.PI / 2, 0.31, 0.22, 0.31));
        for (const sd of [-1, 1]) g.add(mesh(G.cyl, lam(0x3a7ac8), sd * 1.12, 1.45, 0, 0, 0, Math.PI / 2, 0.36, 0.1, 0.36));
        const drip = mesh(G.sph, bas(0x9ad8ff), 0.4, 1.1, 0, 0, 0, 0, 0.06, 0.09, 0.06); drip.castShadow = false; g.add(drip); g.userData.drip = drip; break; }
      case 'car': {
        const col = carCols[Math.floor(Math.random() * carCols.length)];
        g.add(mesh(G.box, lam(col), 0, 0.55, 0, 0, 0, 0, 1.75, 0.6, 3.6));
        g.add(mesh(G.box, lam(new T.Color(col).multiplyScalar(0.9).getHex()), 0, 1.08, -0.2, 0, 0, 0, 1.5, 0.52, 1.9));
        g.add(mesh(G.box, lam(0xbfe6ff, { emissive: 0x1a3040 }), 0, 1.1, 0.76, 0.35, 0, 0, 1.36, 0.42, 0.05));
        g.add(mesh(G.box, lam(0xbfe6ff, { emissive: 0x1a3040 }), 0, 1.1, -1.16, -0.35, 0, 0, 1.36, 0.42, 0.05));
        for (const sd of [-1, 1]) { g.add(mesh(G.box, bas(0xff3a3a), sd * 0.66, 0.68, 1.81, 0, 0, 0, 0.34, 0.14, 0.03)); for (const zz of [-1.15, 1.15]) g.add(mesh(G.cyl, lam(0x222228), sd * 0.86, 0.32, zz, 0, 0, Math.PI / 2, 0.32, 0.22, 0.32)); }
        g.add(mesh(G.box, lam(0xf4f4f4), 0, 0.42, 1.81, 0, 0, 0, 0.5, 0.14, 0.03));
        g.add(mesh(G.box, lam(0x9aa0ac), 0, 0.27, 1.82, 0, 0, 0, 1.7, 0.12, 0.06)); break; }
      case 'hydrant': {
        g.add(mesh(G.cyl, lam(0xe8301e), 0, 0.42, 0, 0, 0, 0, 0.21, 0.74, 0.21));
        g.add(mesh(G.sph, lam(0xe8301e), 0, 0.8, 0, 0, 0, 0, 0.21, 0.17, 0.21));
        g.add(mesh(G.cyl, lam(0xc8201a), 0, 0.55, 0, 0, 0, Math.PI / 2, 0.08, 0.66, 0.08));
        g.add(mesh(G.cyl, lam(0xffd23a), 0, 0.08, 0, 0, 0, 0, 0.27, 0.08, 0.27));
        g.add(mesh(G.cyl, lam(0xffd23a), 0, 0.96, 0, 0, 0, 0, 0.06, 0.08, 0.06));
        const sp = sprite(emojiTex('💧', '#4ab0ff'), 0.55); sp.position.set(0, 1.7, 0); g.add(sp); g.userData.bob = sp; break; }
      case 'pow': {
        const p = ob.p, bg = { magnet: '#e0405a', shield: '#3a8ae0', x2: '#e8a810', foam: '#7ad0ff' }[p];
        const tex = p === 'x2' ? textTex('x2', bg, '#fff') : emojiTex({ magnet: '🧲', shield: '⛑️', foam: '🫧' }[p] || '⭐', bg);
        const sp = sprite(tex, 0.85); g.add(sp);
        const b = new T.Mesh(G.sph, new T.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.25, emissive: 0x334455, depthWrite: false })); b.scale.setScalar(0.52); g.add(b); g.userData.bob = g; break; }
    }
    return g;
  }
  function getMesh(ob) {
    let kind = ob.k; if (kind === 'pow') kind = 'pow_' + ob.p; if (kind === 'cat') kind = 'cat_' + (ob.c | 0);
    const pl = pool[kind] || (pool[kind] = []);
    let m = pl.pop();
    if (!m) {
      if (ob.k === 'cat') { m = new T.Group(); const c = catModel(K.BREEDS[ob.c | 0] || K.BREEDS[0]); m.add(c); m.userData.cat = c; const h = sprite(emojiTex('❤️', 'rgba(255,255,255,0.95)'), 0.42); h.position.set(0, 1.25, 0); m.add(h); m.userData.heart = h; }
      else m = model(ob.k, ob);
      m.userData.kind = kind;
      if (ob.k === 'wfire') { const c = catModel(K.BREEDS[0]); c.scale.setScalar(0.7); m.add(c); m.userData.peek = c; }
    }
    if (ob.k === 'wfire' && ob.cat && m.userData.peekC !== ob.cat) { m.remove(m.userData.peek); const c = catModel(K.BREEDS[ob.cat - 1] || K.BREEDS[0]); c.scale.setScalar(0.7); m.add(c); m.userData.peek = c; m.userData.peekC = ob.cat; }
    scene.add(m); return m;
  }
  function release(key) { const m = live.get(key); if (!m) return; scene.remove(m); live.delete(key); if (m.userData.bld) { disposeBld(m); return; } (pool[m.userData.kind] || (pool[m.userData.kind] = [])).push(m); }

  // ---------- buildings ----------
  function buildBld(b, Z, night) {
    const g = new T.Group(); g.userData.bld = true;
    const len = b.z1 - b.z0, sd = b.side, X = sd * K.FX, depth = 7;
    const add = (m) => { m.castShadow = Q >= 2; m.receiveShadow = true; g.add(m); return m; };
    if (b.kind === 'trees') {
      const n = Math.max(1, Math.round(len / 2.6)), col = new T.Color(b.col);
      for (let i = 0; i < n; i++) {
        const z = -(i + 0.5) * len / n, x = sd * (K.FX + 0.8 + ((i * 7 + b.seed) % 3) * 0.9), h = b.h;
        add(mesh(G.cyl6, lam(0x7a4a2a), x, h * 0.18, z, 0, 0, 0, 0.18, h * 0.36, 0.18));
        for (let k = 0; k < 3; k++) add(mesh(G.cone7, lam(col.clone().multiplyScalar(0.85 + k * 0.15).getHex()), x, h * (0.38 + k * 0.2), z, 0, k, 0, 1.25 - k * 0.3, h * 0.42, 1.25 - k * 0.3));
      }
      return g;
    }
    if (b.kind === 'rock') {
      add(mesh(G.dode, lam(new T.Color(b.col).getHex(), { flatShading: true }), X + sd * 2.2, b.h * 0.45, -len / 2, 0.3, b.seed, 0.2, 2.6, b.h * 0.75, len * 0.55));
      if (b.seed % 3 < 1) add(mesh(G.dode, lam(0x6a3a2a, { flatShading: true }), X + sd * 0.4, 0.5, -len * 0.3, 0, b.seed, 0, 0.7));
      return g;
    }
    const col = new T.Color(b.col);
    add(mesh(G.box, lam(col.getHex()), X + sd * depth / 2, b.h / 2, -len / 2, 0, 0, 0, depth, b.h, len));
    add(mesh(G.box, lam(col.clone().multiplyScalar(0.72).getHex()), X + sd * 0.03, 0.45, -len / 2, 0, 0, 0, 0.08, 0.9, len + 0.02)).castShadow = false;
    if (b.kind === 'house') { // pitched roof
      const r = add(mesh(G.cyl, lam(new T.Color(b.roof).getHex()), X + sd * depth / 2, b.h + 0.9, -len / 2, Math.PI / 2, 0, 0, 1, len + 0.3, 1));
      r.geometry = new T.CylinderGeometry(depth * 0.62, depth * 0.62, 1, 3); r.rotation.set(-Math.PI / 2, 0, 0); r.scale.set(1, len + 0.3, 0.32); r.position.y = b.h + 0.6;
    } else add(mesh(G.box, lam(col.clone().multiplyScalar(0.78).getHex()), X + sd * depth / 2, b.h + 0.12, -len / 2, 0, 0, 0, depth + 0.2, 0.24, len + 0.2));
    if (b.kind === 'tower') add(mesh(G.box, lam(0x8a90a0), X + sd * depth * 0.6, b.h + 0.6, -len * 0.5, 0, 0, 0, 1.2, 1, 1.2));
    // windows (one merged mesh) on the facade facing the road
    const cols = Math.max(1, Math.floor(len / 2.2)), cw = len / cols, pos = [], colA = [];
    const lit = night ? [1, 0.88, 0.54] : [0.75, 0.9, 1], dark = night ? [0.16, 0.19, 0.31] : [0.54, 0.72, 0.85];
    const quad = (z0, z1, y0, y1, c) => { const x = X - sd * 0.01; const v = [[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z0], [x, y1, z1], [x, y0, z1]]; for (const p of v) { pos.push(p[0], p[1], p[2]); colA.push(c[0], c[1], c[2]); } };
    for (const w of b.wins) { const z0 = -(w.c * cw + cw * 0.25), z1 = z0 - cw * 0.5, y0 = 1.4 + w.r * 2.6; quad(z0 + 0.06, z1 - 0.06, y0 - 0.06, y0 + 1.46, [1, 1, 1]); quad(z0, z1, y0, y0 + 1.4, w.lit ? lit : dark); }
    if (b.kind === 'house' || b.kind === 'ware') { const z0 = -len * 0.45, z1 = z0 - (b.kind === 'ware' ? 2.4 : 1.1), h = b.kind === 'ware' ? 2.6 : 2.1; quad(z0, z1, 0, h, b.kind === 'ware' ? [0.48, 0.5, 0.56] : [0.54, 0.35, 0.23]); }
    if (pos.length) {
      const geo = new T.BufferGeometry(); geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new T.Float32BufferAttribute(colA, 3));
      const wm = new T.Mesh(geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: true })); wm.userData.own = true; g.add(wm);
    }
    // little awning / balcony details
    if (b.kind === 'house' && len > 6.5) add(mesh(G.box, lam(new T.Color(b.roof).getHex()), X - sd * 0.35, 2.35, -len * 0.45 - 0.55, 0, 0, sd * 0.25, 0.8, 0.08, 1.6));
    return g;
  }
  function disposeBld(g) { g.traverse(m => { if (m.isMesh && m.userData.own) { m.geometry.dispose(); m.material.dispose(); } if (m.isMesh && m.geometry !== G.box && m.geometry !== G.cyl && m.geometry !== G.cone7 && m.geometry !== G.cyl6 && m.geometry !== G.dode && !m.userData.own && m.geometry.parameters && m.geometry.parameters.radialSegments === 3) m.geometry.dispose(); }); }

  // ---------- player ----------
  function buildPlayer(C, tone) {
    if (player) { scene.remove(player.g); }
    const g = new T.Group(), body = new T.Group(); g.add(body);
    const coat = lam(new T.Color(C.coat[0]).getHex()), coat2 = lam(new T.Color(C.coat[1]).getHex()), stripe = lam(new T.Color(C.stripe).getHex(), { emissive: 0x222222 });
    const helm = lam(new T.Color(C.helm[0]).getHex()), helm2 = lam(new T.Color(C.helm[1]).getHex()), skin = lam(new T.Color(tone).getHex()), pants = lam(0x3a3a5a), boot = lam(0x2a2a34);
    const legs = [];
    for (const sd of [-1, 1]) {
      const hip = new T.Group(); hip.position.set(sd * 0.17, 0.72, 0); body.add(hip);
      hip.add(mesh(G.cyl, pants, 0, -0.3, 0, 0, 0, 0, 0.12, 0.6, 0.12));
      hip.add(mesh(G.cyl, stripe, 0, -0.42, 0, 0, 0, 0, 0.125, 0.06, 0.125));
      hip.add(mesh(G.box, boot, 0, -0.64, -0.05, 0, 0, 0, 0.24, 0.16, 0.34));
      legs.push(hip);
    }
    const torso = new T.Group(); torso.position.y = 0.72; body.add(torso);
    torso.add(mesh(G.cyl, coat, 0, 0.42, 0, 0, 0, 0, 0.36, 0.8, 0.3));
    torso.add(mesh(G.sph, coat, 0, 0.8, 0, 0, 0, 0, 0.36, 0.14, 0.3));
    torso.add(mesh(G.cyl, stripe, 0, 0.22, 0, 0, 0, 0, 0.37, 0.08, 0.31));
    torso.add(mesh(G.cyl, coat2, 0, 0.03, 0, 0, 0, 0, 0.37, 0.1, 0.31));
    const arms = [];
    for (const sd of [-1, 1]) {
      const sh = new T.Group(); sh.position.set(sd * 0.42, 0.72, 0); torso.add(sh);
      sh.add(mesh(G.cyl, coat2, 0, -0.25, 0, 0, 0, 0, 0.1, 0.5, 0.1));
      sh.add(mesh(G.cyl, stripe, 0, -0.38, 0, 0, 0, 0, 0.105, 0.05, 0.105));
      sh.add(mesh(G.sph, lam(0xffd23a), 0, -0.52, 0, 0, 0, 0, 0.09));
      arms.push(sh);
    }
    // nozzle in the right hand, pointing forward
    const noz = mesh(G.cyl, lam(0x9aa0ac), 0, -0.7, 0, 0, 0, 0, 0.05, 0.3, 0.05); arms[1].add(noz);
    // backpack tank (we see it from behind) with the water level inside
    const tank = new T.Group(); tank.position.set(0, 0.45, 0.3); torso.add(tank);
    tank.add(mesh(G.cyl, new T.MeshLambertMaterial({ color: 0xe8f0fa, transparent: true, opacity: 0.55 }), 0, 0, 0, 0, 0, 0, 0.22, 0.7, 0.16));
    const water = mesh(G.cyl, lam(0x3a9ae8, { emissive: 0x0a2a4a }), 0, -0.34, 0, 0, 0, 0, 0.19, 1, 0.13); water.castShadow = false; tank.add(water);
    tank.add(mesh(G.cyl, lam(0x2a3a54), 0, 0.37, 0, 0, 0, 0, 0.23, 0.06, 0.17)); tank.add(mesh(G.cyl, lam(0x2a3a54), 0, -0.37, 0, 0, 0, 0, 0.23, 0.06, 0.17));
    tank.add(mesh(G.tor, lam(0xffd23a), 0.18, 0.4, -0.05, 0, Math.PI / 2, 0, 0.2, 0.2, 0.25));
    // head + helmet
    const head = new T.Group(); head.position.y = 1.08; torso.add(head);
    head.add(mesh(G.sph, skin, 0, 0.18, 0, 0, 0, 0, 0.26));
    head.add(mesh(G.sph, lam(new T.Color(C.hair).getHex()), 0, 0.14, 0.08, 0, 0, 0, 0.24, 0.22, 0.2));
    head.add(mesh(G.sph, helm, 0, 0.3, 0, 0, 0, 0, 0.3, 0.24, 0.3));
    head.add(mesh(G.cyl, helm2, 0, 0.27, 0.06, 0, 0, 0, 0.44, 0.04, 0.48));
    head.add(mesh(G.box, helm2, 0, 0.42, 0, 0, 0, 0, 0.05, 0.22, 0.56));
    head.add(mesh(G.sph, stripe, 0, 0.36, -0.28, 0, 0, 0, 0.09, 0.09, 0.03));
    const acc = C.acc;
    if (acc === 'crown') { head.add(mesh(G.cyl6, lam(0xffd23a, { emissive: 0x553300 }), 0, 0.58, 0, 0, 0, 0, 0.16, 0.12, 0.16)); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; head.add(mesh(G.cone4, lam(0xffd23a), Math.cos(a) * 0.13, 0.69, Math.sin(a) * 0.13, 0, 0, 0, 0.04, 0.1, 0.04)); } }
    else if (acc === 'ears') for (const sd of [-1, 1]) head.add(mesh(G.cone4, coat, sd * 0.2, 0.52, 0, 0, Math.PI / 4, sd * -0.3, 0.09, 0.2, 0.09));
    else if (acc === 'ponytail') head.add(mesh(G.sph, lam(new T.Color(C.hair).getHex()), 0, 0.1, 0.3, 0.5, 0, 0, 0.1, 0.22, 0.1));
    else if (acc === 'goggles') head.add(mesh(G.tor, lam(0x2a2a3a), 0, 0.34, 0, Math.PI / 2, 0, 0, 0.31, 0.31, 0.4));
    else if (acc === 'scarf') torso.add(mesh(G.tor, lam(0xff5a7a), 0, 0.92, 0, Math.PI / 2, 0, 0, 0.24, 0.24, 0.5));
    else if (acc === 'bow') for (const sd of [-1, 1]) head.add(mesh(G.cone4, lam(0xff5a9a), sd * 0.1, 0.5, 0.18, 0, 0, sd * Math.PI / 2, 0.07, 0.14, 0.07));
    else if (acc === 'star') head.add(mesh(G.oct, lam(0xffe14a, { emissive: 0x554400 }), 0, 0.62, 0, 0, 0, 0, 0.1));
    else if (acc === 'flower') head.add(mesh(G.sph, lam(0xff8ab0), 0.2, 0.45, 0.1, 0, 0, 0, 0.08));
    g.traverse(m => { if (m.isMesh) m.castShadow = true; });
    scene.add(g);
    player = { g, body, legs, arms, torso, water, noz, head };
    if (!shieldM) { shieldM = new T.Mesh(G.sph, new T.MeshLambertMaterial({ color: 0x8ad8ff, transparent: true, opacity: 0.3, emissive: 0x2a6a9a, depthWrite: false })); shieldM.scale.set(0.8, 1.15, 0.8); shieldM.position.y = 1; }
    g.add(shieldM);
  }
  const _v = new T.Vector3(), _a = new T.Vector3(), _b = new T.Vector3(), _m = new T.Vector3(), _q = new T.Matrix4();

  // ---------- per-frame ----------
  function frame(o) {
    if (!R3) return;
    const { run, d, t, lay, W, H, Z, nextZ, zk, crew, tone } = o;
    autoTune(o.raw || 0.016);
    // camera = same pinhole model as game.js P(): looking straight ahead, principal point at (cx, hY)
    const key = W + 'x' + H + ':' + lay.F.toFixed(2) + ':' + lay.CH.toFixed(3) + ':' + lay.hY.toFixed(1) + ':' + Q;
    if (key !== lastLay) {
      lastLay = key; R3.setSize(W, H, false);
      const Hf = 2 * Math.max(lay.hY, H - lay.hY), offY = Hf / 2 - lay.hY;
      cam.fov = 2 * Math.atan(Hf / 2 / lay.F) * 180 / Math.PI; cam.aspect = W / Hf;
      cam.setViewOffset(W, Hf, 0, offY, W, H); cam.position.set(0, lay.CH, K.CD); cam.rotation.set(0, 0, 0); cam.updateProjectionMatrix();
    }
    zoneLook(Z, nextZ, zk);
    // scroll ground textures
    { const per = 18, off = d % per; for (let i = 0; i < lampN; i++) { const sd = i % 2 ? 1 : -1, k = i >> 1, z = -(k * per * 1 + per - off + (sd > 0 ? per / 2 : 0)) + K.CD; const x = sd * (K.RW + 0.45);
      _o.position.set(x, 0, z); _o.rotation.set(0, sd > 0 ? 0 : Math.PI, 0); _o.scale.set(1, 1, 1); _o.updateMatrix(); lampPole.setMatrixAt(i, _o.matrix); lampArm.setMatrixAt(i, _o.matrix);
      _o.position.set(x - sd * 0.8, 4.05, z); _o.rotation.set(0, 0, 0); _o.updateMatrix(); lampBulb.setMatrixAt(i, _o.matrix); }
      lampPole.instanceMatrix.needsUpdate = lampArm.instanceMatrix.needsUpdate = lampBulb.instanceMatrix.needsUpdate = true; }
    roadTex.offset.y = (d / 7.2) % 1; walkTex.offset.y = (d / 2.5) % 1; grassTex.offset.y = (d / 4) % 1;
    const seen = new Set();
    if (run) {
      // buildings
      for (const b of run.blds) {
        if (b.z1 - d < -K.CD - 2 || b.z0 - d > K.FAR + 4) continue;
        seen.add(b); let m = live.get(b);
        if (!m) { m = buildBld(b, Z, !!o.zoneAt(b.z0).night); live.set(b, m); scene.add(m); }
        m.position.z = -(b.z0 - d);
      }
      // road objects
      for (const ob of run.objs) {
        if (ob.gone) continue; const z = ob.z - d; if (z > K.FAR + 2 || z < -K.CD) continue;
        if (ob.k === 'wfire' && !ob.cat && o.pickBreed) ob.cat = 1 + o.pickBreed(ob.z);
        seen.add(ob); let m = live.get(ob); if (!m) { m = getMesh(ob); live.set(ob, m); }
        const x = ob.lx != null ? ob.lx : ob.lane * K.LW; m.position.set(x, 0, -z); m.rotation.set(0, 0, 0); m.scale.setScalar(1); m.visible = true;
        const u = m.userData;
        switch (ob.k) {
          case 'coin': m.position.y = ob.y; m.rotation.y = t * 4 + ob.seed; break;
          case 'fire': case 'boss': {
            const hpk = Math.max(0, Math.min(1, ob.hp / ob.maxhp)); let sz = ob.size * (0.45 + 0.55 * hpk);
            if (ob.k === 'boss') sz = ob.size * (0.6 + 0.4 * hpk);
            flick(u.flame, t, ob.seed, sz, ob.wet > 0); break; }
          case 'wfire': {
            m.position.set(ob.side * (K.FX - 0.05), ob.y - 0.3, -z); m.rotation.y = -ob.side * Math.PI / 2;
            flick(u.flame, t, ob.seed, ob.size * (0.45 + 0.55 * Math.max(0, Math.min(1, ob.hp / ob.maxhp))), ob.wet > 0);
            u.glow.position.z = 0.03; u.flame.rotation.y = ob.side * Math.PI / 3; if (u.peek) { u.peek.position.set(-0.8, -0.05, 0.35); u.peek.rotation.y = ob.side * Math.PI / 3; }
            break; }
          case 'cat': { const jy = ob.jump > 0 ? Math.sin(ob.jump * Math.PI) * 2.2 : Math.abs(Math.sin(t * 5 + ob.seed)) * 0.08; m.position.y = jy; u.cat.rotation.y = Math.sin(t * 2 + ob.seed) * 0.4; if (u.cat.userData.tail) u.cat.userData.tail.rotation.z = Math.sin(t * 6 + ob.seed) * 0.4; u.heart.position.y = 1.25 + Math.sin(t * 3) * 0.06; break; }
          case 'barrier': { const on = Math.sin(t * 8) > 0; u.lights[0].material = on ? bas(0xffd23a) : bas(0x8a6a10); u.lights[1].material = u.lights[0].material; break; }
          case 'pipe': u.drip.position.y = 1.1 - ((t * 2 + ob.seed) % 1) * 1.1; break;
          case 'hydrant': u.bob.position.y = 1.7 + Math.sin(t * 4) * 0.1; break;
          case 'pow': m.position.y = ob.y + Math.sin(t * 3 + ob.seed) * 0.12; break;
        }
      }
    }
    for (const k of Array.from(live.keys())) if (!seen.has(k)) release(k);
    // player
    if (run) {
      const id = (crew && crew.id) || '';
      if (id !== curCrew || !player) { curCrew = id; buildPlayer(crew, tone); }
      const P = player, R = run, onG = R.y <= 0.01, sl = R.slide > 0, ph = R.phase;
      P.g.visible = !(R.inv > 0 && Math.floor(t * 14) % 2 === 0);
      P.g.position.set(R.x, R.y + (onG && !sl ? Math.abs(Math.sin(ph)) * 0.06 : 0), 0);
      P.g.rotation.y = (R.x - R.lane * K.LW) * 0.12;
      const lg = onG && !sl ? Math.sin(ph) : 0;
      P.legs[0].rotation.x = sl ? 0.9 : onG ? lg * 0.8 : 0.6; P.legs[1].rotation.x = sl ? 0.9 : onG ? -lg * 0.8 : -0.2;
      P.arms[0].rotation.x = onG && !sl ? -lg * 0.7 : 0.9; P.arms[1].rotation.x = 1.2 + (onG && !sl ? lg * 0.12 : 0);
      P.body.rotation.x = sl ? 0.85 : 0; P.body.position.y = sl ? -0.05 : 0; P.body.position.z = 0;
      P.torso.rotation.x = onG && !sl ? -0.12 : 0;
      const tk = Math.max(0.02, Math.min(1, R.water / R.tank)); P.water.scale.y = 0.68 * tk; P.water.position.y = -0.34 + 0.34 * tk;
      P.water.material = R.foam > 0 ? lam(0xffffff, { emissive: 0x445566 }) : lam(0x3a9ae8, { emissive: 0x0a2a4a });
      shieldM.visible = R.shield > 0; if (shieldM.visible) shieldM.material.opacity = 0.25 + Math.sin(t * 6) * 0.08;
      // shadow-casting light follows the runner
      sun.position.set(R.x - 6, 14, 6); sun.target.position.set(R.x, 0, -8);
      // water spray: droplets along a curved arc from the nozzle to the target
      if (R.target && !R.over) {
        const tg = R.target, tx = tg.k === 'wfire' ? tg.side * (K.FX - 0.05) : tg.lane * K.LW, ty = tg.k === 'wfire' ? tg.y : (tg.k === 'boss' ? 1.6 : 0.5), tz = -(tg.z - d);
        P.noz.getWorldPosition(_a); _b.set(tx, ty, tz); _m.set((_a.x + tx) / 2, Math.max(_a.y, ty) + 1.0, (_a.z + tz) / 2);
        const n = Q === 0 ? 16 : 34; sprayIM.count = n; sprayIM.material.color.setHex(R.foam > 0 ? 0xffffff : 0xbfe8ff);
        for (let i = 0; i < n; i++) {
          const s = ((i / n) + t * 2.2) % 1, a = 1 - s;
          _v.set(a * a * _a.x + 2 * a * s * _m.x + s * s * _b.x, a * a * _a.y + 2 * a * s * _m.y + s * s * _b.y, a * a * _a.z + 2 * a * s * _m.z + s * s * _b.z);
          const r = 0.11 + s * 0.2; _q.makeScale(r, r, r).setPosition(_v); sprayIM.setMatrixAt(i, _q);
        }
        sprayIM.instanceMatrix.needsUpdate = true;
      } else sprayIM.count = 0;
    } else if (player) player.g.visible = false;
    R3.render(scene, cam);
  }
  function flick(f, t, seed, sz, wet) {
    const k = Math.sin(t * 13 + seed) * 0.06, k2 = Math.sin(t * 9 + seed * 2) * 0.05;
    f.scale.set(sz * (1 + k2), sz * (1 + k), sz * (1 + k2));
    const L = f.userData.layers; L[1].scale.y = 0.8 + Math.sin(t * 11 + seed) * 0.08; L[2].scale.y = 0.55 + Math.sin(t * 15 + seed) * 0.08;
    f.rotation.z = Math.sin(t * 5 + seed) * 0.06;
    L[0].material = wet ? bas(0xff9a5a, { fog: true }) : bas(0xff7a1a, { fog: true });
  }
  function reset() { for (const k of Array.from(live.keys())) release(k); }
  window.World3D = { init, frame, reset, setGfx, get gfx() { return gfx; }, get Q() { return Q; }, get ok() { return !!R3; } };
})();

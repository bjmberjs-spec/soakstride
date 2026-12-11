/* Soakstride — original endless runner: a little firefighter runs through town, soaks silly flames and rescues kitties.
   All code, art and sound are procedural (canvas + WebAudio). */
(() => {
  'use strict';

  // ---------- Platform (CrazyGames SDK v3 only on their domain) ----------
  const Platform = {
    sdk: null, ready: false, loaded: false, sdkMute: false, adMute: false,
    init() {
      if (!/crazygames/.test(location.hostname)) return;
      const s = document.createElement('script'); s.src = 'https://sdk.crazygames.com/crazygames-sdk-v3.js';
      s.onload = async () => {
        try {
          await window.CrazyGames.SDK.init(); this.sdk = window.CrazyGames.SDK; this.ready = true;
          if (this.loaded) { try { this.sdk.game.loadingStop(); } catch (e) {} }
          try { const st = this.sdk.game.settings; this.sdkMute = !!(st && st.muteAudio); Sound.apply(); this.sdk.game.addSettingsChangeListener((ns) => { this.sdkMute = !!(ns && ns.muteAudio); Sound.apply(); }); } catch (e) {}
        } catch (e) {}
      };
      document.head.appendChild(s);
    },
    loadingStop() { this.loaded = true; try { this.ready && this.sdk.game.loadingStop(); } catch (e) {} },
    gameplayStart() { try { this.ready && this.sdk.game.gameplayStart(); } catch (e) {} },
    gameplayStop() { try { this.ready && this.sdk.game.gameplayStop(); } catch (e) {} },
    happytime() { try { this.ready && this.sdk.game.happytime(); } catch (e) {} }
  };
  Platform.init();

  // ---------- Ads: all reward points in one config ----------
  const Ads = window.Ads || { rewarded: () => Promise.resolve(false), interstitial: () => Promise.resolve(), canShow: () => false, cooldownLeft: () => 0, configure() {} };
  Ads.configure({
    noAdsFirstSec: 150, interstitialGapSec: 200,
    placements: {
      run_x2:     { on: true, dailyLimit: 20 },                     // double the coins of a run
      revive:     { on: true, dailyLimit: 20 },                     // keep running (once per run)
      free_coins: { on: true, cooldownSec: 300, dailyLimit: 12 },   // shop: +150 coins
      headstart:  { on: true, cooldownSec: 180, dailyLimit: 10 },   // start with a Jet Hose dash
      daily_x2:   { on: true, dailyLimit: 1 },                      // double the daily gift
      try_crew:   { on: true, cooldownSec: 180, dailyLimit: 10 },   // try a locked firefighter for one run
      skip_mission: { on: true, cooldownSec: 600, dailyLimit: 5 },  // skip a hard mission
      chest_x2:   { on: true, dailyLimit: 1 },                      // open the daily-task chest twice
      between_levels: { on: true }                                  // interstitial only on RETRY / back to menu
    }
  });
  Ads.onPause = () => { Platform.adMute = true; Sound.apply(); };
  Ads.onResume = () => { Platform.adMute = false; Sound.apply(); };
  Ads.onMessage = (m) => toastMsg(m);

  const store = {
    get(k, d) { try { const v = localStorage.getItem('soakstride_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('soakstride_' + k, JSON.stringify(v)); } catch (e) {} }
  };

  // ---------- Sound ----------
  const Sound = {
    ctx: null, master: null, muted: store.get('muted', false), last: {}, noiseBuf: null,
    ensure() {
      if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      this.ctx = new AC(); this.master = this.ctx.createGain(); this.master.connect(this.ctx.destination); this.apply();
      const len = this.ctx.sampleRate * 0.5, b = this.ctx.createBuffer(1, len, this.ctx.sampleRate), d = b.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; this.noiseBuf = b;
    },
    apply() { if (this.master) this.master.gain.value = (this.muted || Platform.sdkMute || Platform.adMute) ? 0 : 0.35; },
    toggle() { this.muted = !this.muted; store.set('muted', this.muted); this.apply(); },
    gate(k, ms) { const n = performance.now(); if (this.last[k] && n - this.last[k] < ms) return false; this.last[k] = n; return true; },
    tone(f, d, type = 'sine', v = 0.3, f2 = null, delay = 0) {
      if (!this.ctx) return; const t = this.ctx.currentTime + delay;
      const o = this.ctx.createOscillator(), gn = this.ctx.createGain();
      o.type = type; o.frequency.setValueAtTime(f, t); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + d);
      gn.gain.setValueAtTime(0.0001, t); gn.gain.exponentialRampToValueAtTime(v, t + 0.01); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
      o.connect(gn); gn.connect(this.master); o.start(t); o.stop(t + d + 0.02);
    },
    noise(d, v = 0.2, freq = 1200, q = 1, f2 = null) {
      if (!this.ctx || !this.noiseBuf) return; const t = this.ctx.currentTime;
      const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.setValueAtTime(freq, t); if (f2) f.frequency.exponentialRampToValueAtTime(f2, t + d); f.Q.value = q;
      const gn = this.ctx.createGain(); gn.gain.setValueAtTime(v, t); gn.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(f); f.connect(gn); gn.connect(this.master); s.start(t); s.stop(t + d + 0.02);
    },
    click() { this.tone(660, 0.06, 'triangle', 0.15, 880); },
    coin() { if (this.gate('coin', 45)) { this.tone(1318, 0.06, 'triangle', 0.1); this.tone(1760, 0.09, 'triangle', 0.09, null, 0.045); } },
    spray() { if (this.gate('spray', 110)) this.noise(0.14, 0.06, 2600, 0.8); },
    psssh() { this.noise(0.45, 0.22, 3000, 0.7, 600); this.tone(900, 0.2, 'sine', 0.05, 300); },
    meow() { if (!this.ctx) return; const t0 = this.ctx.currentTime, o = this.ctx.createOscillator(), gn = this.ctx.createGain(); o.type = 'triangle';
      o.frequency.setValueAtTime(620, t0); o.frequency.linearRampToValueAtTime(920, t0 + 0.12); o.frequency.linearRampToValueAtTime(560, t0 + 0.34);
      gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(0.16, t0 + 0.04); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.38);
      o.connect(gn); gn.connect(this.master); o.start(t0); o.stop(t0 + 0.4); },
    jump() { this.tone(330, 0.16, 'triangle', 0.14, 660); },
    slide() { this.noise(0.25, 0.12, 700, 1, 300); },
    lane() { if (this.gate('lane', 60)) this.tone(500, 0.05, 'sine', 0.06, 620); },
    bump() { this.tone(180, 0.22, 'square', 0.12, 90); this.noise(0.18, 0.15, 400, 1); },
    power() { [523, 784, 1046].forEach((f, i) => this.tone(f, 0.14, 'triangle', 0.16, null, i * 0.07)); },
    refill() { [392, 523, 659].forEach((f, i) => this.tone(f, 0.1, 'sine', 0.14, f * 1.3, i * 0.05)); this.noise(0.3, 0.08, 1500, 0.8); },
    up() { [523, 659, 784].forEach((f, i) => this.tone(f, 0.12, 'triangle', 0.18, null, i * 0.06)); },
    over() { [523, 440, 392, 523].forEach((f, i) => this.tone(f, 0.22, 'triangle', 0.16, null, i * 0.16)); },
    deny() { this.tone(200, 0.12, 'square', 0.07, 150); },
    // ---- tiny background music: cheerful pentatonic loop, quieter than the effects ----
    musicOn: store.get('music', true), mNext: 0, mStep: 0, mBar: 0,
    note(f, t0, d, type, v) { const o = this.ctx.createOscillator(), gn = this.ctx.createGain(); o.type = type; o.frequency.value = f; gn.gain.setValueAtTime(0.0001, t0); gn.gain.exponentialRampToValueAtTime(v, t0 + 0.015); gn.gain.exponentialRampToValueAtTime(0.0001, t0 + d); o.connect(gn); gn.connect(this.master); o.start(t0); o.stop(t0 + d + 0.02); },
    music(mode) { // called every frame; mode: 'run' | 'menu' | null
      if (!this.ctx || !this.musicOn || !mode || this.ctx.state !== 'running') { this.mNext = 0; return; }
      const now = this.ctx.currentTime, spb = mode === 'run' ? 0.15 : 0.21;
      if (this.mNext < now) this.mNext = now + 0.05;
      const P = [392, 440, 523, 587, 659, 784, 880], ROOT = [131, 110, 147, 98];
      const MEL = mode === 'run' ? [0, 2, 4, 2, 5, 4, 2, -1, 1, 3, 4, 3, 2, 1, 0, -1] : [2, -1, 4, -1, 3, 2, 0, -1, 1, -1, 3, -1, 2, 1, 0, -1];
      while (this.mNext < now + 0.2) {
        const st = this.mStep % 16, bar = Math.floor(this.mStep / 16) % 4, sh = [0, 1, -1, 2][bar];
        const m = MEL[st]; if (m >= 0) this.note(P[clamp(m + sh, 0, 6)], this.mNext, spb * 1.6, 'triangle', 0.045);
        if (st % 4 === 0) this.note(ROOT[bar], this.mNext, spb * 3, 'sine', 0.09);
        if (mode === 'run' && st % 2 === 1 && this.noiseBuf) { const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), gn = this.ctx.createGain(); src.buffer = this.noiseBuf; f.type = 'highpass'; f.frequency.value = 6000; gn.gain.setValueAtTime(0.02, this.mNext); gn.gain.exponentialRampToValueAtTime(0.0001, this.mNext + 0.05); src.connect(f); f.connect(gn); gn.connect(this.master); src.start(this.mNext); src.stop(this.mNext + 0.06); }
        this.mNext += spb; this.mStep++;
      }
    },
    toggleMusic() { this.musicOn = !this.musicOn; store.set('music', this.musicOn); }
  };

  // ---------- Canvas ----------
  const cv = document.getElementById('c'), g0 = cv.getContext('2d'); let g = g0;
  const skyCv = document.getElementById('sky'), skyG = skyCv ? skyCv.getContext('2d') : null, w3Cv = document.getElementById('w3');
  let USE3D = false, w3Tried = false;
  let W = 0, H = 0, DPR = 1;
  const TAU = Math.PI * 2;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const rint = (a, b) => Math.floor(rnd(a, b + 1));
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const pick = (a) => a[Math.floor(Math.random() * a.length)];

  // ---------- World constants ----------
  const LW = 2.3;                 // lane width (m)
  const RW = LW * 1.5;            // half road width
  const SW = 2.2;                 // sidewalk width
  const FX = RW + SW + 0.2;       // facade plane
  const CD = 4.6;                 // camera distance behind the player
  const FAR = 95;                 // draw distance

  // ---------- Zones (cycle every 700 m) ----------
  const ZLEN = 700;
  const ZONES = [
    { name: 'Maple Street', sky: ['#5ab4ff', '#cdeeff'], road: ['#5a6272', '#4a5262'], walk: '#c8c2b4', ground: '#7ac65a', bld: ['#f2a07a', '#ffd38a', '#9fd0f0', '#c6a8e8', '#f4e6c8'], kind: 'house', far: '#8ab8e0' },
    { name: 'Harbor Docks', sky: ['#ff9a6a', '#ffe0a8'], road: ['#6a6058', '#5a5048'], walk: '#b8a890', ground: '#4ab0d8', bld: ['#d86a5a', '#5a9ad8', '#e8c060', '#7ac0a0', '#c8c8d0'], kind: 'ware', far: '#d88a7a' },
    { name: 'Pine Woods', sky: ['#78c8e8', '#e0f6ea'], road: ['#7a6a52', '#6a5a44'], walk: '#a8946a', ground: '#4a9a44', bld: ['#3a8a4a', '#4aa058', '#2e7a40'], kind: 'trees', far: '#6aa880', ev: 'Rain! Free water' },
    { name: 'Downtown', sky: ['#6a7ad8', '#f0b8c8'], road: ['#4a4e5a', '#3a3e4a'], walk: '#a8a8b4', ground: '#8a8a96', bld: ['#7a8ab8', '#a8b8d8', '#e8a87a', '#8ac8c8', '#b89ad8'], kind: 'tower', far: '#7a7ab0' },
    { name: 'Lava Hills', sky: ['#c86a5a', '#ffc89a'], road: ['#5a4440', '#4a3430'], walk: '#9a7a6a', ground: '#8a5a44', bld: ['#a86a50', '#c88a5a', '#8a5a4a'], kind: 'rock', far: '#a85a4a', ev: 'So hot! Flames are tougher' },
    { name: 'Night City', sky: ['#1e2458', '#5a4a9a'], road: ['#3a3a4e', '#2e2e40'], walk: '#6a6a80', ground: '#3a4060', bld: ['#4a5a9a', '#6a4a9a', '#3a6a8a', '#8a5a8a'], kind: 'tower', far: '#3a3a7a', night: true }
  ];
  const zoneAt = (d) => ZONES[Math.floor(Math.max(0, d) / ZLEN) % ZONES.length];

  // ---------- Upgrades ----------
  const UPS = [
    { id: 'tank',   name: 'Big Tank',      desc: 'More water in your backpack', max: 10, base: 60,  mul: 1.55, val: (l) => 100 + l * 25, unit: (v) => Math.round(v) + ' L' },
    { id: 'power',  name: 'Hose Power',    desc: 'Soak flames faster',          max: 10, base: 80,  mul: 1.6,  val: (l) => 2.2 + l * 0.45, unit: (v) => v.toFixed(1) },
    { id: 'range',  name: 'Long Hose',     desc: 'Reach flames from further',   max: 10, base: 70,  mul: 1.58, val: (l) => 9 + l * 1.2, unit: (v) => Math.round(v) + ' m' },
    { id: 'magnet', name: 'Coin Magnet',   desc: 'Magnet power-up lasts longer', max: 10, base: 50, mul: 1.5,  val: (l) => 7 + l * 1.3, unit: (v) => Math.round(v) + ' s' },
    { id: 'shield', name: 'Super Helmet',  desc: 'Helmet power-up lasts longer', max: 10, base: 50, mul: 1.5,  val: (l) => 8 + l * 1.5, unit: (v) => Math.round(v) + ' s' },
    { id: 'double', name: 'Double Coins',  desc: 'x2 coins power-up lasts longer', max: 10, base: 60, mul: 1.5, val: (l) => 8 + l * 1.4, unit: (v) => Math.round(v) + ' s' },
    { id: 'foam',   name: 'Foam Blaster',  desc: 'Endless super water for a while', max: 10, base: 70, mul: 1.52, val: (l) => 6 + l * 1.1, unit: (v) => Math.round(v) + ' s' },
    { id: 'heart',  name: 'Extra Heart',   desc: 'Start every run with more hearts', max: 2, base: 900, mul: 3, val: (l) => 3 + l, unit: (v) => v + ' ♥' }
  ];
  const upLv = (id) => (S.ups[id] || 0);
  const upVal = (id) => UPS.find(u => u.id === id).val(upLv(id));
  const upCost = (u) => Math.round(u.base * Math.pow(u.mul, upLv(u.id)) / 10) * 10;
  // ---------- Fire crew (24 firefighters, each with a little perk) ----------
  // perk kinds: tank/power (+%), range (+m), magnet/shield/x2/foam (+s), coins (+% coins), catcoin (+coins per kitty),
  //             catwin (+% kitties from windows), startshield/startmagnet (s at start), heart (+1), startdash (s of Jet Hose)
  const TONES = ['#ffd8b8', '#f2bc94', '#d89a6a', '#b07a50', '#8a5634'];
  const CREW = [
    { id: 'riley',  name: 'Rookie Riley',  rar: 0, price: 0,     coat: ['#ff5a4a', '#d0301e'], helm: ['#ffd23a', '#e09a10'], stripe: '#ffe878', tone: 0, hair: '#7a4a2a', acc: 'none',     perk: 'coins', pv: 0.03 },
    { id: 'max',    name: 'Max Splash',    rar: 0, price: 400,   coat: ['#4a8aff', '#2a5ad0'], helm: ['#ffd23a', '#e09a10'], stripe: '#ffe878', tone: 2, hair: '#2a1a10', acc: 'goggles',  perk: 'tank', pv: 0.10 },
    { id: 'lily',   name: 'Lily Puddle',   rar: 0, price: 600,   coat: ['#ff7ab0', '#d84a88'], helm: ['#ffffff', '#c8d0dc'], stripe: '#fff3a0', tone: 0, hair: '#e8b040', acc: 'ponytail', perk: 'catcoin', pv: 4 },
    { id: 'theo',   name: 'Theo Drizzle',  rar: 0, price: 800,   coat: ['#5ac86a', '#2a9a44'], helm: ['#ffd23a', '#e09a10'], stripe: '#ffe878', tone: 3, hair: '#1a1010', acc: 'none',     perk: 'range', pv: 1.0 },
    { id: 'zoe',    name: 'Zoe Sprinkle',  rar: 0, price: 1000,  coat: ['#ffb03a', '#e07a10'], helm: ['#ff5a4a', '#c8301e'], stripe: '#ffffff', tone: 1, hair: '#c85a2a', acc: 'bow',      perk: 'magnet', pv: 2 },
    { id: 'omar',   name: 'Omar Mist',     rar: 0, price: 1300,  coat: ['#8a7aff', '#5a4ad0'], helm: ['#ffd23a', '#e09a10'], stripe: '#ffe878', tone: 3, hair: '#1a1010', acc: 'scarf',    perk: 'power', pv: 0.10 },
    { id: 'pip',    name: 'Pip Bubbles',   rar: 0, price: 1600,  coat: ['#3ac8c8', '#1a9a9a'], helm: ['#ffffff', '#c8d0dc'], stripe: '#fff3a0', tone: 0, hair: '#e8d8a0', acc: 'star',     perk: 'x2', pv: 2 },
    { id: 'kiko',   name: 'Kiko Rain',     rar: 0, price: 2000,  coat: ['#ff5a4a', '#d0301e'], helm: ['#4a8aff', '#2a5ad0'], stripe: '#ffe878', tone: 1, hair: '#1a1010', acc: 'ears',     perk: 'catwin', pv: 0.12 },
    { id: 'gus',    name: 'Gus Gusher',    rar: 1, price: 2600,  coat: ['#c8a07a', '#9a7450'], helm: ['#ff8a2a', '#d0601a'], stripe: '#ffe878', tone: 4, hair: '#1a1010', acc: 'goggles',  perk: 'shield', pv: 3 },
    { id: 'nina',   name: 'Nina Nozzle',   rar: 1, price: 3200,  coat: ['#e85aff', '#a83ad0'], helm: ['#ffd23a', '#e09a10'], stripe: '#ffffff', tone: 2, hair: '#3a1a10', acc: 'ponytail', perk: 'foam', pv: 2 },
    { id: 'bo',     name: 'Bo Bucket',     rar: 1, price: 4000,  coat: ['#ff5a4a', '#d0301e'], helm: ['#ffffff', '#c8d0dc'], stripe: '#4a8aff', tone: 0, hair: '#e8b040', acc: 'flower',   perk: 'startmagnet', pv: 10 },
    { id: 'ada',    name: 'Ada Aqua',      rar: 1, price: 5000,  coat: ['#2a8ae0', '#1a5aa8'], helm: ['#5ae0ff', '#2aa8d0'], stripe: '#ffffff', tone: 3, hair: '#1a1010', acc: 'goggles',  perk: 'tank', pv: 0.22 },
    { id: 'finn',   name: 'Finn Flood',    rar: 1, price: 6200,  coat: ['#3a6a3a', '#244a24'], helm: ['#ffd23a', '#e09a10'], stripe: '#ff8a2a', tone: 1, hair: '#c85a2a', acc: 'scarf',    perk: 'range', pv: 2.2 },
    { id: 'mia',    name: 'Mia Monsoon',   rar: 1, price: 7500,  coat: ['#ffd23a', '#e0a010'], helm: ['#ff5a4a', '#c8301e'], stripe: '#ffffff', tone: 2, hair: '#2a1a10', acc: 'bow',      perk: 'coins', pv: 0.10 },
    { id: 'rex',    name: 'Rex Rapids',    rar: 2, price: 9500,  coat: ['#2a2a3a', '#14141e'], helm: ['#ff5a4a', '#c8301e'], stripe: '#ffd23a', tone: 4, hair: '#1a1010', acc: 'star',     perk: 'power', pv: 0.25 },
    { id: 'suki',   name: 'Suki Spray',    rar: 2, price: 12000, coat: ['#ff9ad8', '#e05aa8'], helm: ['#c8a8ff', '#8a5ae0'], stripe: '#ffffff', tone: 1, hair: '#1a1010', acc: 'ears',     perk: 'startshield', pv: 12 },
    { id: 'hugo',   name: 'Hugo Hydro',    rar: 2, price: 15000, coat: ['#e8e8f0', '#a8a8b8'], helm: ['#ffd23a', '#e09a10'], stripe: '#ff5a4a', tone: 0, hair: '#7a4a2a', acc: 'crown',    perk: 'coins', pv: 0.18 },
    { id: 'ivy',    name: 'Ivy Icewater',  rar: 2, price: 19000, coat: ['#9ae0ff', '#4ab0e0'], helm: ['#ffffff', '#c8d0dc'], stripe: '#2a5ad0', tone: 0, hair: '#f0f0ff', acc: 'ponytail', perk: 'foam', pv: 4 },
    // Kitty Club: unlocked by the number of kitties you have rescued (never sold)
    { id: 'whisk',  name: 'Whiskers Wade', rar: 1, cats: 30,     coat: ['#ffb04a', '#e07a1a'], helm: ['#ffd23a', '#e09a10'], stripe: '#ffffff', tone: 2, hair: '#c85a2a', acc: 'ears',     perk: 'catcoin', pv: 8 },
    { id: 'paws',   name: 'Paws Patterson',rar: 1, cats: 80,     coat: ['#f4f0ea', '#c8beb0'], helm: ['#ff8ab0', '#e05a88'], stripe: '#ff8ab0', tone: 3, hair: '#1a1010', acc: 'bow',      perk: 'catwin', pv: 0.25 },
    { id: 'mittens',name: 'Captain Mittens',rar: 2, cats: 160,   coat: ['#5a5a66', '#34343e'], helm: ['#ffd23a', '#e09a10'], stripe: '#ff5a4a', tone: 1, hair: '#2a1a10', acc: 'ears',     perk: 'startdash', pv: 2.5 },
    { id: 'tiger',  name: 'Tiger Tess',    rar: 2, cats: 300,    coat: ['#ff8a2a', '#d05a10'], helm: ['#2a2a3a', '#14141e'], stripe: '#2a2a3a', tone: 4, hair: '#1a1010', acc: 'ears',     perk: 'heart', pv: 1 },
    { id: 'luna',   name: 'Luna Cloudburst',rar: 3, cats: 500,   coat: ['#3a2a7a', '#1e1450'], helm: ['#c8a8ff', '#8a5ae0'], stripe: '#fff3a0', tone: 2, hair: '#f0f0ff', acc: 'crown',    perk: 'startdash', pv: 4 },
    { id: 'blaze',  name: 'Chief Splashbeard', rar: 3, price: 30000, coat: ['#ff3a2a', '#a8140a'], helm: ['#ffe878', '#e0b010'], stripe: '#ffffff', tone: 1, hair: '#e8e8e8', acc: 'crown', perk: 'heart', pv: 1 }
  ];
  const RAR = [{ n: 'Common', c: '#6a8aa8' }, { n: 'Rare', c: '#2a8ae0' }, { n: 'Epic', c: '#9a4ae0' }, { n: 'Legend', c: '#e08a10' }];
  const CREW_MAXLV = 5;
  const PERK_TXT = {
    tank: (v) => '+' + Math.round(v * 100) + '% water tank', power: (v) => '+' + Math.round(v * 100) + '% hose power', range: (v) => '+' + v.toFixed(1) + ' m hose reach',
    magnet: (v) => '+' + v.toFixed(1) + ' s magnet', shield: (v) => '+' + v.toFixed(1) + ' s helmet', x2: (v) => '+' + v.toFixed(1) + ' s x2 coins', foam: (v) => '+' + v.toFixed(1) + ' s foam',
    coins: (v) => '+' + Math.round(v * 100) + '% coins every run', catcoin: (v) => '+' + Math.round(v) + ' coins per kitty', catwin: (v) => '+' + Math.round(v * 100) + '% kitties from windows',
    startshield: (v) => 'Starts with a helmet (' + Math.round(v) + ' s)', startmagnet: (v) => 'Starts with a magnet (' + Math.round(v) + ' s)',
    heart: () => '+1 heart every run', startdash: (v) => 'Free Jet Hose at start (' + v.toFixed(1) + ' s)'
  };
  const crewById = (id) => CREW.find(c => c.id === id) || CREW[0];
  // level k (1..5) multiplies the perk: x1, x1.3, x1.6, x1.9, x2.2 (heart stays +1)
  const perkAt = (c, lv) => c.perk === 'heart' ? 1 : c.pv * (1 + 0.3 * (lv - 1));
  const crewLvCost = (c, lv) => Math.round((250 + (c.price || (c.cats || 0) * 60) * 0.4) * Math.pow(1.85, lv - 1) / 10) * 10; // cost to go lv -> lv+1

  // ---------- Kitty shelter (24 breeds) ----------
  // pat: plain / tabby / spots / tux / points / calico; acc: none / bow / collar / bell; rar: 0 common, 1 rare, 2 epic; zone: -1 anywhere or zone index
  const BREEDS = [
    { n: 'Orange Tabby', c: ['#ffb04a', '#e07a1a'], pat: 'tabby', rar: 0, zone: -1 },
    { n: 'Snowball', c: ['#f8f4ee', '#d0c8bc'], pat: 'plain', rar: 0, zone: -1 },
    { n: 'Smokey', c: ['#6a6a76', '#3e3e4a'], pat: 'plain', rar: 0, zone: -1 },
    { n: 'Biscuit', c: ['#d8b088', '#a87e56'], pat: 'tabby', rar: 0, zone: -1 },
    { n: 'Tuxedo', c: ['#3a3a44', '#1e1e26'], pat: 'tux', rar: 0, zone: -1 },
    { n: 'Pumpkin Spice', c: ['#ff9a3a', '#d0601a'], pat: 'spots', rar: 0, zone: 0, acc: 'collar' },
    { n: 'Dock Sailor', c: ['#f4f0ea', '#c8beb0'], pat: 'tux', rar: 0, zone: 1, acc: 'collar' },
    { n: 'Pine Cone', c: ['#a8784a', '#7a5030'], pat: 'tabby', rar: 0, zone: 2 },
    { n: 'Silver Mittens', c: ['#c8ccd8', '#8a90a0'], pat: 'tux', rar: 0, zone: -1 },
    { n: 'Butterscotch', c: ['#ffd888', '#e0a850'], pat: 'plain', rar: 0, zone: -1, acc: 'bow' },
    { n: 'Calico Cuddles', c: ['#f8f0e4', '#d8c8b0'], pat: 'calico', rar: 1, zone: -1 },
    { n: 'Siamese Sky', c: ['#f4e8d4', '#d8c4a4'], pat: 'points', rar: 1, zone: -1, eye: '#3a8ae0' },
    { n: 'Midnight', c: ['#2a2a36', '#141420'], pat: 'plain', rar: 1, zone: 5, eye: '#ffd23a' },
    { n: 'Ginger Snap', c: ['#ff8a3a', '#c8501a'], pat: 'spots', rar: 1, zone: -1, acc: 'bell' },
    { n: 'City Stripe', c: ['#9a9aa8', '#6a6a7a'], pat: 'tabby', rar: 1, zone: 3, acc: 'collar' },
    { n: 'Lava Lynx', c: ['#e8a060', '#b0602a'], pat: 'spots', rar: 1, zone: 4, eye: '#3ac86a' },
    { n: 'Honey Bun', c: ['#ffe0a0', '#f0b860'], pat: 'tabby', rar: 1, zone: -1, acc: 'bow' },
    { n: 'Bluebell', c: ['#9aa8c8', '#6a789a'], pat: 'plain', rar: 1, zone: -1, eye: '#ffb03a', acc: 'bell' },
    { n: 'Cotton Candy', c: ['#ffd0e8', '#f0a0c8'], pat: 'plain', rar: 2, zone: -1, acc: 'bow' },
    { n: 'Lucky Patches', c: ['#f8f0e4', '#d8c8b0'], pat: 'calico', rar: 2, zone: 1, acc: 'bell' },
    { n: 'Royal Fluff', c: ['#f4e8d4', '#c8b088'], pat: 'points', rar: 2, zone: 3, eye: '#3a8ae0', acc: 'crown' },
    { n: 'Forest Ghost', c: ['#e8f4e8', '#b0c8b0'], pat: 'tux', rar: 2, zone: 2, eye: '#3ac86a' },
    { n: 'Ember Kitten', c: ['#ff6a3a', '#c8301a'], pat: 'tabby', rar: 2, zone: 4, acc: 'collar' },
    { n: 'Starry Night', c: ['#3a3a7a', '#1e1e4a'], pat: 'spots', rar: 2, zone: 5, eye: '#ffd23a', acc: 'crown', star: true }
  ];
  const BREED_W = [10, 3, 1];
  const SHELTER_GOALS = [{ n: 6, r: 300 }, { n: 12, r: 1000 }, { n: 18, r: 2500 }, { n: 24, r: 6000 }];
  function pickBreed(d) {
    const zi = Math.floor(Math.max(0, d) / ZLEN) % ZONES.length;
    let tot = 0; const ok = [];
    BREEDS.forEach((b, i) => { if (b.zone === -1 || b.zone === zi) { const w = BREED_W[b.rar] * (b.zone === zi ? 2.5 : 1); ok.push([i, w]); tot += w; } });
    let r = Math.random() * tot; for (const [i, w] of ok) { r -= w; if (r <= 0) return i; } return 0;
  }

  const SIL_BREED = { c: ['#8a94a8', '#6a7488'], pat: 'plain' }; let catSil = false;

  // ---------- Save ----------
  const S = {
    coins: store.get('coins', 0), cats: store.get('cats', 0), best: store.get('best', 0), ups: store.get('ups', {}),
    runs: store.get('runs', 0), tut: store.get('tut', 0), totalDist: store.get('totalDist', 0), fires: store.get('fires', 0),
    crew: store.get('crew', { riley: 1 }), sel: store.get('sel', 'riley'), kit: store.get('kit', null), goals: store.get('goals', []),
    rank: store.get('rank', 1), mis: store.get('mis', null), dly: store.get('dly', null), ach: store.get('ach', []), chests: store.get('chests', 0), bosses: store.get('bosses', 0),
    save() { for (const k of ['coins', 'cats', 'best', 'ups', 'runs', 'tut', 'totalDist', 'fires', 'crew', 'sel', 'kit', 'goals', 'rank', 'mis', 'dly', 'ach', 'chests', 'bosses']) store.set(k, this[k]); }
  };
  // migration from stage 1 saves: kitties rescued before the shelter existed become common breeds
  if (!S.kit) { S.kit = {}; for (let i = 0; i < Math.min(S.cats, 60); i++) { const b = i % 5; S.kit[b] = (S.kit[b] || 0) + 1; } S.save(); }
  if (!S.crew.riley) S.crew.riley = 1;
  if (!S.crew[S.sel]) S.sel = 'riley';
  let goalsReady = false; function goalsInit() { if (!goalsReady) { goalsReady = true; ensureGoals(); S.save(); } }
  let trial = null; // crew member tried for one run (rewarded ad)
  const todayStr = () => new Date().toISOString().slice(0, 10);
  const daily = store.get('daily', { day: '', claimed: false, doubled: false });
  if (daily.day !== todayStr()) { daily.day = todayStr(); daily.claimed = false; daily.doubled = false; }
  const DAILY_GIFT = 100;

  // ---------- State ----------
  const COVER = /[?&]cover/.test(location.search);
  let state = 'menu', t = 0, buttons = [], hover = null, toast = null, parts = [], floats = [], scroll = 0;
  let run = null, lay = null, overInfo = null, paused = false;

  // ---------- Layout / projection ----------
  function resize() {
    DPR = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    if (skyCv) { const sd = Math.min(DPR, 1.5); skyCv.width = Math.round(W * sd); skyCv.height = Math.round(H * sd); skyCv._s = sd; }
    const mW = Math.min(W, H * 1.05, 760);
    const F = 0.47 * mW / ((RW + 0.25) / CD);
    const groundY = H * (W > H ? 0.86 : 0.83);
    const targetHY = H * (W > H ? 0.3 : 0.27);
    const CH = clamp((groundY - targetHY) * CD / F, 2.6, 14);
    lay = { F, CH, hY: groundY - CH * F / CD, cx: W / 2, portrait: H > W, u: clamp(Math.min(W, H) / 420, 0.8, 1.6) };
  }
  // relative z (to the player); returns screen x, y and scale (px per metre)
  function P(x, y, z) {
    const zc = z + CD; if (zc < 0.35) return null;
    const s = lay.F / zc; return { x: lay.cx + x * s, y: lay.hY + (lay.CH - y) * s, s };
  }

  // ---------- Drawing helpers ----------
  function rr(x, y, w, h, r) { r = Math.min(r, w / 2, h / 2); g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }
  function txt(s, x, y, size, col = '#fff', align = 'center', stroke = 'rgba(20,30,50,0.85)', weight = 900) {
    g.font = `${weight} ${size}px "Trebuchet MS", system-ui, sans-serif`; g.textAlign = align; g.textBaseline = 'middle';
    if (stroke) { g.lineJoin = 'round'; g.lineWidth = Math.max(2, size * 0.18); g.strokeStyle = stroke; g.strokeText(s, x, y); }
    g.fillStyle = col; g.fillText(s, x, y);
  }
  function rg(x, y, r, c1, c2) { const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r * 1.1); gr.addColorStop(0, c1); gr.addColorStop(1, c2); return gr; }
  function lgV(y0, y1, stops) { const gr = g.createLinearGradient(0, y0, 0, y1); stops.forEach((c, i) => gr.addColorStop(i / (stops.length - 1), c)); return gr; }
  function shade(hex, k) { const n = parseInt(hex.slice(1), 16); let r = n >> 16, gg = (n >> 8) & 255, b = n & 255; r = clamp(Math.round(r * k), 0, 255); gg = clamp(Math.round(gg * k), 0, 255); b = clamp(Math.round(b * k), 0, 255); return '#' + ((1 << 24) | (r << 16) | (gg << 8) | b).toString(16).slice(1); }
  function quad(a, b, c, d) { g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.lineTo(c.x, c.y); g.lineTo(d.x, d.y); g.closePath(); }
  function coinIcon(x, y, r) { g.fillStyle = rg(x, y, r, '#fff6a0', '#f2a81a'); g.strokeStyle = '#8a5208'; g.lineWidth = Math.max(1.5, r * 0.16); g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.stroke(); g.strokeStyle = 'rgba(138,82,8,0.6)'; g.lineWidth = Math.max(1, r * 0.12); g.beginPath(); g.arc(x, y, r * 0.6, 0, TAU); g.stroke(); }
  function heartIcon(x, y, r, col = '#ff4a6a', empty = false) {
    g.save(); g.translate(x, y); g.beginPath(); g.moveTo(0, r * 0.9); g.bezierCurveTo(-r * 1.4, -r * 0.1, -r * 0.7, -r * 1.2, 0, -r * 0.45); g.bezierCurveTo(r * 0.7, -r * 1.2, r * 1.4, -r * 0.1, 0, r * 0.9); g.closePath();
    g.fillStyle = empty ? 'rgba(0,0,0,0.3)' : col; g.fill(); g.strokeStyle = empty ? 'rgba(255,255,255,0.5)' : '#8a1030'; g.lineWidth = Math.max(1.5, r * 0.18); g.stroke();
    if (!empty) { g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.ellipse(-r * 0.4, -r * 0.35, r * 0.22, r * 0.14, -0.6, 0, TAU); g.fill(); }
    g.restore();
  }
  function dropIcon(x, y, r, col = '#4ab0ff') { g.save(); g.translate(x, y); g.beginPath(); g.moveTo(0, -r * 1.2); g.bezierCurveTo(r * 0.5, -r * 0.5, r, 0, r, r * 0.3); g.arc(0, r * 0.3, r, 0, Math.PI); g.bezierCurveTo(-r, 0, -r * 0.5, -r * 0.5, 0, -r * 1.2); g.closePath(); g.fillStyle = rg(0, 0, r * 1.2, '#d8f2ff', col); g.fill(); g.strokeStyle = '#0e4a8a'; g.lineWidth = Math.max(1.5, r * 0.16); g.stroke(); g.restore(); }
  function catIcon(x, y, r, col = '#ffb04a') {
    g.save(); g.translate(x, y); g.fillStyle = col; g.strokeStyle = '#4a2a10'; g.lineWidth = Math.max(1.5, r * 0.14);
    g.beginPath(); g.moveTo(-r * 0.9, -r * 0.2); g.lineTo(-r * 0.75, -r * 1.05); g.lineTo(-r * 0.25, -r * 0.62); g.lineTo(r * 0.25, -r * 0.62); g.lineTo(r * 0.75, -r * 1.05); g.lineTo(r * 0.9, -r * 0.2); g.quadraticCurveTo(r * 1.0, r * 0.85, 0, r * 0.85); g.quadraticCurveTo(-r * 1.0, r * 0.85, -r * 0.9, -r * 0.2); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#2a1a10'; g.beginPath(); g.arc(-r * 0.35, r * 0.05, r * 0.13, 0, TAU); g.arc(r * 0.35, r * 0.05, r * 0.13, 0, TAU); g.fill();
    g.fillStyle = '#ff8aa0'; g.beginPath(); g.moveTo(-r * 0.1, r * 0.3); g.lineTo(r * 0.1, r * 0.3); g.lineTo(0, r * 0.42); g.closePath(); g.fill();
    g.restore();
  }
  function button(id, x, y, w, h, label, o = {}) {
    buttons.push({ id, x, y, w, h, clip: listClip });
    const hov = hover && hover.x > x && hover.x < x + w && hover.y > y && hover.y < y + h;
    const c = o.color || ['#ffe36a', '#ffb020'];
    g.fillStyle = 'rgba(0,0,0,0.25)'; rr(x, y + 3, w, h, h * 0.3); g.fill();
    g.fillStyle = lgV(y, y + h, c); rr(x, y - (hov ? 2 : 0), w, h, h * 0.3); g.fill();
    g.strokeStyle = o.stroke || '#8a5208'; g.lineWidth = 2.5; g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.25)'; rr(x + 4, y + 3 - (hov ? 2 : 0), w - 8, h * 0.35, h * 0.2); g.fill();
    if (o.draw) o.draw(x + w / 2, y + h / 2 - (hov ? 2 : 0));
    else txt(label, x + w / 2, y + h / 2 - (hov ? 2 : 0), o.fs || h * 0.4, o.tc || '#fff', 'center', o.ts || 'rgba(100,50,0,0.9)');
  }
  function adButton(id, placement, x, y, w, h, label, fs) {
    if (Ads.canShow(placement)) { button(id, x, y, w, h, label, { color: ['#c9a8ff', '#7a4ee0'], stroke: '#2e1470', ts: 'rgba(40,10,90,0.9)', fs: fs || Math.min(h * 0.4, 20) }); return true; }
    const cd = Ads.cooldownLeft ? Ads.cooldownLeft(placement) : 0;
    if (cd > 0) { g.fillStyle = 'rgba(0,0,0,0.3)'; rr(x, y, w, h, h * 0.3); g.fill(); txt('▶ ' + Math.floor(cd / 60) + ':' + String(cd % 60).padStart(2, '0'), x + w / 2, y + h / 2, Math.min(h * 0.36, 16), '#fff', 'center', null, 800); }
    return false;
  }
  function toastMsg(m) { toast = { m, t: 2.4 }; }
  function part(x, y, o) { if (parts.length > 420) return; const a = o.a != null ? o.a + rnd(-0.4, 0.4) : rnd(0, TAU), s = (o.sp || 120) * rnd(0.4, 1); parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - (o.up || 0), life: o.life || 0.7, max: o.life || 0.7, col: o.col, size: o.size || 4, grav: o.grav == null ? 500 : o.grav, grow: o.grow || 0 }); }
  function floatTxt(x, y, s, col = '#fff', size = 22) { floats.push({ x, y, s, col, life: 1.1, size }); }

  // ---------- Sprites ----------
  const CAT_COLS = [['#ffb04a', '#e07a1a'], ['#f4f0ea', '#c8beb0'], ['#5a5a66', '#34343e'], ['#c8a07a', '#9a7450'], ['#f8d8a8', '#e0a860'], ['#8a8a9a', '#5a5a6a']];

  // firefighter seen from behind; (x,y) = feet on screen, s = px per metre
  function drawRunner(x, y, s, r) {
    const C = crewById(r.crew || S.sel), SKIN = { coat: C.coat, helmet: C.helm, stripe: C.stripe, pants: '#3a3a5a', face: TONES[C.tone] };
    const ph = r.phase, onGround = r.y <= 0.01, sliding = r.slide > 0;
    const blink = r.inv > 0 && Math.floor(t * 14) % 2 === 0;
    g.save(); g.translate(x, y); g.scale(s / 100, s / 100); // 100 units = 1 m
    if (blink) g.globalAlpha = 0.45;
    // shadow is drawn by the caller
    const bob = onGround && !sliding ? Math.abs(Math.sin(ph)) * 6 : 0;
    const sq = sliding ? 0.55 : 1;
    g.translate(0, -bob);
    // legs + boots
    const legA = onGround && !sliding ? Math.sin(ph) : 0.4;
    for (const sd of [-1, 1]) {
      const lift = sliding ? 0 : Math.max(0, sd * legA) * 22, back = sliding ? 0 : sd * legA * 8;
      g.fillStyle = SKIN.pants; g.strokeStyle = '#141428'; g.lineWidth = 5;
      rr(sd * 18 - 12, -70 * sq - lift * 0.3, 24, 58 * sq, 9); g.fill(); g.stroke();
      g.fillStyle = '#2a2a34'; rr(sd * 18 - 15, -22 - lift + back * 0.2, 30, 24, 9); g.fill(); g.stroke();
      g.fillStyle = SKIN.stripe; g.fillRect(sd * 18 - 12, -48 * sq - lift * 0.3, 24, 6);
    }
    g.translate(0, sliding ? 26 : 0);
    // coat
    const cy = -150 * (sliding ? 0.82 : 1);
    g.fillStyle = lgV(cy, cy + 90, SKIN.coat); g.strokeStyle = '#4a0a06'; g.lineWidth = 6;
    rr(-48, cy, 96, 92, 26); g.fill(); g.stroke();
    g.fillStyle = SKIN.stripe; g.fillRect(-46, cy + 58, 92, 10); g.fillStyle = 'rgba(255,255,255,0.5)'; g.fillRect(-46, cy + 60, 92, 3);
    // arms
    const sw = onGround && !sliding ? Math.sin(ph) * 10 : 0;
    for (const sd of [-1, 1]) { g.fillStyle = SKIN.coat[1]; g.strokeStyle = '#4a0a06'; g.lineWidth = 5; rr(sd * 52 - 13, cy + 10 + sd * sw, 26, 56, 12); g.fill(); g.stroke(); g.fillStyle = SKIN.stripe; g.fillRect(sd * 52 - 12, cy + 44 + sd * sw, 24, 7); }
    // water tank backpack (shows how much water is left)
    const tk = r.water / r.tank;
    g.fillStyle = lgV(cy + 4, cy + 84, ['#f0f6ff', '#9ab0c8']); g.strokeStyle = '#2a3a54'; g.lineWidth = 5; rr(-30, cy + 2, 60, 80, 20); g.fill(); g.stroke();
    g.save(); rr(-22, cy + 12, 44, 62, 12); g.clip(); g.fillStyle = 'rgba(30,60,100,0.35)'; g.fillRect(-22, cy + 12, 44, 62);
    const wl = cy + 74 - 62 * tk; g.fillStyle = r.foam > 0 ? lgV(wl, cy + 74, ['#ffffff', '#c8f0ff']) : lgV(wl, cy + 74, ['#7ad0ff', '#2a8ae0']);
    g.beginPath(); g.moveTo(-22, wl + Math.sin(t * 9) * 2); g.quadraticCurveTo(0, wl - 4 - Math.sin(t * 9) * 2, 22, wl + Math.sin(t * 9 + 1) * 2); g.lineTo(22, cy + 74); g.lineTo(-22, cy + 74); g.closePath(); g.fill();
    g.restore(); g.strokeStyle = '#2a3a54'; g.lineWidth = 3; rr(-22, cy + 12, 44, 62, 12); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.6)'; rr(-17, cy + 16, 8, 30, 4); g.fill();
    // hose from the tank over the shoulder
    g.strokeStyle = '#ffd23a'; g.lineWidth = 12; g.lineCap = 'round'; g.beginPath(); g.moveTo(20, cy + 20); g.quadraticCurveTo(60, cy - 10, 56, cy + 30); g.stroke();
    g.strokeStyle = '#8a5a06'; g.lineWidth = 3; g.stroke(); g.lineCap = 'butt';
    // head + helmet
    const hy = cy - 22;
    g.fillStyle = SKIN.face; g.strokeStyle = '#5a3020'; g.lineWidth = 5; g.beginPath(); g.arc(0, hy, 34, 0, TAU); g.fill(); g.stroke();
    g.fillStyle = lgV(hy - 60, hy + 10, SKIN.helmet); g.strokeStyle = '#6a4406'; g.lineWidth = 6;
    g.beginPath(); g.ellipse(0, hy + 2, 58, 18, 0, 0, TAU); g.fill(); g.stroke();
    g.beginPath(); g.arc(0, hy - 4, 40, Math.PI, TAU); g.lineTo(40, hy + 2); g.lineTo(-40, hy + 2); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.ellipse(-16, hy - 26, 12, 7, -0.5, 0, TAU); g.fill();
    g.strokeStyle = SKIN.helmet[1]; g.lineWidth = 6; g.beginPath(); g.moveTo(0, hy - 44); g.lineTo(0, hy - 2); g.stroke();
    runnerAcc(C, hy);
    if (r.shield > 0) { g.globalAlpha = 0.35 + Math.sin(t * 6) * 0.1; g.fillStyle = '#8ad8ff'; g.beginPath(); g.ellipse(0, -110, 92, 140, 0, 0, TAU); g.fill(); g.globalAlpha = 1; g.strokeStyle = 'rgba(200,240,255,0.9)'; g.lineWidth = 5; g.stroke(); }
    g.restore();
  }

  // cute flame creature; (x,y) = base on screen, s = px per metre, size in metres
  function drawFlame(x, y, s, o) {
    const sz = o.size * (0.45 + 0.55 * (o.hpk || 0)), k = s * sz;
    if (!(k >= 1.5)) return;
    const fl = Math.sin(t * 13 + o.seed) * 0.06, fl2 = Math.sin(t * 9 + o.seed * 2) * 0.05;
    g.save(); g.translate(x, y);
    g.fillStyle = 'rgba(255,140,40,0.25)'; g.beginPath(); g.ellipse(0, -k * 0.35, k * 0.75, k * 0.6, 0, 0, TAU); g.fill();
    const layer = (w, h, c1, c2, sx) => { g.fillStyle = lgV(-h * k, 0, [c1, c2]); g.beginPath(); g.moveTo(-w * k, 0); g.bezierCurveTo(-w * k * 1.1, -h * k * 0.5, -w * k * 0.3 + sx * k, -h * k * 0.65, sx * k, -h * k); g.bezierCurveTo(w * k * 0.3 + sx * k, -h * k * 0.65, w * k * 1.1, -h * k * 0.5, w * k, 0); g.quadraticCurveTo(0, k * 0.12, -w * k, 0); g.closePath(); g.fill(); };
    layer(0.5, 1.05 + fl, '#ff7a2a', '#e8301a', fl2 * 2);
    g.strokeStyle = 'rgba(120,20,0,0.55)'; g.lineWidth = Math.max(1, k * 0.04); g.stroke();
    layer(0.36, 0.78 - fl, '#ffd04a', '#ff8a20', -fl2 * 2);
    layer(0.2, 0.45 + fl, '#fffbd0', '#ffd860', fl2);
    // face
    const ey = -k * 0.32, blink = ((t * 0.6 + o.seed) % 3) < 0.1;
    g.fillStyle = '#fff'; for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * k * 0.15, ey, k * 0.09, blink ? k * 0.02 : k * (o.wet ? 0.12 : 0.1), 0, 0, TAU); g.fill(); }
    g.fillStyle = '#3a1004'; if (!blink) for (const sx of [-1, 1]) { g.beginPath(); g.arc(sx * k * 0.15 + (o.wet ? 0 : k * 0.02), ey + k * 0.02, k * 0.045, 0, TAU); g.fill(); }
    g.strokeStyle = '#7a2004'; g.lineWidth = Math.max(1, k * 0.035); g.beginPath();
    if (o.wet) { g.arc(0, ey + k * 0.17, k * 0.05, 0, TAU); } else { g.arc(0, ey + k * 0.1, k * 0.09, 0.2, Math.PI - 0.2); }
    g.stroke();
    g.restore();
  }
  function drawCat(x, y, s, c, ph) {
    const k = s * 0.55; if (k < 1.5) return;
    const B = catSil ? SIL_BREED : (BREEDS[(c | 0) % BREEDS.length] || BREEDS[0]), [c1, c2] = B.c, dark = shade(c2, 0.7);
    g.save(); g.translate(x, y);
    const lw = Math.max(1, k * 0.05);
    // tail
    g.strokeStyle = B.pat === 'points' ? shade(c2, 0.55) : c2; g.lineWidth = Math.max(2, k * 0.12); g.lineCap = 'round'; g.beginPath(); g.moveTo(k * 0.3, -k * 0.15); g.quadraticCurveTo(k * 0.75, -k * 0.2, k * 0.6 + Math.sin(t * 4 + ph) * k * 0.15, -k * 0.7); g.stroke(); g.lineCap = 'butt';
    // body
    g.strokeStyle = '#3a2010'; g.lineWidth = lw;
    g.fillStyle = lgV(-k * 0.8, 0, [c1, c2]); g.beginPath(); g.ellipse(0, -k * 0.35, k * 0.38, k * 0.38, 0, 0, TAU); g.fill();
    if (k > 4) {
      g.save(); g.beginPath(); g.ellipse(0, -k * 0.35, k * 0.38, k * 0.38, 0, 0, TAU); g.clip();
      if (B.pat === 'tabby') { g.strokeStyle = dark; g.lineWidth = k * 0.07; for (let i = -1; i <= 1; i++) { g.beginPath(); g.moveTo(-k * 0.4, -k * 0.35 + i * k * 0.16); g.quadraticCurveTo(-k * 0.15, -k * 0.42 + i * k * 0.16, -k * 0.05, -k * 0.35 + i * k * 0.16); g.stroke(); g.beginPath(); g.moveTo(k * 0.4, -k * 0.35 + i * k * 0.16); g.quadraticCurveTo(k * 0.15, -k * 0.42 + i * k * 0.16, k * 0.05, -k * 0.35 + i * k * 0.16); g.stroke(); } }
      else if (B.pat === 'spots') { g.fillStyle = B.star ? '#ffe878' : dark; for (const [sx, sy, sr] of [[-0.2, -0.5, 0.08], [0.18, -0.28, 0.07], [-0.1, -0.18, 0.06], [0.22, -0.55, 0.05]]) { g.beginPath(); g.arc(sx * k, sy * k, sr * k, 0, TAU); g.fill(); } }
      else if (B.pat === 'tux') { g.fillStyle = '#fbfbff'; g.beginPath(); g.ellipse(0, -k * 0.25, k * 0.17, k * 0.3, 0, 0, TAU); g.fill(); }
      else if (B.pat === 'calico') { g.fillStyle = '#ff9a3a'; g.beginPath(); g.ellipse(-k * 0.2, -k * 0.5, k * 0.18, k * 0.13, 0.4, 0, TAU); g.fill(); g.fillStyle = '#3a3036'; g.beginPath(); g.ellipse(k * 0.22, -k * 0.24, k * 0.16, k * 0.12, -0.3, 0, TAU); g.fill(); }
      else if (B.pat === 'points') { g.fillStyle = shade(c2, 0.55); g.fillRect(-k * 0.4, -k * 0.08, k * 0.8, k * 0.12); }
      g.restore();
    }
    g.strokeStyle = '#3a2010'; g.lineWidth = lw; g.beginPath(); g.ellipse(0, -k * 0.35, k * 0.38, k * 0.38, 0, 0, TAU); g.stroke();
    // head
    const hy = -k * 0.9 + Math.sin(t * 3 + ph) * k * 0.02;
    const headPath = () => { g.beginPath(); g.moveTo(-k * 0.34, hy - k * 0.05); g.lineTo(-k * 0.3, hy - k * 0.42); g.lineTo(-k * 0.1, hy - k * 0.25); g.lineTo(k * 0.1, hy - k * 0.25); g.lineTo(k * 0.3, hy - k * 0.42); g.lineTo(k * 0.34, hy - k * 0.05); g.quadraticCurveTo(k * 0.38, hy + k * 0.3, 0, hy + k * 0.28); g.quadraticCurveTo(-k * 0.38, hy + k * 0.3, -k * 0.34, hy - k * 0.05); g.closePath(); };
    g.fillStyle = c1; headPath(); g.fill();
    if (k > 4) {
      g.save(); headPath(); g.clip();
      if (B.pat === 'tabby') { g.strokeStyle = dark; g.lineWidth = k * 0.05; for (const sx of [-0.08, 0, 0.08]) { g.beginPath(); g.moveTo(sx * k, hy - k * 0.24); g.lineTo(sx * k * 0.6, hy - k * 0.1); g.stroke(); } }
      else if (B.pat === 'tux') { g.fillStyle = '#fbfbff'; g.beginPath(); g.ellipse(0, hy + k * 0.17, k * 0.17, k * 0.12, 0, 0, TAU); g.fill(); }
      else if (B.pat === 'points') { g.fillStyle = shade(c2, 0.55); g.beginPath(); g.ellipse(0, hy + k * 0.1, k * 0.16, k * 0.16, 0, 0, TAU); g.fill(); g.beginPath(); g.moveTo(-k * 0.34, hy - k * 0.1); g.lineTo(-k * 0.3, hy - k * 0.45); g.lineTo(-k * 0.12, hy - k * 0.25); g.fill(); g.beginPath(); g.moveTo(k * 0.34, hy - k * 0.1); g.lineTo(k * 0.3, hy - k * 0.45); g.lineTo(k * 0.12, hy - k * 0.25); g.fill(); }
      else if (B.pat === 'calico') { g.fillStyle = '#ff9a3a'; g.beginPath(); g.ellipse(-k * 0.2, hy - k * 0.15, k * 0.16, k * 0.14, 0, 0, TAU); g.fill(); g.fillStyle = '#3a3036'; g.beginPath(); g.ellipse(k * 0.22, hy - k * 0.18, k * 0.13, k * 0.12, 0, 0, TAU); g.fill(); }
      g.restore();
    }
    g.strokeStyle = '#3a2010'; g.lineWidth = lw; headPath(); g.stroke();
    g.fillStyle = '#ff9ab0'; g.beginPath(); g.moveTo(-k * 0.26, hy - k * 0.12); g.lineTo(-k * 0.24, hy - k * 0.32); g.lineTo(-k * 0.14, hy - k * 0.2); g.fill(); g.beginPath(); g.moveTo(k * 0.26, hy - k * 0.12); g.lineTo(k * 0.24, hy - k * 0.32); g.lineTo(k * 0.14, hy - k * 0.2); g.fill();
    const blink = ((t * 0.5 + ph) % 3) < 0.12;
    for (const sx of [-1, 1]) {
      if (B.eye && !blink && k > 6) { g.fillStyle = B.eye; g.beginPath(); g.ellipse(sx * k * 0.13, hy + k * 0.02, k * 0.065, k * 0.08, 0, 0, TAU); g.fill(); }
      g.fillStyle = '#2a1a10'; g.beginPath(); g.ellipse(sx * k * 0.13, hy + k * 0.02, k * (B.eye ? 0.03 : 0.05), blink ? k * 0.01 : k * 0.07, 0, 0, TAU); g.fill();
      if (!blink && k > 8) { g.fillStyle = '#fff'; g.beginPath(); g.arc(sx * k * 0.13 - k * 0.02, hy - k * 0.02, k * 0.018, 0, TAU); g.fill(); }
    }
    g.fillStyle = '#ff7a90'; g.beginPath(); g.moveTo(-k * 0.04, hy + k * 0.1); g.lineTo(k * 0.04, hy + k * 0.1); g.lineTo(0, hy + k * 0.15); g.fill();
    // accessories
    if (B.acc === 'bow') { g.fillStyle = '#ff5a9a'; g.strokeStyle = '#8a1040'; g.lineWidth = lw * 0.8; g.beginPath(); g.moveTo(k * 0.18, hy - k * 0.3); g.lineTo(k * 0.04, hy - k * 0.4); g.lineTo(k * 0.06, hy - k * 0.2); g.closePath(); g.moveTo(k * 0.18, hy - k * 0.3); g.lineTo(k * 0.32, hy - k * 0.42); g.lineTo(k * 0.32, hy - k * 0.2); g.closePath(); g.fill(); g.stroke(); }
    else if (B.acc === 'collar' || B.acc === 'bell') { g.strokeStyle = B.acc === 'bell' ? '#3a8ae0' : '#e83a3a'; g.lineWidth = k * 0.07; g.beginPath(); g.arc(0, hy + k * 0.05, k * 0.27, 0.6, Math.PI - 0.6); g.stroke(); if (B.acc === 'bell') { g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(0, hy + k * 0.33, k * 0.06, 0, TAU); g.fill(); } }
    else if (B.acc === 'crown') { g.fillStyle = '#ffd23a'; g.strokeStyle = '#8a5a06'; g.lineWidth = lw * 0.8; g.beginPath(); g.moveTo(-k * 0.14, hy - k * 0.26); g.lineTo(-k * 0.14, hy - k * 0.42); g.lineTo(-k * 0.07, hy - k * 0.33); g.lineTo(0, hy - k * 0.46); g.lineTo(k * 0.07, hy - k * 0.33); g.lineTo(k * 0.14, hy - k * 0.42); g.lineTo(k * 0.14, hy - k * 0.26); g.closePath(); g.fill(); g.stroke(); }
    g.restore();
  }
  // helmet accessories, seen from behind (in drawRunner units: 100 = 1 m)
  function runnerAcc(C, hy) {
    const a = C.acc;
    if (a === 'ponytail') { g.fillStyle = C.hair; g.strokeStyle = '#2a1408'; g.lineWidth = 4; g.beginPath(); g.ellipse(Math.sin(t * 8) * 6, hy + 30, 13, 26, Math.sin(t * 8) * 0.25, 0, TAU); g.fill(); g.stroke(); }
    else if (a === 'scarf') { g.strokeStyle = '#ff5a9a'; g.lineWidth = 10; g.lineCap = 'round'; g.beginPath(); g.moveTo(-10, hy + 30); g.quadraticCurveTo(-36, hy + 40 + Math.sin(t * 10) * 6, -56, hy + 30 + Math.sin(t * 10 + 1) * 10); g.stroke(); g.lineCap = 'butt'; }
    else if (a === 'goggles') { g.strokeStyle = '#2a2a3a'; g.lineWidth = 7; g.beginPath(); g.moveTo(-40, hy - 4); g.lineTo(40, hy - 4); g.stroke(); g.fillStyle = '#5ae0ff'; g.beginPath(); g.ellipse(-30, hy - 6, 9, 7, 0, 0, TAU); g.ellipse(30, hy - 6, 9, 7, 0, 0, TAU); g.fill(); }
    else if (a === 'star') { starPath(0, hy - 22, 14, 6); g.fillStyle = '#fff3a0'; g.fill(); g.strokeStyle = '#a87a06'; g.lineWidth = 3; g.stroke(); }
    else if (a === 'bow') { g.fillStyle = '#ff5a9a'; g.strokeStyle = '#8a1040'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, hy - 40); g.lineTo(-22, hy - 54); g.lineTo(-22, hy - 28); g.closePath(); g.moveTo(0, hy - 40); g.lineTo(22, hy - 54); g.lineTo(22, hy - 28); g.closePath(); g.fill(); g.stroke(); }
    else if (a === 'ears') { g.fillStyle = C.helm[0]; g.strokeStyle = '#6a4406'; g.lineWidth = 4; for (const sd of [-1, 1]) { g.beginPath(); g.moveTo(sd * 18, hy - 36); g.lineTo(sd * 30, hy - 66); g.lineTo(sd * 38, hy - 28); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#ff9ab0'; g.beginPath(); g.moveTo(sd * 23, hy - 36); g.lineTo(sd * 30, hy - 56); g.lineTo(sd * 34, hy - 33); g.closePath(); g.fill(); g.fillStyle = C.helm[0]; } }
    else if (a === 'flower') { for (let i = 0; i < 5; i++) { const an = i * TAU / 5; g.fillStyle = '#ff8ab0'; g.beginPath(); g.arc(26 + Math.cos(an) * 8, hy - 28 + Math.sin(an) * 8, 7, 0, TAU); g.fill(); } g.fillStyle = '#ffd23a'; g.beginPath(); g.arc(26, hy - 28, 6, 0, TAU); g.fill(); }
    else if (a === 'crown') { g.fillStyle = lgV(hy - 80, hy - 40, ['#fff3a0', '#ffb01a']); g.strokeStyle = '#8a5a06'; g.lineWidth = 4; g.beginPath(); g.moveTo(-22, hy - 40); g.lineTo(-24, hy - 70); g.lineTo(-11, hy - 55); g.lineTo(0, hy - 76); g.lineTo(11, hy - 55); g.lineTo(24, hy - 70); g.lineTo(22, hy - 40); g.closePath(); g.fill(); g.stroke(); g.fillStyle = '#ff4a6a'; g.beginPath(); g.arc(0, hy - 50, 5, 0, TAU); g.fill(); }
  }
  function starPath(x, y, r1, r2) { g.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? r1 * 0.45 : r1, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); }
  // front-facing portrait for the crew screen; r = radius of the face
  function crewPortrait(C, x, y, r, locked) {
    g.save(); g.translate(x, y); const k = r / 34;
    g.scale(k, k);
    if (locked) g.globalAlpha = 1;
    const sil = locked ? '#5a6478' : null;
    // shoulders / coat
    g.fillStyle = sil || lgV(30, 80, C.coat); g.strokeStyle = sil ? '#3a4458' : '#4a0a06'; g.lineWidth = 5; rr(-40, 26, 80, 22, 11); g.fill(); g.stroke();
    if (!sil) { g.fillStyle = C.stripe; g.fillRect(-38, 36, 76, 6); }
    // hair behind
    if (!sil && C.acc === 'ponytail') { g.fillStyle = C.hair; g.beginPath(); g.ellipse(30, 10, 12, 22, -0.3, 0, TAU); g.fill(); }
    // face
    const bob = Math.sin(t * 2.4 + x * 0.01) * 1.5;
    g.translate(0, bob);
    g.fillStyle = sil || TONES[C.tone]; g.strokeStyle = sil ? '#3a4458' : '#5a3020'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 32, 0, TAU); g.fill(); g.stroke();
    if (!sil) {
      g.fillStyle = C.hair; g.beginPath(); g.ellipse(-14, -18, 14, 9, 0.4, 0, TAU); g.ellipse(12, -19, 14, 8, -0.4, 0, TAU); g.fill();
      const blink = ((t * 0.4 + x * 0.003) % 3.2) < 0.12;
      g.fillStyle = '#2a1a10'; for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * 11, 2, 4.5, blink ? 1 : 6, 0, 0, TAU); g.fill(); if (!blink) { g.fillStyle = '#fff'; g.beginPath(); g.arc(sx * 11 - 1.5, 0, 1.8, 0, TAU); g.fill(); g.fillStyle = '#2a1a10'; } }
      g.fillStyle = 'rgba(255,110,110,0.35)'; g.beginPath(); g.arc(-20, 12, 6, 0, TAU); g.arc(20, 12, 6, 0, TAU); g.fill();
      g.strokeStyle = '#6a2a10'; g.lineWidth = 3; g.beginPath(); g.arc(0, 11, 9, 0.25, Math.PI - 0.25); g.stroke();
    }
    // helmet
    g.fillStyle = sil || lgV(-60, 0, C.helm); g.strokeStyle = sil ? '#3a4458' : '#6a4406'; g.lineWidth = 5;
    g.beginPath(); g.ellipse(0, -14, 50, 12, 0, 0, TAU); g.fill(); g.stroke();
    g.beginPath(); g.arc(0, -18, 34, Math.PI, TAU); g.lineTo(34, -14); g.lineTo(-34, -14); g.closePath(); g.fill(); g.stroke();
    if (!sil) {
      g.fillStyle = '#fff3a0'; g.strokeStyle = '#a87a06'; g.lineWidth = 2.5; starPath(0, -32, 9, 4); g.fill(); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.ellipse(-16, -36, 9, 5, -0.5, 0, TAU); g.fill();
      if (C.acc === 'goggles') { g.fillStyle = '#5ae0ff'; g.strokeStyle = '#2a2a3a'; g.lineWidth = 3; for (const sx of [-1, 1]) { g.beginPath(); g.ellipse(sx * 14, -22, 9, 6, 0, 0, TAU); g.fill(); g.stroke(); } }
      else if (C.acc === 'scarf') { g.fillStyle = '#ff5a9a'; rr(-26, 24, 52, 12, 6); g.fill(); g.fillRect(14, 28, 10, 22); }
      else if (C.acc !== 'none' && C.acc !== 'ponytail') { const hy = 10; g.save(); g.translate(0, -26); g.scale(0.8, 0.8); runnerAcc(C, hy); g.restore(); }
    }
    if (locked) txt('?', 0, -2, 30, '#c8d0e0', 'center', 'rgba(20,30,50,0.6)');
    g.restore();
  }

  // ---------- Run ----------
  let activeId = 'riley';
  function perk(kind) { const C = crewById(activeId), lv = Math.max(1, S.crew[activeId] || 1); return C.perk === kind ? perkAt(C, lv) : 0; }
  const BOSS_EVERY = 2000;
  function spawnBoss() {
    const R = run, k = Math.floor(R.dist / BOSS_EVERY);
    for (const ob of R.objs) if (ob.z - R.dist > 6 && !['coin', 'wfire'].includes(ob.k)) ob.gone = true;
    const hp = 12 + 9 * k * (zoneAt(R.dist).kind === 'rock' ? 1.15 : 1);
    const ob = { k: 'boss', lane: 0, z: R.dist + 15, y: 0, hp, maxhp: hp, size: 5.5, seed: 1 };
    R.objs.push(ob); R.boss = { ob, t: 14, k, throwT: 2.2 }; R.water = R.tank;
    Sound.power();
  }
  function stepBoss(dt) {
    const R = run, B = R.boss; if (!B) return;
    B.ob.z = R.dist + 15 - Math.min(3, (14 - B.t) * 0.25); B.t -= dt; B.throwT -= dt;
    if (B.throwT <= 0) { B.throwT = Math.max(1.1, 2.2 - B.k * 0.15); const l = rint(-1, 1); R.objs.push({ k: 'fire', lane: l, z: B.ob.z - 1.5, y: 0, hp: 1, maxhp: 1, size: 0.9, seed: Math.random() * 9 }); const p = P(l * LW, 1.2, B.ob.z - R.dist); if (p) for (let i = 0; i < 6; i++) part(p.x, p.y, { col: '#ffb04a', sp: 120, up: 80, life: 0.5, size: 4 }); }
    if (B.ob.hp <= 0) {
      const r = 150 * B.k * (R.x2 > 0 ? 2 : 1); R.coins += r; R.bosses++; R.fires++; B.ob.gone = true; R.boss = null; R.nextBoss += BOSS_EVERY; R.water = R.tank;
      Sound.psssh(); Sound.power(); Platform.happytime(); toastMsg('Big Blaze soaked! +' + r);
      const p = P(0, 2, B.ob.z - R.dist); if (p) { for (let i = 0; i < 40; i++) part(p.x + rnd(-80, 80), p.y, { col: 'rgba(235,245,255,0.85)', sp: 160, up: 160, life: 1.3, size: 10, grav: -40, grow: 16 }); floatTxt(p.x, p.y - 40, '+' + r, '#ffe14a', 34); }
      for (let i = 0; i < 2; i++) R.objs.push({ k: 'cat', lane: i ? 1 : -1, z: R.dist + 10, y: 0, c: pickBreed(R.dist), seed: Math.random() * 9, jump: 1 });
    } else if (B.t <= 0) { B.ob.gone = true; R.boss = null; R.nextBoss += BOSS_EVERY; toastMsg('Big Blaze ran away! Next time!'); }
  }
  function newRun(head) {
    activeId = trial || S.sel;
    const tank = upVal('tank') * (1 + perk('tank'));
    run = {
      dist: 0, speed: 9, lane: 0, x: 0, y: 0, vy: 0, slide: 0, phase: 0, hearts: upVal('heart') + perk('heart'), maxHearts: upVal('heart') + perk('heart'), inv: 0,
      water: tank, tank, coins: 0, cats: 0, fires: 0, objs: [], blds: [], genZ: 26, bz: [-10, -10], target: null, sprayT: 0,
      x2: 0, foam: 0, dash: head ? 9 : perk('startdash'), shield: perk('startshield'), magnet: perk('startmagnet'), crew: trial || S.sel, trial: !!trial, newBreeds: 0, st: { jumps: 0, slides: 0, pows: 0, hydr: 0, cleanFrom: 0 }, boss: null, nextBoss: BOSS_EVERY, bosses: 0, revived: false, lastHydrant: 0, lastPow: 0, time: 0, tutStep: S.tut ? 99 : 0, tutQ: [], tutMsg: '', tutT: 0, over: false, slowT: 0
    };
    if (head) run.tutStep = 99;
    // first buildings
    for (const sd of [-1, 1]) while (run.bz[sd > 0 ? 1 : 0] < FAR + 10) addBuilding(sd);
    state = 'run'; paused = false; parts = []; floats = [];
    Platform.gameplayStart();
  }
  function addBuilding(sd) {
    const i = sd > 0 ? 1 : 0, z0 = run.bz[i], Z = zoneAt(z0), len = Z.kind === 'tower' ? rnd(7, 11) : Z.kind === 'trees' || Z.kind === 'rock' ? rnd(4, 6) : rnd(6, 9);
    const h = Z.kind === 'tower' ? rnd(12, 22) : Z.kind === 'house' ? rnd(5.5, 8.5) : Z.kind === 'ware' ? rnd(5, 7) : Z.kind === 'trees' ? rnd(5, 7.5) : rnd(3, 6);
    const b = { side: sd, z0, z1: z0 + len, h, col: pick(Z.bld), kind: Z.kind, roof: pick(['#c84a3a', '#6a5a9a', '#3a7a9a', '#9a6a3a']), wins: [] , seed: Math.random() * 100 };
    if (b.kind !== 'trees' && b.kind !== 'rock') {
      const rows = Math.max(1, Math.floor((h - 1.4) / 2.6)), cols = Math.max(1, Math.floor(len / 2.2));
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) b.wins.push({ r, c, lit: Math.random() < 0.5 });
    }
    run.blds.push(b);
    run.bz[i] = b.z1 + (b.kind === 'trees' ? rnd(0.2, 1.5) : rnd(0.6, 2.2));
    // burning window / tree (soak it from the outer lane)
    const d = z0;
    if (d > 60 && Math.random() < clamp(0.18 + d / 6000, 0.18, 0.4)) {
      const wy = b.kind === 'trees' ? h * 0.65 : b.kind === 'rock' ? h * 0.7 : 2.6 + 2.6 * rint(0, Math.max(0, Math.min(2, Math.floor((h - 1.4) / 2.6) - 1)));
      run.objs.push({ k: 'wfire', side: sd, lane: sd, z: z0 + len * rnd(0.3, 0.7), y: wy, hp: 1.6, maxhp: 1.6, seed: Math.random() * 9, size: 1.2, bld: b });
    }
  }
  // ---------- Pattern generator ----------
  function difficulty(d) { return clamp(d / 3000, 0, 1); }
  function genRow(z) {
    const R = run, d = z, df = difficulty(d), o = [];
    const lanes = [-1, 0, 1];
    const add = (k, lane, extra = {}) => { const ob = Object.assign({ k, lane, z, y: 0, seed: Math.random() * 9 }, extra); if (ob.hp != null) ob.maxhp = ob.hp; R.objs.push(ob); o.push(ob); return ob; };
    const fireHp = () => (d < 450 ? 1 : d < 1200 ? pick([1, 1, 2]) : pick([1, 2, 2, 3]) + (d > 3000 ? 1 : 0)) * (zoneAt(d).kind === 'rock' ? 1.3 : 1);
    const coinLine = (lane, n = 6, y = 0) => { for (let i = 0; i < n; i++) R.objs.push({ k: 'coin', lane, z: z + i * 1.6, y: y + 0.7, seed: i }); };
    // tutorial rows on the very first run
    if (R.tutStep < 99 && d < 220) {
      const step = Math.floor((d - 26) / 34);
      if (step === 0) { add('fire', 0, { hp: 1, maxhp: 1, size: 1.1 }); coinLine(-1, 5); R.tutQ.push([z, 'Your hose soaks flames by itself!']); }
      else if (step === 1) { add('cone', 0); coinLine(1, 5); R.tutQ.push([z, 'Swipe ← → to change lanes']); }
      else if (step === 2) { add('barrier', -1); add('barrier', 0); add('barrier', 1); R.tutQ.push([z, 'Swipe ↑ to jump!']); }
      else if (step === 3) { add('pipe', -1); add('pipe', 0); add('pipe', 1); R.tutQ.push([z, 'Swipe ↓ to slide!']); }
      else if (step === 4) { add('cat', 0, { c: 0 }); coinLine(0, 4); R.tutQ.push([z, 'Grab the kitty — rescued!']); }
      else { coinLine(rint(-1, 1), 6); }
      return;
    }
    if (R.boss) { coinLine(pick(lanes), 5); return; }
    const r = Math.random();
    // hydrant when the tank runs low or every ~260 m
    if ((R.water < R.tank * 0.35 || d - R.lastHydrant > 260) && d - R.lastHydrant > 90) { R.lastHydrant = d; add('hydrant', pick(lanes)); }
    // power-up every ~320 m
    if (d - R.lastPow > 320 && Math.random() < 0.5) { R.lastPow = d; const free = lanes.filter(l => !o.some(q => q.lane === l)); if (free.length) add('pow', pick(free), { p: pick(['magnet', 'shield', 'x2', 'foam']), y: 0.9 }); return; }
    if (r < 0.34) {
      // flames: 1–2 lanes (3 lanes only later, one is always small)
      const n = d < 600 ? 1 : d < 1800 ? pick([1, 1, 2]) : pick([1, 2, 2, 3]);
      const ls = lanes.slice().sort(() => Math.random() - 0.5).slice(0, n);
      const fs = ls.map((l, i) => add('fire', l, { hp: i === 2 ? 1 : fireHp(), size: 1.1 + Math.random() * 0.3 }));
      if (Math.random() < 0.35) { const ob = fs[0]; R.objs.push({ k: 'cat', lane: ob.lane, z: z + 3.2, y: 0, c: pickBreed(z), seed: Math.random() * 9 }); }
      const free = lanes.filter(l => !ls.includes(l)); if (free.length) coinLine(pick(free), 5);
    } else if (r < 0.62) {
      // obstacles: always leave a way through
      const types = d < 300 ? ['cone'] : d < 900 ? ['cone', 'barrier', 'pipe'] : ['cone', 'barrier', 'pipe', 'car', 'car'];
      const n = d < 900 ? 1 : d < 2200 ? pick([1, 2]) : pick([1, 2, 2, 3]);
      const ls = lanes.slice().sort(() => Math.random() - 0.5).slice(0, n);
      let blocked = 0;
      ls.forEach(l => { let k = pick(types); if (k === 'car') { if (blocked >= Math.min(n, 2) - 0 && n === 3) k = 'barrier'; if (k === 'car') blocked++; } add(k, l); });
      if (n === 3 && o.every(q => q.k === 'car')) o[0].k = 'barrier';
      const free = lanes.filter(l => !ls.includes(l));
      if (free.length) coinLine(pick(free), 6); else { const low = o.find(q => q.k === 'barrier' || q.k === 'cone'); if (low) coinLine(low.lane, 3, 1.4); }
    } else if (r < 0.72) {
      add('cat', pick(lanes), { c: pickBreed(d) });
      coinLine(pick(lanes), 5);
    } else if (r < 0.8 && d > 500) {
      // mixed: car + flame + coins over a barrier
      const ls = lanes.slice().sort(() => Math.random() - 0.5);
      add('car', ls[0]); add('fire', ls[1], { hp: fireHp(), size: 1.2 }); add('barrier', ls[2]); coinLine(ls[2], 3, 1.4);
    } else {
      const l = pick(lanes); coinLine(l, 8);
      if (d > 200 && Math.random() < 0.5) { const l2 = pick(lanes.filter(q => q !== l)); add('cone', l2); }
    }
  }

  // ---------- Update ----------
  const GRAV = 34, JUMP_V = 12.5;
  function laneTo(dir) { if (!run || paused || run.over) return; const nl = clamp(run.lane + dir, -1, 1); if (nl !== run.lane) { run.lane = nl; Sound.lane(); } }
  function jump() { if (!run || paused || run.over) return; if (run.y <= 0.01) { run.vy = JUMP_V; run.slide = 0; run.st.jumps++; Sound.jump(); } }
  function slide() { if (!run || paused || run.over) return; if (run.y > 0.01) run.vy = -22; if (run.slide <= 0) run.st.slides++; run.slide = 0.75; Sound.slide(); }

  function hit(ob) {
    const R = run;
    if (R.dash > 0 || R.demo) { ob.gone = true; burst(ob); return; }
    if (R.inv > 0) return;
    if (R.shield > 0) { R.shield = 0; ob.gone = true; burst(ob); Sound.bump(); toastMsg('Helmet saved you!'); R.inv = 0.8; return; }
    R.hearts--; R.st.cleanFrom = R.dist; R.inv = 1.6; R.slowT = 0.6; ob.gone = true; Sound.bump(); burst(ob);
    const p = P(R.x, 1.2, 0); if (p) floatTxt(p.x, p.y - 40, 'Oops!', '#ffd0d0', 26);
    if (navigator.vibrate) try { navigator.vibrate(60); } catch (e) {}
    if (R.hearts <= 0) endRun();
  }
  function burst(ob) {
    const p = P(ob.lane * LW, 0.6, ob.z - run.dist); if (!p) return;
    const col = ob.k === 'fire' ? '#ffb04a' : ob.k === 'car' ? '#c8d0dc' : '#ff9a4a';
    for (let i = 0; i < 12; i++) part(p.x, p.y, { col, sp: 220, up: 120, life: 0.6, size: 5 });
  }
  function extinguish(ob) {
    const R = run; ob.gone = true; R.fires++;
    const wx = ob.k === 'wfire' ? ob.side * (FX - 0.3) : ob.lane * LW;
    const p = P(wx, ob.y + 0.6, ob.z - R.dist);
    const gain = Math.round(ob.k === 'wfire' ? 5 : 2 + (ob.maxhp || 1)) * (R.x2 > 0 ? 2 : 1);
    R.coins += gain; Sound.psssh();
    if (p) { for (let i = 0; i < 14; i++) part(p.x, p.y, { col: 'rgba(235,245,255,0.85)', sp: 70, up: 90, life: 1.0, size: 7 * p.s / 40 + 3, grav: -40, grow: 14 }); floatTxt(p.x, p.y - 20, 'Psssh! +' + gain, '#bfe8ff', 20); }
    if (ob.k === 'wfire' && Math.random() < 0.45 + perk('catwin')) { // a kitty jumps out of the window and runs to you
      R.objs.push({ k: 'cat', lane: ob.side, z: ob.z + 6, y: 0, c: ob.cat ? ob.cat - 1 : pickBreed(ob.z), seed: Math.random() * 9, jump: 1 });
    }
  }
  function collect(ob) {
    const R = run; ob.gone = true;
    const p = P(ob.lane * LW, ob.y + 0.5, ob.z - R.dist);
    if (ob.k === 'coin') { R.coins += R.x2 > 0 ? 2 : 1; Sound.coin(); if (p) part(p.x, p.y, { col: '#ffe14a', sp: 80, up: 60, life: 0.4, size: 3 }); }
    else if (ob.k === 'cat') {
      R.cats++; const g1 = Math.round((10 + perk('catcoin')) * (R.x2 > 0 ? 2 : 1)); R.coins += g1; Sound.meow();
      const bi = ob.c | 0, isNew = !S.kit[bi] && !R.demo; if (!R.demo) { S.kit[bi] = (S.kit[bi] || 0) + 1; }
      if (isNew) { R.newBreeds++; R.coins += 50; toastMsg('New kitty: ' + BREEDS[bi].n + '! +50'); Sound.up(); }
      if (p) { floatTxt(p.x, p.y - 30, 'Rescued! +' + g1, '#ffe0a0', 22); for (let i = 0; i < 8; i++) part(p.x, p.y, { col: '#ff8ab0', sp: 120, up: 140, life: 0.8, size: 5 }); }
    }
    else if (ob.k === 'hydrant') { R.st.hydr++; R.water = R.tank; R.coins += 5; Sound.refill(); if (p) { floatTxt(p.x, p.y - 30, 'Full tank!', '#9ad8ff', 22); for (let i = 0; i < 16; i++) part(p.x, p.y, { col: '#7ac8ff', sp: 200, up: 200, life: 0.7, size: 5 }); } }
    else if (ob.k === 'pow') {
      Sound.power(); R.st.pows++;
      const dur = { magnet: upVal('magnet'), shield: upVal('shield'), x2: upVal('double'), foam: upVal('foam') }[ob.p] + perk(ob.p);
      R[ob.p] = dur; if (ob.p === 'foam') R.water = R.tank;
      if (p) floatTxt(p.x, p.y - 30, { magnet: 'Magnet!', shield: 'Super Helmet!', x2: 'x2 Coins!', foam: 'Foam Blaster!' }[ob.p], '#fff3a0', 24);
    }
  }

  function update(dt) {
    t += dt;
    if (toast) { toast.t -= dt; if (toast.t <= 0) toast = null; }
    for (const p of parts) { p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.life -= dt; p.size += p.grow * dt; }
    parts = parts.filter(p => p.life > 0);
    for (const f of floats) { f.y -= 40 * dt; f.life -= dt; }
    floats = floats.filter(f => f.life > 0);
    if (state !== 'run' || paused || !run || run.over || Ads.busy || window.__freeze) return;
    stepRun(dt);
  }
  function stepRun(dt) {
    const R = run;
    R.time += dt;
    // speed
    let v = 9 + 9 * (1 - Math.exp(-R.dist / 2600));
    if (R.slowT > 0) { R.slowT -= dt; v *= 0.6; }
    if (R.dash > 0) { R.dash -= dt; v = 30; R.inv = Math.max(R.inv, 0.5); if (R.dash <= 0) { R.inv = 1.2; } }
    R.speed += (v - R.speed) * Math.min(1, dt * 3);
    R.dist += R.speed * dt;
    R.phase += dt * R.speed * 1.15;
    // timers
    for (const k of ['inv', 'magnet', 'shield', 'x2', 'foam']) if (R[k] > 0) R[k] = Math.max(0, R[k] - dt);
    if (R.slide > 0) R.slide -= dt;
    // lane + jump physics
    R.x += (R.lane * LW - R.x) * Math.min(1, dt * 14);
    if (R.dash > 0) { R.y += (2.2 - R.y) * Math.min(1, dt * 6); R.vy = 0; }
    else if (R.y > 0 || R.vy > 0) { R.vy -= GRAV * dt; R.y += R.vy * dt; if (R.y <= 0) { R.y = 0; R.vy = 0; } }
    // world generation
    while (R.genZ < R.dist + FAR) { genRow(R.genZ); const df = difficulty(R.genZ); R.genZ += (R.tutStep < 99 && R.genZ < 220) ? 34 : rnd(15, 19) - df * 5; }
    for (let i = 0; i < 2; i++) while (R.bz[i] < R.dist + FAR + 10) addBuilding(i ? 1 : -1);
    R.blds = R.blds.filter(b => b.z1 > R.dist - CD - 2);
    if (!R.demo && !R.boss && R.dist >= R.nextBoss) spawnBoss();
    stepBoss(dt); if (R.over) return;
    if (zoneAt(R.dist).kind === 'trees' && R.foam <= 0) R.water = Math.min(R.tank, R.water + 4 * dt); // rain refills the tank
    // tutorial hints
    if (R.tutQ.length && R.tutQ[0][0] - R.dist < 22) { const q = R.tutQ.shift(); R.tutMsg = q[1]; R.tutT = 3; }
    if (R.tutT > 0) R.tutT -= dt;
    if (R.tutStep < 99 && R.dist > 230) { R.tutStep = 99; S.tut = 1; S.save(); }
    // hose: pick the nearest flame ahead in my lane (or a burning window on my side)
    const range = (upVal('range') + perk('range')) * (R.foam > 0 ? 1.3 : 1), power = upVal('power') * (1 + perk('power')) * (R.foam > 0 ? 2.2 : 1);
    let tg = R.boss ? R.boss.ob : null, best = R.boss ? 0 : 1e9;
    const myLane = Math.round(R.x / LW);
    for (const ob of R.objs) {
      if (ob.gone) continue;
      const dz = ob.z - R.dist;
      if (dz < 0.5 || dz > range) continue;
      if (ob.k === 'fire' && ob.lane === myLane && dz < 7 && (dz < best || (tg && tg.k === 'boss'))) { best = dz; tg = ob; }
      else if (ob.k === 'fire' && ob.lane === myLane && dz < best) { best = dz; tg = ob; }
    }
    if (!tg) for (const ob of R.objs) { if (ob.gone || ob.k !== 'wfire' || ob.side !== myLane) continue; const dz = ob.z - R.dist; if (dz > 0.5 && dz < range * 0.9 && dz < best) { best = dz; tg = ob; } }
    R.target = null;
    if (tg && (R.water > 0 || R.foam > 0)) {
      R.target = tg; tg.wet = 0.25;
      tg.hp -= power * dt; if (R.foam <= 0) R.water = Math.max(0, R.water - (tg.k === 'boss' ? 6 : 11) * dt);
      Sound.spray();
      if (tg.hp <= 0 && tg.k !== 'boss') extinguish(tg);
    }
    for (const ob of R.objs) if (ob.wet > 0) ob.wet -= dt;
    if (R.water <= 0 && tg && !R.dryWarn) { R.dryWarn = true; toastMsg('Tank empty! Find a hydrant'); }
    if (R.water > R.tank * 0.3) R.dryWarn = false;
    // magnet pulls coins
    if (R.magnet > 0 || R.dash > 0) for (const ob of R.objs) { if (ob.k !== 'coin' || ob.gone) continue; const dz = ob.z - R.dist; if (dz < 14 && dz > -1) { ob.mag = true; } }
    // collisions
    for (const ob of R.objs) {
      if (ob.gone) continue;
      if (ob.k === 'cat' && ob.jump > 0) { ob.jump -= dt * 1.5; }
      if (ob.mag) { ob.lx = (ob.lx == null ? ob.lane * LW : ob.lx) + (R.x - (ob.lx == null ? ob.lane * LW : ob.lx)) * Math.min(1, dt * 8); ob.z += (R.dist - ob.z) * Math.min(1, dt * 5); if (Math.abs(ob.z - R.dist) < 0.8) collect(ob); continue; }
      const dz = ob.z - R.dist;
      if (dz > 0.7 || dz < -0.7 || ob.k === 'wfire' || ob.k === 'boss') continue;
      const ox = ob.lane * LW;
      if (Math.abs(R.x - ox) > LW * 0.55) continue;
      switch (ob.k) {
        case 'coin': if (Math.abs(R.y + 0.2 - (ob.y - 0.7)) < 1.0) collect(ob); break;
        case 'cat': case 'hydrant': case 'pow': if (R.y < 2.6) collect(ob); break;
        case 'fire': if (R.y < 1.0) hit(ob); break;
        case 'cone': case 'barrier': if (R.y < 0.85) hit(ob); break;
        case 'pipe': if (R.slide <= 0 && R.dash <= 0) hit(ob); else if (R.dash > 0) {} break;
        case 'car': hit(ob); break;
      }
      if (R.over) return;
    }
    R.objs = R.objs.filter(ob => !ob.gone && ob.z > R.dist - CD);
    if (!R.demo && goalsReady) runGoalCheck(R);
  }

  function endRun() {
    const R = run; R.over = true; Sound.over(); Platform.gameplayStop();
    runGoalCheck(R);
    const bonus = Math.round(R.coins * (perk('coins') + rankBonus()));
    overInfo = { dist: Math.floor(R.dist), coins: R.coins + bonus, coinsRaw: R.coins, st: Object.assign({}, R.st), bosses: R.bosses, bonus, cats: R.cats, fires: R.fires, newBreeds: R.newBreeds, doubled: false, newBest: Math.floor(R.dist) > S.best, banked: false, crew: R.crew, trial: R.trial };
    trial = null; S.save();
    state = 'over';
  }
  function bankRun() {
    if (!overInfo || overInfo.banked) return;
    overInfo.banked = true;
    S.coins += overInfo.coins * (overInfo.doubled ? 2 : 1); S.cats += overInfo.cats; S.best = Math.max(S.best, overInfo.dist);
    S.runs++; S.totalDist += overInfo.dist; S.fires += overInfo.fires; S.bosses += overInfo.bosses || 0; S.save();
    goalsAfterRun(overInfo);
  }
  async function revive() {
    if (!run || run.revived) return;
    const ok = await Ads.rewarded('revive'); if (!ok) return;
    const R = run; R.revived = true; R.over = false; R.hearts = 1; R.inv = 2.5; R.water = R.tank; R.slowT = 0;
    for (const ob of R.objs) if (ob.z - R.dist < 30 && !['coin', 'cat', 'hydrant', 'pow', 'wfire'].includes(ob.k)) ob.gone = true;
    overInfo = null; state = 'run'; Platform.gameplayStart(); toastMsg('Keep going, hero!');
  }

  // ---------- Input ----------
  let ptr = null;
  function press(id) {
    Sound.ensure(); Sound.click();
    if (id === 'play') { newRun(false); }
    else if (id === 'play_head') { Ads.rewarded('headstart').then(ok => { if (ok) newRun(true); }); }
    else if (id === 'shop') { state = 'shop'; scroll = 0; }
    else if (id === 'crew') { state = 'crew'; scroll = 0; }
    else if (id === 'goals') { state = 'goals'; scroll = 0; }
    else if (id.startsWith('gtab_')) { goalTab = +id.slice(5); scroll = 0; }
    else if (id.startsWith('skip_')) { const i = +id.slice(5); Ads.rewarded('skip_mission').then(ok => { if (ok && S.mis[i] && !S.mis[i].done) { S.mis[i].done = true; S.mis[i].p = S.mis[i].n; S.save(); Sound.up(); toastMsg('Mission skipped!'); } }); }
    else if (id === 'rankup') { if (S.mis.every(m => m.done)) { const r = 100 * S.rank; S.coins += r; if (S.rank < RANK_MAX) S.rank++; S.mis = []; for (let i = 0; i < 3; i++) S.mis.push(newMission(S.mis.map(m => m.k))); S.save(); Sound.power(); Platform.happytime(); toastMsg('Rank ' + S.rank + '! +' + r + ' coins'); } }
    else if (id.startsWith('dclaim_')) { const tk = S.dly.tasks[+id.slice(7)]; if (tk && !tk.claimed && tk.p >= DLY[tk.i].n) { tk.claimed = true; S.coins += DLY_R; S.save(); Sound.up(); toastMsg('+' + DLY_R + ' coins!'); } }
    else if (id === 'chest') { if (!S.dly.chest && S.dly.tasks.every(tk => tk.claimed)) { S.dly.chest = true; S.chests++; S.coins += CHEST_R; S.save(); Sound.power(); Platform.happytime(); toastMsg('Chest: +' + CHEST_R + ' coins!'); } }
    else if (id === 'chest_x2') { Ads.rewarded('chest_x2').then(ok => { if (ok && S.dly.chest && !S.dly.chestX2) { S.dly.chestX2 = true; S.coins += CHEST_R; S.save(); Sound.power(); toastMsg('+' + CHEST_R + ' more coins!'); } }); }
    else if (id.startsWith('ach_')) { const i = +id.slice(4), a = AWARDS[i]; if (a && !S.ach[i] && a[2]() >= a[3]) { S.ach[i] = 1; S.coins += a[4]; S.save(); Sound.power(); toastMsg(a[0] + '! +' + a[4]); } }
    else if (id === 'shelter') { state = 'shelter'; scroll = 0; }
    else if (id.startsWith('sel_')) { const c = id.slice(4); if (S.crew[c]) { S.sel = c; S.save(); Sound.up(); toastMsg(crewById(c).name + ' is on duty!'); } }
    else if (id.startsWith('buy_')) {
      const C = crewById(id.slice(4)); if (S.crew[C.id]) return;
      if (C.cats) { if (S.cats < C.cats) return; }
      else { if (S.coins < C.price) { Sound.deny(); toastMsg('Not enough coins — run more!'); return; } S.coins -= C.price; }
      S.crew[C.id] = 1; S.sel = C.id; S.save(); Sound.power(); Platform.happytime(); toastMsg(C.name + ' joined your crew!');
    }
    else if (id.startsWith('clv_')) {
      const C = crewById(id.slice(4)), lv = S.crew[C.id] || 0; if (!lv || lv >= CREW_MAXLV) return;
      const c = crewLvCost(C, lv); if (S.coins < c) { Sound.deny(); toastMsg('Not enough coins — run more!'); return; }
      S.coins -= c; S.crew[C.id] = lv + 1; S.save(); Sound.up(); toastMsg(C.name + ' ★' + (lv + 1));
    }
    else if (id.startsWith('try_')) { const C = crewById(id.slice(4)); Ads.rewarded('try_crew').then(ok => { if (ok) { trial = C.id; newRun(false); toastMsg('Trying ' + C.name + '!'); } }); }
    else if (id.startsWith('goal_')) { const gi = +id.slice(5), q = SHELTER_GOALS[gi]; if (q && !S.goals[gi] && shelterFound() >= q.n) { S.goals[gi] = 1; S.coins += q.r; S.save(); Sound.power(); Platform.happytime(); toastMsg('+' + q.r + ' coins from the shelter!'); } }
    else if (id === 'back') { state = 'menu'; }
    else if (id === 'sound') { Sound.toggle(); }
    else if (id === 'musicbtn') { Sound.toggleMusic(); }
    else if (id === 'gfxbtn') { const o = ['auto', 'low', 'med', 'high']; World3D.setGfx(o[(o.indexOf(World3D.gfx) + 1) % 4]); toastMsg('Graphics: ' + { auto: 'Auto', low: 'Low (fast)', med: 'Medium', high: 'High (pretty)' }[World3D.gfx]); }
    else if (id === 'pause') { paused = true; Platform.gameplayStop(); }
    else if (id === 'resume') { paused = false; Platform.gameplayStart(); }
    else if (id === 'quit') { paused = false; run.revived = true; endRun(); }
    else if (id === 'retry') { bankRun(); Ads.interstitial('between_levels').then(() => newRun(false)); }
    else if (id === 'menu') { bankRun(); state = 'menu'; Ads.interstitial('between_levels'); }
    else if (id === 'over_shop') { bankRun(); state = 'shop'; }
    else if (id === 'revive') { revive(); }
    else if (id === 'run_x2') { Ads.rewarded('run_x2').then(ok => { if (ok && overInfo && !overInfo.banked) { overInfo.doubled = true; Sound.up(); Platform.happytime(); } }); }
    else if (id === 'free_coins') { Ads.rewarded('free_coins').then(ok => { if (ok) { S.coins += 150; S.save(); Sound.up(); toastMsg('+150 coins!'); } }); }
    else if (id === 'daily') { if (!daily.claimed) { daily.claimed = true; S.coins += DAILY_GIFT; S.save(); store.set('daily', daily); Sound.up(); toastMsg('+' + DAILY_GIFT + ' coins! Come back tomorrow'); } }
    else if (id === 'daily_x2') { Ads.rewarded('daily_x2').then(ok => { if (ok && !daily.doubled) { daily.doubled = true; S.coins += DAILY_GIFT; S.save(); store.set('daily', daily); Sound.up(); toastMsg('+' + DAILY_GIFT + ' more coins!'); } }); }
    else if (id.startsWith('up_')) {
      const u = UPS.find(q => q.id === id.slice(3)); if (!u) return;
      if (upLv(u.id) >= u.max) return;
      const c = upCost(u); if (S.coins < c) { Sound.deny(); toastMsg('Not enough coins — run more!'); return; }
      S.coins -= c; S.ups[u.id] = upLv(u.id) + 1; S.save(); Sound.up();
    }
  }
  function hitButton(x, y) { for (let i = buttons.length - 1; i >= 0; i--) { const b = buttons[i]; if (b.clip && (y < b.clip[0] || y > b.clip[1])) continue; if (x > b.x && x < b.x + b.w && y > b.y && y < b.y + b.h) return b; } return null; }
  cv.addEventListener('pointerdown', (e) => {
    Sound.ensure();
    const x = e.clientX, y = e.clientY;
    const b = hitButton(x, y);
    if (b) { ptr = { btn: b.id, x, y, sy: scroll }; return; }
    ptr = { x, y, t: performance.now(), used: false, sy: scroll };
  });
  cv.addEventListener('pointermove', (e) => {
    hover = { x: e.clientX, y: e.clientY };
    if (!ptr) return;
    const dx = e.clientX - ptr.x, dy = e.clientY - ptr.y;
    if (ptr.btn) { if (LISTS.includes(state) && Math.abs(dy) > 10) { ptr.btn = null; ptr.drag = true; } else return; }
    if (LISTS.includes(state)) { if (Math.abs(dy) > 8) ptr.drag = true; scroll = clamp(ptr.sy - dy, 0, maxScroll); return; }
    if (state !== 'run' || ptr.used) return;
    const th = 26;
    if (Math.abs(dx) > th || Math.abs(dy) > th) {
      ptr.used = true;
      if (Math.abs(dx) > Math.abs(dy)) laneTo(dx > 0 ? 1 : -1); else if (dy < 0) jump(); else slide();
    }
  });
  cv.addEventListener('pointerup', (e) => {
    if (!ptr) return;
    const p = ptr; ptr = null;
    if (p.btn) { const b = hitButton(e.clientX, e.clientY); if (b && b.id === p.btn) press(b.id); return; }
    if (state === 'run' && !p.used && !paused && performance.now() - p.t < 400) {
      // simple taps: left / right side = change lane, middle = jump
      const fx = e.clientX / W;
      if (fx < 0.33) laneTo(-1); else if (fx > 0.67) laneTo(1); else jump();
    }
  });
  cv.addEventListener('wheel', (e) => { if (LISTS.includes(state)) scroll = clamp(scroll + e.deltaY, 0, maxScroll); }, { passive: true });
  window.addEventListener('keydown', (e) => {
    Sound.ensure();
    const k = e.key.toLowerCase();
    if (state === 'run' && !paused) {
      if (k === 'arrowleft' || k === 'a') laneTo(-1);
      else if (k === 'arrowright' || k === 'd') laneTo(1);
      else if (k === 'arrowup' || k === 'w' || k === ' ') jump();
      else if (k === 'arrowdown' || k === 's') slide();
      else if (k === 'p' || k === 'escape') press('pause');
      if (k.startsWith('arrow') || k === ' ') e.preventDefault();
    } else if (state === 'run' && paused && (k === 'p' || k === 'escape' || k === ' ')) press('resume');
    else if (state === 'menu' && (k === ' ' || k === 'enter')) press('play');
    if (k === 'm') Sound.toggle();
  });
  window.addEventListener('blur', () => { if (state === 'run' && !paused && run && !run.over) { paused = true; Platform.gameplayStop(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden && state === 'run' && !paused && run && !run.over) { paused = true; Platform.gameplayStop(); } });
  let maxScroll = 0; const LISTS = ['shop', 'crew', 'shelter', 'goals'];

  // ---------- Render: world ----------
  function drawSky(Z, d) {
    const { hY } = lay;
    g.fillStyle = lgV(0, hY + 4, Z.sky); g.fillRect(0, 0, W, hY + 4);
    if (Z.night) { g.fillStyle = '#fff'; for (let i = 0; i < 40; i++) { const sx = (i * 97.3 + 13) % W, sy = (i * 53.7) % Math.max(10, hY * 0.8); g.globalAlpha = 0.4 + 0.4 * Math.sin(t * 2 + i); g.fillRect(sx, sy, 2, 2); } g.globalAlpha = 1; g.fillStyle = '#fff6d0'; g.beginPath(); g.arc(W * 0.8, hY * 0.3, 22, 0, TAU); g.fill(); }
    else { g.fillStyle = 'rgba(255,246,200,0.95)'; g.beginPath(); g.arc(W * 0.82, hY * 0.32, 26, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,246,200,0.25)'; g.beginPath(); g.arc(W * 0.82, hY * 0.32, 44, 0, TAU); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.85)'; for (const [fx, fy, s] of [[0.15, 0.25, 1], [0.5, 0.15, 0.8], [0.7, 0.45, 0.6]]) { const x = ((W * fx - d * 0.3 * s) % (W + 200) + W + 200) % (W + 200) - 100, yy = hY * fy; for (const [ox, r] of [[0, 16], [18, 20], [38, 14]]) { g.beginPath(); g.arc(x + ox * s, yy, r * s, 0, TAU); g.fill(); } } }
    // far skyline / hills
    g.fillStyle = Z.far;
    if (Z.kind === 'trees' || Z.kind === 'rock') { g.beginPath(); g.moveTo(0, hY + 2); for (let x = 0; x <= W + 20; x += 20) g.lineTo(x, hY - 14 - Math.sin(x * 0.013 + 1) * 10 - Math.sin(x * 0.041) * 5); g.lineTo(W, hY + 2); g.closePath(); g.fill();
      if (Z.kind === 'rock') { g.fillStyle = '#7a3a2a'; g.beginPath(); g.moveTo(W * 0.2, hY); g.lineTo(W * 0.3, hY - 60); g.lineTo(W * 0.34, hY - 56); g.lineTo(W * 0.44, hY); g.fill(); g.fillStyle = '#ff8a3a'; g.beginPath(); g.arc(W * 0.32, hY - 60, 6 + Math.sin(t * 3) * 2, 0, TAU); g.fill(); } }
    else { for (let i = 0; i < 26; i++) { const bw = 18 + (i * 37) % 26, bh = 14 + (i * 53) % 40, bx = (i * 41) % (W + 40) - 20; g.fillRect(bx, hY - bh, bw, bh + 2); } if (Z.night) { g.fillStyle = 'rgba(255,230,140,0.7)'; for (let i = 0; i < 60; i++) g.fillRect((i * 29) % W, hY - 6 - (i * 17) % 36, 2, 2); } }
  }
  function drawGround(Z, d) {
    const { hY } = lay;
    g.fillStyle = Z.ground; g.fillRect(0, hY, W, H - hY);
    const near = -CD + 0.4, far = FAR;
    // sidewalks
    for (const sd of [-1, 1]) {
      const a = P(sd * RW, 0, near), b = P(sd * (RW + SW), 0, near), c = P(sd * (RW + SW), 0, far), e = P(sd * RW, 0, far);
      g.fillStyle = Z.walk; quad(a, b, c, e); g.fill();
      // paving lines
      g.strokeStyle = 'rgba(0,0,0,0.08)'; g.lineWidth = 1;
      for (let z = Math.ceil((d + near) / 2.5) * 2.5 - d; z < far; z += 2.5) { const p1 = P(sd * RW, 0, z), p2 = P(sd * (RW + SW), 0, z); g.beginPath(); g.moveTo(p1.x, p1.y); g.lineTo(p2.x, p2.y); g.stroke(); }
      // curb
      const k1 = P(sd * RW, 0, near), k2 = P(sd * (RW + 0.25), 0, near), k3 = P(sd * (RW + 0.25), 0, far), k4 = P(sd * RW, 0, far);
      g.fillStyle = '#e8e4da'; quad(k1, k2, k3, k4); g.fill();
    }
    // road
    const a = P(-RW, 0, near), b = P(RW, 0, near), c = P(RW, 0, far), e = P(-RW, 0, far);
    g.fillStyle = lgV(e.y, a.y, [Z.road[1], Z.road[0]]); quad(a, b, c, e); g.fill();
    // moving stripes
    g.fillStyle = 'rgba(255,255,255,0.75)';
    const per = 6, dash = 2.6;
    for (const lx of [-LW / 2, LW / 2]) {
      for (let z = Math.floor((d + near) / per) * per - d; z < far; z += per) {
        const z0 = Math.max(near, z), z1 = Math.min(far, z + dash); if (z1 <= z0) continue;
        const p1 = P(lx - 0.07, 0, z0), p2 = P(lx + 0.07, 0, z0), p3 = P(lx + 0.07, 0, z1), p4 = P(lx - 0.07, 0, z1);
        quad(p1, p2, p3, p4); g.fill();
      }
    }
    // tank tracks / puddles for texture
    g.fillStyle = 'rgba(255,255,255,0.05)';
    for (let z = Math.floor((d + near) / 9) * 9 - d; z < far; z += 9) { const s = Math.floor((z + d) / 9) * 7.3; const lx = ((s % 3) - 1) * LW + 0.6; const p = P(lx, 0, z + 2); if (p) { g.beginPath(); g.ellipse(p.x, p.y, p.s * 0.6, p.s * 0.14, 0, 0, TAU); g.fill(); } }
  }
  function fogA(z) { return clamp((FAR - z) / 22, 0, 1); }
  function drawBuilding(b, d) {
    const z0 = Math.max(b.z0 - d, -CD + 0.5), z1 = b.z1 - d; if (z1 <= z0 || z0 > FAR) return;
    const sd = b.side, X = sd * FX, Xo = sd * (FX + 7);
    g.globalAlpha = fogA(z0);
    if (b.kind === 'trees') { drawTrees(b, d); g.globalAlpha = 1; return; }
    if (b.kind === 'rock') { drawRock(b, d, z0, z1); g.globalAlpha = 1; return; }
    const p00 = P(X, 0, z0), p01 = P(X, b.h, z0), p11 = P(X, b.h, z1), p10 = P(X, 0, z1);
    const q01 = P(Xo, b.h, z0), q11 = P(Xo, b.h, z1), q00 = P(Xo, 0, z0);
    // roof
    g.fillStyle = b.kind === 'house' ? b.roof : shade(b.col, 0.7); quad(p01, q01, q11, p11); g.fill();
    // front (end) face
    g.fillStyle = shade(b.col, 0.82); quad(p00, p01, q01, q00); g.fill();
    // facade
    g.fillStyle = b.col; quad(p00, p01, p11, p10); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1.5; quad(p00, p01, p11, p10); g.stroke();
    // shade gradient at the bottom
    g.fillStyle = 'rgba(0,0,0,0.12)'; quad(p00, P(X, 0.9, z0), P(X, 0.9, z1), p10); g.fill();
    // windows
    const len = b.z1 - b.z0, cols = Math.max(1, Math.floor(len / 2.2)), cw = len / cols;
    const night = zoneAt(b.z0).night;
    for (const w of b.wins) {
      const wz0 = b.z0 - d + w.c * cw + cw * 0.25, wz1 = wz0 + cw * 0.5;
      if (wz0 < -CD + 0.6) continue;
      const y0 = 1.4 + w.r * 2.6, y1 = y0 + 1.4;
      const a = P(X, y0, wz0), bb = P(X, y1, wz0), c = P(X, y1, wz1), e = P(X, y0, wz1);
      g.fillStyle = night ? (w.lit ? '#ffe08a' : '#2a3050') : (w.lit ? '#bfe6ff' : '#8ab8d8'); quad(a, bb, c, e); g.fill();
      if (a.s > 6) { g.strokeStyle = 'rgba(255,255,255,0.8)'; g.lineWidth = Math.max(1, a.s * 0.06); g.stroke(); }
    }
    // door on houses
    if (b.kind === 'house' || b.kind === 'ware') {
      const dz0 = b.z0 - d + len * 0.45, dz1 = dz0 + (b.kind === 'ware' ? 2.4 : 1.1);
      if (dz0 > -CD + 0.6) { g.fillStyle = b.kind === 'ware' ? '#7a8090' : '#8a5a3a'; quad(P(X, 0, dz0), P(X, b.kind === 'ware' ? 2.6 : 2.1, dz0), P(X, b.kind === 'ware' ? 2.6 : 2.1, dz1), P(X, 0, dz1)); g.fill(); }
    }
    g.globalAlpha = 1;
  }
  function drawTrees(b, d) {
    const n = Math.max(1, Math.round((b.z1 - b.z0) / 2.6));
    for (let i = n - 1; i >= 0; i--) {
      const z = b.z0 - d + (i + 0.5) * (b.z1 - b.z0) / n; if (z < -CD + 0.6) continue;
      const x = b.side * (FX + 0.8 + ((i * 7 + b.seed) % 3) * 0.9);
      const base = P(x, 0, z), top = P(x, b.h, z); if (!base) continue;
      const s = base.s;
      g.fillStyle = '#7a4a2a'; g.fillRect(base.x - s * 0.18, top.y + (base.y - top.y) * 0.5, s * 0.36, (base.y - top.y) * 0.5);
      const cols = [shade(b.col, 0.8), b.col, shade(b.col, 1.2)];
      for (let k = 0; k < 3; k++) { const ty = top.y + (base.y - top.y) * (0.15 + k * 0.17), w = s * (1.1 + k * 0.35); g.fillStyle = cols[2 - k]; g.beginPath(); g.moveTo(base.x, ty - s * 1.2); g.lineTo(base.x + w, ty + s * 0.6); g.lineTo(base.x - w, ty + s * 0.6); g.closePath(); g.fill(); }
    }
  }
  function drawRock(b, d, z0, z1) {
    const sd = b.side, X = sd * FX;
    const zm = (z0 + z1) / 2;
    const pA = P(X, 0, z0), pB = P(X, b.h, zm), pC = P(X, 0, z1), pD = P(sd * (FX + 6), b.h * 0.8, zm);
    g.fillStyle = b.col; g.beginPath(); g.moveTo(pA.x, pA.y); g.lineTo(pB.x, pB.y); g.lineTo(pC.x, pC.y); g.closePath(); g.fill();
    g.fillStyle = shade(b.col, 0.75); g.beginPath(); g.moveTo(pA.x, pA.y); g.lineTo(pB.x, pB.y); g.lineTo(pD.x, pD.y); g.closePath(); g.fill();
  }
  function drawObj(ob, d) {
    const z = ob.z - d; if (z > FAR || z < -CD + 0.4) return;
    g.globalAlpha = fogA(z);
    const x = ob.lx != null ? ob.lx : ob.lane * LW;
    const p = P(x, 0, z); if (!p) { g.globalAlpha = 1; return; }
    const s = p.s;
    // ground shadow
    if (ob.k !== 'wfire' && ob.k !== 'coin') { g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.ellipse(p.x, p.y, s * (ob.k === 'car' ? 1.0 : 0.55), s * 0.16, 0, 0, TAU); g.fill(); }
    switch (ob.k) {
      case 'coin': { const q = P(x, ob.y, z); const w = Math.abs(Math.cos(t * 4 + ob.seed)); const r = s * 0.32;
        g.fillStyle = '#c88a10'; g.beginPath(); g.ellipse(q.x, q.y, r * Math.max(0.15, w), r, 0, 0, TAU); g.fill();
        g.fillStyle = rg(q.x, q.y, r, '#fff6a0', '#f2b01a'); g.beginPath(); g.ellipse(q.x, q.y, r * Math.max(0.1, w) * 0.85, r * 0.85, 0, 0, TAU); g.fill();
        if (s > 12) { g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(q.x - r * 0.2 * w, q.y - r * 0.3, r * 0.15 * w, r * 0.2, 0, 0, TAU); g.fill(); }
        break; }
      case 'boss': { g.fillStyle = 'rgba(255,120,30,0.25)'; g.beginPath(); g.ellipse(p.x, p.y - s * 1.6, s * 3.2, s * 2.2, 0, 0, TAU); g.fill();
        drawFlame(p.x, p.y, s, { size: ob.size * (0.6 + 0.4 * clamp(ob.hp / ob.maxhp, 0, 1)) / (0.45 + 0.55 * clamp(ob.hp / ob.maxhp, 0, 1)), hpk: clamp(ob.hp / ob.maxhp, 0, 1), seed: 3, wet: ob.wet > 0 });
        const k = s * ob.size * (0.6 + 0.4 * clamp(ob.hp / ob.maxhp, 0, 1)), ey = p.y - k * 0.32; g.strokeStyle = '#7a2004'; g.lineWidth = Math.max(2, k * 0.04); g.lineCap = 'round';
        g.beginPath(); g.moveTo(p.x - k * 0.25, ey - k * 0.2); g.lineTo(p.x - k * 0.08, ey - k * 0.14); g.moveTo(p.x + k * 0.25, ey - k * 0.2); g.lineTo(p.x + k * 0.08, ey - k * 0.14); g.stroke(); g.lineCap = 'butt';
        if (Math.random() < 0.4) part(p.x + rnd(-k * 0.4, k * 0.4), p.y - k * rnd(0.3, 1), { col: '#ffcf4a', sp: 30, a: -Math.PI / 2, up: 60, life: 0.7, size: 3, grav: -30 });
        break; }
      case 'fire': drawFlame(p.x, p.y, s, { size: ob.size, hpk: clamp(ob.hp / ob.maxhp, 0, 1), seed: ob.seed, wet: ob.wet > 0 }); break;
      case 'wfire': { const q = P(ob.side * (FX - 0.05), ob.y - 0.3, z); g.fillStyle = 'rgba(255,120,40,0.35)'; g.beginPath(); g.arc(q.x, q.y - q.s * 0.4, q.s * 0.9, 0, TAU); g.fill(); drawFlame(q.x, q.y, q.s, { size: ob.size, hpk: clamp(ob.hp / ob.maxhp, 0, 1), seed: ob.seed, wet: ob.wet > 0 });
        if (!ob.cat) ob.cat = 1 + pickBreed(ob.z); // little kitty peeking next to the flame
        if (q.s > 5) drawCat(q.x + ob.side * -q.s * 0.75, q.y + q.s * 0.1, q.s * 0.7, ob.cat - 1, ob.seed);
        break; }
      case 'cat': { const jy = ob.jump > 0 ? Math.sin(ob.jump * Math.PI) * 2.2 : Math.abs(Math.sin(t * 5 + ob.seed)) * 0.08; const q = P(x, jy, z); drawCat(q.x, q.y, q.s, ob.c, ob.seed);
        if (s > 10) { g.fillStyle = 'rgba(255,255,255,0.9)'; rr(q.x - s * 0.5, q.y - s * 1.35, s, s * 0.32, s * 0.12); g.fill(); g.fillStyle = '#ff5a7a'; heartIcon(q.x, q.y - s * 1.19, s * 0.1); }
        break; }
      case 'cone': { const h = s * 0.85; g.fillStyle = lgV(p.y - h, p.y, ['#ffa04a', '#e8601a']); g.beginPath(); g.moveTo(p.x - s * 0.32, p.y - s * 0.08); g.lineTo(p.x - s * 0.06, p.y - h); g.lineTo(p.x + s * 0.06, p.y - h); g.lineTo(p.x + s * 0.32, p.y - s * 0.08); g.closePath(); g.fill(); g.strokeStyle = '#7a2a06'; g.lineWidth = Math.max(1, s * 0.03); g.stroke();
        g.fillStyle = '#fff'; g.beginPath(); g.moveTo(p.x - s * 0.22, p.y - h * 0.36); g.lineTo(p.x - s * 0.15, p.y - h * 0.58); g.lineTo(p.x + s * 0.15, p.y - h * 0.58); g.lineTo(p.x + s * 0.22, p.y - h * 0.36); g.closePath(); g.fill();
        g.fillStyle = '#e8601a'; rr(p.x - s * 0.42, p.y - s * 0.1, s * 0.84, s * 0.12, s * 0.04); g.fill(); break; }
      case 'barrier': { const w = s * 0.95, h = s * 0.75; g.fillStyle = '#8a8a96'; g.fillRect(p.x - w * 0.8, p.y - h, s * 0.08, h); g.fillRect(p.x + w * 0.8 - s * 0.08, p.y - h, s * 0.08, h);
        g.save(); rr(p.x - w, p.y - h, w * 2, h * 0.42, s * 0.06); g.clip(); g.fillStyle = '#fff'; g.fillRect(p.x - w, p.y - h, w * 2, h * 0.42); g.fillStyle = '#ff3a3a'; for (let i = -6; i < 6; i++) { g.beginPath(); g.moveTo(p.x + i * s * 0.3, p.y - h); g.lineTo(p.x + i * s * 0.3 + s * 0.15, p.y - h); g.lineTo(p.x + i * s * 0.3 + s * 0.15 - h * 0.42, p.y - h * 0.58); g.lineTo(p.x + i * s * 0.3 - h * 0.42, p.y - h * 0.58); g.fill(); } g.restore();
        g.strokeStyle = '#4a0a0a'; g.lineWidth = Math.max(1, s * 0.03); rr(p.x - w, p.y - h, w * 2, h * 0.42, s * 0.06); g.stroke();
        if (s > 10) { g.fillStyle = Math.sin(t * 8) > 0 ? '#ffd23a' : '#a87a10'; g.beginPath(); g.arc(p.x - w * 0.8, p.y - h - s * 0.06, s * 0.07, 0, TAU); g.arc(p.x + w * 0.8, p.y - h - s * 0.06, s * 0.07, 0, TAU); g.fill(); }
        break; }
      case 'pipe': { const top = P(x, 1.75, z), bot = P(x, 1.15, z), w = s * 1.1;
        g.fillStyle = '#6a7a8a'; g.fillRect(p.x - w, top.y, s * 0.1, p.y - top.y); g.fillRect(p.x + w - s * 0.1, top.y, s * 0.1, p.y - top.y);
        g.fillStyle = lgV(top.y, bot.y, ['#9ad0ff', '#3a7ac8']); rr(p.x - w - s * 0.05, top.y, w * 2 + s * 0.1, bot.y - top.y, (bot.y - top.y) * 0.45); g.fill(); g.strokeStyle = '#123a6a'; g.lineWidth = Math.max(1, s * 0.035); g.stroke();
        g.fillStyle = '#ffd23a'; g.fillRect(p.x - s * 0.08, top.y, s * 0.16, bot.y - top.y);
        // dripping water
        if (s > 8) { g.fillStyle = 'rgba(150,210,255,0.85)'; const dy = (t * 2 + ob.seed) % 1; g.beginPath(); g.arc(p.x + s * 0.4, bot.y + (p.y - bot.y) * dy, s * 0.05, 0, TAU); g.fill(); }
        break; }
      case 'car': { if (!ob.col) ob.col = pick(['#4a8aff', '#ff6a8a', '#5ac86a', '#ffb03a', '#b07aff', '#e8e8f0']);
        const w = s * 0.95, h = s * 1.25, by = p.y - s * 0.22;
        g.fillStyle = lgV(by - h, by, [shade(ob.col, 1.15), shade(ob.col, 0.8)]); rr(p.x - w, by - h * 0.62, w * 2, h * 0.62, s * 0.14); g.fill();
        g.strokeStyle = shade(ob.col, 0.45); g.lineWidth = Math.max(1, s * 0.035); g.stroke();
        g.fillStyle = shade(ob.col, 0.95); rr(p.x - w * 0.72, by - h, w * 1.44, h * 0.42, s * 0.18); g.fill(); g.stroke();
        g.fillStyle = '#bfe6ff'; rr(p.x - w * 0.6, by - h * 0.93, w * 1.2, h * 0.3, s * 0.1); g.fill();
        g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.moveTo(p.x - w * 0.5, by - h * 0.66); g.lineTo(p.x - w * 0.25, by - h * 0.92); g.lineTo(p.x - w * 0.1, by - h * 0.92); g.lineTo(p.x - w * 0.35, by - h * 0.66); g.fill();
        g.fillStyle = '#ff3a3a'; rr(p.x - w * 0.9, by - h * 0.5, w * 0.3, h * 0.12, s * 0.04); g.fill(); rr(p.x + w * 0.6, by - h * 0.5, w * 0.3, h * 0.12, s * 0.04); g.fill();
        g.fillStyle = '#f4f4f4'; rr(p.x - w * 0.3, by - h * 0.3, w * 0.6, h * 0.13, s * 0.03); g.fill();
        g.fillStyle = '#222'; rr(p.x - w * 0.95, by - s * 0.08, s * 0.35, s * 0.3, s * 0.08); g.fill(); rr(p.x + w * 0.95 - s * 0.35, by - s * 0.08, s * 0.35, s * 0.3, s * 0.08); g.fill();
        break; }
      case 'hydrant': { const h = s * 0.95; g.fillStyle = lgV(p.y - h, p.y, ['#ff7a6a', '#c8201a']); rr(p.x - s * 0.2, p.y - h * 0.8, s * 0.4, h * 0.8, s * 0.06); g.fill(); g.strokeStyle = '#5a0a06'; g.lineWidth = Math.max(1, s * 0.03); g.stroke();
        g.beginPath(); g.arc(p.x, p.y - h * 0.8, s * 0.2, Math.PI, TAU); g.fill(); g.stroke(); rr(p.x - s * 0.32, p.y - h * 0.62, s * 0.64, s * 0.14, s * 0.05); g.fill(); g.stroke();
        g.fillStyle = '#ffd23a'; g.fillRect(p.x - s * 0.24, p.y - s * 0.12, s * 0.48, s * 0.1);
        if (s > 8) { const q = P(x, 1.7 + Math.sin(t * 4) * 0.1, z); g.fillStyle = 'rgba(255,255,255,0.92)'; g.beginPath(); g.arc(q.x, q.y, s * 0.26, 0, TAU); g.fill(); dropIcon(q.x, q.y + s * 0.02, s * 0.12); }
        break; }
      case 'pow': { const q = P(x, ob.y + Math.sin(t * 3 + ob.seed) * 0.12, z); const r = s * 0.42;
        g.fillStyle = 'rgba(255,255,255,0.3)'; g.beginPath(); g.arc(q.x, q.y, r * 1.3, 0, TAU); g.fill();
        const col = { magnet: ['#ff9ab0', '#e0405a'], shield: ['#bfe8ff', '#3a8ae0'], x2: ['#fff6a0', '#e8a810'], foam: ['#ffffff', '#7ad0ff'] }[ob.p];
        g.fillStyle = rg(q.x, q.y, r, col[0], col[1]); g.beginPath(); g.arc(q.x, q.y, r, 0, TAU); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = Math.max(1.5, s * 0.05); g.stroke();
        powIcon(ob.p, q.x, q.y, r * 0.6);
        break; }
    }
    g.globalAlpha = 1;
  }
  function powIcon(p, x, y, r) {
    g.save(); g.translate(x, y);
    if (p === 'magnet') { g.strokeStyle = '#c0102a'; g.lineWidth = r * 0.45; g.beginPath(); g.arc(0, -r * 0.1, r * 0.6, Math.PI, TAU); g.lineTo(r * 0.6, r * 0.6); g.moveTo(-r * 0.6, -r * 0.1); g.lineTo(-r * 0.6, r * 0.6); g.stroke(); g.strokeStyle = '#fff'; g.lineWidth = r * 0.45; g.beginPath(); g.moveTo(-r * 0.6, r * 0.4); g.lineTo(-r * 0.6, r * 0.7); g.moveTo(r * 0.6, r * 0.4); g.lineTo(r * 0.6, r * 0.7); g.stroke(); }
    else if (p === 'shield') { g.fillStyle = '#ffd23a'; g.strokeStyle = '#6a4406'; g.lineWidth = r * 0.12; g.beginPath(); g.arc(0, r * 0.2, r * 0.75, Math.PI, TAU); g.lineTo(r * 0.95, r * 0.25); g.lineTo(-r * 0.95, r * 0.25); g.closePath(); g.fill(); g.stroke(); }
    else if (p === 'x2') { txt('x2', 0, 0, r * 1.2, '#fff', 'center', '#8a5208'); }
    else { dropIcon(0, r * 0.1, r * 0.6, '#9ae0ff'); g.fillStyle = '#fff'; for (const [a, b] of [[-0.7, -0.6], [0.7, -0.5], [0.5, 0.6]]) { g.beginPath(); g.arc(a * r, b * r, r * 0.22, 0, TAU); g.fill(); } }
    g.restore();
  }
  function drawSpray(R) {
    if (!R.target) return;
    const tg = R.target, d = R.dist;
    const from = P(R.x + 0.45, R.y + 1.45, 0.25);
    const tx = tg.k === 'wfire' ? tg.side * (FX - 0.05) : tg.lane * LW, ty = tg.k === 'wfire' ? tg.y : 0.5;
    const to = P(tx, ty, tg.z - d);
    if (!from || !to) return;
    const mid = P((R.x + tx) / 2, Math.max(R.y + 1.6, ty) + 1.0, (tg.z - d) / 2);
    g.lineCap = 'round';
    if (!USE3D) for (const [w, c] of [[0.34, 'rgba(120,200,255,0.35)'], [0.18, 'rgba(180,230,255,0.85)'], [0.06, 'rgba(255,255,255,0.95)']]) {
      g.strokeStyle = R.foam > 0 ? c.replace('120,200,255', '240,250,255') : c; g.lineWidth = Math.max(1.5, w * mid.s); g.beginPath(); g.moveTo(from.x, from.y); g.quadraticCurveTo(mid.x, mid.y, to.x, to.y); g.stroke();
    }
    g.lineCap = 'butt';
    if (Math.random() < 0.7) part(to.x, to.y - to.s * 0.3, { col: 'rgba(200,235,255,0.9)', sp: 140, up: 60, life: 0.35, size: Math.max(2, to.s * 0.08) });
    if (Math.random() < 0.3) part(to.x, to.y - to.s * 0.5, { col: 'rgba(240,245,255,0.6)', sp: 30, up: 50, life: 0.8, size: Math.max(3, to.s * 0.15), grav: -30, grow: 10 });
  }

  function drawWorld() {
    const R = run, d = R ? R.dist : (t * 6) % 100000;
    const Z = zoneAt(d);
    drawSky(Z, d); drawGround(Z, d);
    const list = [];
    if (R) {
      for (const b of R.blds) list.push({ z: Math.max(b.z0, d - CD + 0.5) - d, b, far: b.z1 - d });
      for (const ob of R.objs) list.push({ z: ob.z - d, ob });
    }
    list.push({ z: 0.001, player: true });
    // buildings: sort by near edge, far first; objects: by z
    list.sort((a, b) => (b.b ? b.far : b.z) - (a.b ? a.far : a.z));
    // draw all buildings first (they never overlap the road), then road objects
    for (const it of list) if (it.b) drawBuilding(it.b, d);
    for (const it of list) {
      if (it.b) continue;
      if (it.player) { if (R) drawPlayer(R); continue; }
      drawObj(it.ob, d);
    }
    if (R) drawSpray(R);
  }
  function drawPlayer(R) {
    const p = P(R.x, 0, 0), q = P(R.x, R.y, 0);
    g.fillStyle = 'rgba(0,0,0,0.22)'; g.beginPath(); g.ellipse(p.x, p.y, p.s * 0.5 / (1 + R.y * 0.3), p.s * 0.14 / (1 + R.y * 0.3), 0, 0, TAU); g.fill();
    if (R.dash > 0) { for (let i = 0; i < 2; i++) part(q.x + rnd(-10, 10), q.y, { col: 'rgba(150,220,255,0.9)', sp: 60, a: Math.PI / 2, up: -200, life: 0.4, size: 6, grav: 0 }); }
    drawRunner(q.x, q.y, p.s * 0.95, R);
  }

  // ---------- Render: HUD & screens ----------
  function drawHUD() {
    const R = run, u = lay.u, pad = 10 * u;
    // top bar
    const bh = 40 * u, sm = W < 520 ? 0.8 : 1;
    g.fillStyle = 'rgba(10,30,60,0.45)'; rr(pad, pad, 130 * u * sm, bh, bh / 2); g.fill();
    txt(Math.floor(R.dist) + ' m', pad + 65 * u * sm, pad + bh / 2, 22 * u * sm, '#fff');
    const cx2 = pad + 138 * u * sm;
    g.fillStyle = 'rgba(10,30,60,0.45)'; rr(cx2, pad, 100 * u * sm, bh, bh / 2); g.fill(); coinIcon(cx2 + 20 * u, pad + bh / 2, 12 * u); txt(String(R.coins), cx2 + 38 * u, pad + bh / 2, 20 * u * sm, '#ffe14a', 'left');
    const cx3 = cx2 + 108 * u * sm;
    if (cx3 + 80 * u * sm < W - 50 * u) { g.fillStyle = 'rgba(10,30,60,0.45)'; rr(cx3, pad, 80 * u * sm, bh, bh / 2); g.fill(); catIcon(cx3 + 20 * u, pad + bh / 2, 12 * u); txt(String(R.cats), cx3 + 38 * u, pad + bh / 2, 20 * u * sm, '#ffd0a0', 'left'); }
    // pause
    button('pause', W - pad - bh, pad, bh, bh, '', { color: ['#e8f4ff', '#9ac0e0'], stroke: '#2a4a6a', draw: (x, y) => { g.fillStyle = '#2a4a6a'; g.fillRect(x - 7 * u, y - 9 * u, 5 * u, 18 * u); g.fillRect(x + 2 * u, y - 9 * u, 5 * u, 18 * u); } });
    // hearts
    for (let i = 0; i < R.maxHearts; i++) heartIcon(pad + 16 * u + i * 30 * u, pad + bh + 22 * u, 11 * u, '#ff4a6a', i >= R.hearts);
    // water tank gauge (left side)
    const gx = pad, gy = pad + bh + 46 * u, gw = 26 * u, gh = Math.min(170 * u, H * 0.3);
    g.fillStyle = 'rgba(10,30,60,0.5)'; rr(gx, gy, gw, gh, gw / 2); g.fill();
    const k = R.foam > 0 ? 1 : R.water / R.tank;
    g.fillStyle = R.foam > 0 ? lgV(gy, gy + gh, ['#ffffff', '#bfe8ff']) : k < 0.25 ? lgV(gy, gy + gh, ['#ffb0a0', '#ff6a5a']) : lgV(gy, gy + gh, ['#9ad8ff', '#2a8ae0']);
    rr(gx + 4 * u, gy + 4 * u + (gh - 8 * u) * (1 - k), gw - 8 * u, (gh - 8 * u) * k, (gw - 8 * u) / 2); g.fill();
    dropIcon(gx + gw / 2, gy + gh + 16 * u, 9 * u, k < 0.25 && R.foam <= 0 && Math.sin(t * 8) > 0 ? '#ff6a5a' : '#4ab0ff');
    // power-up timers
    let py = pad + bh + 46 * u; const px = W - pad - 34 * u;
    for (const [key, max0] of [['magnet', upVal('magnet')], ['shield', upVal('shield')], ['x2', upVal('double')], ['foam', upVal('foam')]]) {
      const max = Math.max(max0 + perk(key), R[key]);
      if (R[key] <= 0) continue;
      g.fillStyle = 'rgba(10,30,60,0.5)'; g.beginPath(); g.arc(px + 17 * u, py + 17 * u, 19 * u, 0, TAU); g.fill();
      g.strokeStyle = '#ffe14a'; g.lineWidth = 4 * u; g.beginPath(); g.arc(px + 17 * u, py + 17 * u, 17 * u, -Math.PI / 2, -Math.PI / 2 + TAU * R[key] / max); g.stroke();
      powIcon(key, px + 17 * u, py + 17 * u, 11 * u); py += 44 * u;
    }
    if (R.dash > 0) txt('JET HOSE!', W / 2, pad + bh + 40 * u, 26 * u, '#bfe8ff');
    // zone banner
    const zi = Math.floor(R.dist / ZLEN), zt = R.dist - zi * ZLEN;
    if (zi > 0 && zt < 60) { g.globalAlpha = clamp(Math.min(zt / 10, (60 - zt) / 15), 0, 1); txt(zoneAt(R.dist).name, W / 2, H * 0.2, 30 * u, '#fff3c0'); if (zoneAt(R.dist).ev) txt(zoneAt(R.dist).ev, W / 2, H * 0.2 + 30 * u, 17 * u, '#bfe8ff'); g.globalAlpha = 1; }
    // Big Blaze boss bar
    if (R.boss) { const bw = Math.min(W - 120 * u, 320 * u), bx = W / 2 - bw / 2, by = pad + bh + 58 * u; txt('BIG BLAZE! Soak it!  ' + Math.ceil(R.boss.t) + 's', W / 2, by - 12 * u, 17 * u, '#ffd04a', 'center', 'rgba(90,20,0,0.9)'); bar(bx, by, bw, 14 * u, R.boss.ob.hp / R.boss.ob.maxhp, '#ffd04a', '#ff5a1a'); }
    // best marker
    if (S.best > 50 && R.dist > S.best && R.dist - S.best < 40) txt('NEW BEST!', W / 2, H * 0.26, 26 * u, '#ffe14a');
    // tutorial
    if (R.tutT > 0) { g.globalAlpha = clamp(R.tutT, 0, 1); const w = Math.min(W - 40, 360 * u); g.fillStyle = 'rgba(255,255,255,0.92)'; rr(W / 2 - w / 2, H * 0.34, w, 48 * u, 16 * u); g.fill(); txt(R.tutMsg, W / 2, H * 0.34 + 24 * u, 19 * u, '#1a4a8a', 'center', null); g.globalAlpha = 1; }
  }
  function panel(x, y, w, h) { g.fillStyle = 'rgba(0,0,0,0.25)'; rr(x, y + 5, w, h, 22); g.fill(); g.fillStyle = lgV(y, y + h, ['#fffaf0', '#ffe8c8']); rr(x, y, w, h, 22); g.fill(); g.strokeStyle = '#8a4a1a'; g.lineWidth = 3; g.stroke(); }
  function drawMenu() {
    const u = lay.u; goalsInit();
    g.fillStyle = 'rgba(10,30,60,0.25)'; g.fillRect(0, 0, W, H);
    const ty = H * 0.17;
    g.save(); g.translate(W / 2, ty); g.rotate(Math.sin(t * 1.5) * 0.02);
    txt('SOAKSTRIDE', 0, 0, Math.min(W * 0.12, 64 * u), '#4ab8ff', 'center', 'rgba(10,40,90,0.95)');
    g.restore();
    txt('Run • Soak flames • Rescue kitties', W / 2, ty + 42 * u, 16 * u, '#fff', 'center', 'rgba(10,30,60,0.8)', 800);
    // stats
    const sy = ty + 74 * u;
    g.fillStyle = 'rgba(10,30,60,0.5)'; rr(W / 2 - 150 * u, sy, 300 * u, 40 * u, 20 * u); g.fill();
    coinIcon(W / 2 - 120 * u, sy + 20 * u, 12 * u); txt(String(S.coins), W / 2 - 102 * u, sy + 20 * u, 19 * u, '#ffe14a', 'left');
    catIcon(W / 2 - 20 * u, sy + 20 * u, 12 * u); txt(String(S.cats), W / 2 - 2 * u, sy + 20 * u, 19 * u, '#ffd0a0', 'left');
    txt('Best ' + S.best + ' m', W / 2 + 140 * u, sy + 20 * u, 16 * u, '#fff', 'right', null, 800);
    // buttons
    const bw = Math.min(W - 60, 260 * u), bx = W / 2 - bw / 2; let by = H * 0.56;
    button('play', bx, by, bw, 64 * u, 'RUN!', { color: ['#7ae07a', '#2aa84a'], stroke: '#0e5a1e', ts: 'rgba(10,70,20,0.9)', fs: 30 * u });
    by += 76 * u;
    adButton('play_head', 'headstart', bx, by, bw, 44 * u, '▶ Run with Jet Hose', 17 * u);
    by += 56 * u;
    const hw = (bw - 12) / 2;
    button('shop', bx, by, hw, 48 * u, 'UPGRADES', { fs: 17 * u });
    if (!daily.claimed) button('daily', bx + hw + 12, by, hw, 48 * u, 'Daily gift', { color: ['#ffb0d0', '#e0508a'], stroke: '#6a1040', ts: 'rgba(90,10,50,0.9)', fs: 17 * u });
    else if (!daily.doubled) adButton('daily_x2', 'daily_x2', bx + hw + 12, by, hw, 48 * u, '▶ Gift +' + DAILY_GIFT, 16 * u);
    else { g.fillStyle = 'rgba(10,30,60,0.4)'; rr(bx + hw + 12, by, hw, 48 * u, 14 * u); g.fill(); txt('Gift tomorrow!', bx + hw + 12 + hw / 2, by + 24 * u, 14 * u, '#fff', 'center', null, 800); }
    by += 58 * u;
    button('crew', bx, by, hw, 48 * u, 'CREW', { color: ['#ff9a7a', '#e0502a'], stroke: '#6a1a06', ts: 'rgba(90,20,0,0.9)', fs: 17 * u });
    button('shelter', bx + hw + 12, by, hw, 48 * u, 'KITTIES', { color: ['#ffd0a0', '#e89a4a'], stroke: '#6a3a06', ts: 'rgba(90,40,0,0.9)', fs: 17 * u });
    const cf = CREW.filter(c => !S.crew[c.id] && (c.cats ? S.cats >= c.cats : S.coins >= c.price)).length, sf = SHELTER_GOALS.some((q, i) => !S.goals[i] && shelterFound() >= q.n);
    if (cf) { g.fillStyle = '#ff3a4a'; g.beginPath(); g.arc(bx + hw - 6 * u, by + 4 * u, 9 * u, 0, TAU); g.fill(); txt('!', bx + hw - 6 * u, by + 4 * u, 12 * u, '#fff', 'center', null); }
    { const s2 = 46 * u, gx = 10 * u, gy2 = 10 * u; button('goals', gx, gy2, s2 * 2.3, s2, '', { color: ['#9ad8ff', '#2a8ae0'], stroke: '#0e3a7a', draw: (x, y) => { g.save(); g.translate(x - s2 * 0.62, y); starPath(0, 0, 13 * u, 0); g.fillStyle = '#ffe14a'; g.fill(); g.strokeStyle = '#8a5a06'; g.lineWidth = 2; g.stroke(); g.restore(); txt('GOALS', x + s2 * 0.22, y, 15 * u, '#fff', 'center', 'rgba(10,30,90,0.9)'); } });
      if (goalsBadge()) { g.fillStyle = '#ff3a4a'; g.beginPath(); g.arc(gx + s2 * 2.3 - 2 * u, gy2 + 4 * u, 9 * u, 0, TAU); g.fill(); txt('!', gx + s2 * 2.3 - 2 * u, gy2 + 4 * u, 12 * u, '#fff', 'center', null); } }
    if (sf) { g.fillStyle = '#ff3a4a'; g.beginPath(); g.arc(bx + 2 * hw + 6 * u, by + 4 * u, 9 * u, 0, TAU); g.fill(); txt('!', bx + 2 * hw + 6 * u, by + 4 * u, 12 * u, '#fff', 'center', null); }
    soundBtn();
  }
  function soundBtn() {
    const u = lay.u, s = 40 * u;
    if (USE3D) button('gfxbtn', W - 3 * s - 30 * u - s * 0.6, H - s - 10 * u, s * 1.6, s, { auto: 'AUTO', low: 'LOW', med: 'MID', high: 'HIGH' }[World3D.gfx] || 'AUTO', { color: ['#e8f4ff', '#9ac0e0'], stroke: '#2a4a6a', fs: s * 0.32, tc: '#2a4a6a', ts: null });
    button('musicbtn', W - 2 * s - 20 * u, H - s - 10 * u, s, s, '', { color: ['#e8f4ff', '#9ac0e0'], stroke: '#2a4a6a', draw: (x, y) => {
      g.fillStyle = '#2a4a6a'; g.beginPath(); g.ellipse(x - 5 * u, y + 7 * u, 5 * u, 4 * u, -0.3, 0, TAU); g.fill(); g.fillRect(x - 1 * u, y - 10 * u, 2.5 * u, 17 * u); g.beginPath(); g.moveTo(x + 1.5 * u, y - 10 * u); g.quadraticCurveTo(x + 10 * u, y - 6 * u, x + 8 * u, y); g.lineWidth = 2.5 * u; g.strokeStyle = '#2a4a6a'; g.stroke();
      if (!Sound.musicOn) { g.strokeStyle = '#e0303a'; g.lineWidth = 3 * u; g.beginPath(); g.moveTo(x - 11 * u, y - 11 * u); g.lineTo(x + 11 * u, y + 11 * u); g.stroke(); } } });
    button('sound', W - s - 10 * u, H - s - 10 * u, s, s, '', { color: ['#e8f4ff', '#9ac0e0'], stroke: '#2a4a6a', draw: (x, y) => {
      g.fillStyle = '#2a4a6a'; g.beginPath(); g.moveTo(x - 10 * u, y - 4 * u); g.lineTo(x - 5 * u, y - 4 * u); g.lineTo(x + 2 * u, y - 10 * u); g.lineTo(x + 2 * u, y + 10 * u); g.lineTo(x - 5 * u, y + 4 * u); g.lineTo(x - 10 * u, y + 4 * u); g.closePath(); g.fill();
      g.strokeStyle = Sound.muted ? '#e0303a' : '#2a4a6a'; g.lineWidth = 2.5 * u; g.beginPath(); if (Sound.muted) { g.moveTo(x + 5 * u, y - 6 * u); g.lineTo(x + 12 * u, y + 6 * u); g.moveTo(x + 12 * u, y - 6 * u); g.lineTo(x + 5 * u, y + 6 * u); } else { g.arc(x + 4 * u, y, 7 * u, -0.9, 0.9); } g.stroke(); } });
  }
  function drawShop() {
    const u = lay.u;
    g.fillStyle = 'rgba(10,30,60,0.55)'; g.fillRect(0, 0, W, H);
    const pw = Math.min(W - 20, 560 * u), px = W / 2 - pw / 2, py = 12 * u, ph = H - 24 * u;
    panel(px, py, pw, ph);
    txt('UPGRADES', W / 2, py + 30 * u, 28 * u, '#ff7a2a', 'center', 'rgba(90,30,0,0.9)');
    coinIcon(px + 26 * u, py + 30 * u, 12 * u); txt(String(S.coins), px + 44 * u, py + 30 * u, 19 * u, '#ffc81a', 'left', 'rgba(90,50,0,0.8)');
    button('back', px + pw - 92 * u, py + 12 * u, 80 * u, 38 * u, 'BACK', { fs: 16 * u });
    const top = py + 64 * u, bottom = py + ph - 70 * u, rh = 64 * u;
    maxScroll = Math.max(0, UPS.length * rh - (bottom - top));
    g.save(); g.beginPath(); g.rect(px, top, pw, bottom - top); g.clip(); listClip = [top, bottom];
    UPS.forEach((up, i) => {
      const y = top + i * rh - scroll; if (y + rh < top || y > bottom) return;
      g.fillStyle = i % 2 ? 'rgba(255,200,150,0.25)' : 'rgba(255,255,255,0.5)'; rr(px + 10 * u, y + 3, pw - 20 * u, rh - 6, 12 * u); g.fill();
      const lv = upLv(up.id);
      txt(up.name, px + 22 * u, y + 20 * u, 18 * u, '#5a2a0a', 'left', null);
      const valS = up.unit(up.val(lv)) + (lv < up.max ? ' → ' + up.unit(up.val(lv + 1)) : '');
      const narrow = pw < 480;
      txt(narrow ? valS : up.desc + ' — ' + valS, px + 22 * u, y + 40 * u, 12.5 * u, '#8a5a3a', 'left', null, 700);
      // level pips
      const pipW = Math.min(9 * u, (pw - 170 * u) / up.max - 2);
      for (let k = 0; k < up.max; k++) { g.fillStyle = k < lv ? '#ff9a2a' : 'rgba(0,0,0,0.15)'; rr(px + 22 * u + k * (pipW + 2), y + 52 * u, pipW, 5 * u, 2.5); g.fill(); }
      if (lv >= up.max) txt('MAX', px + pw - 70 * u, y + rh / 2, 18 * u, '#2aa84a', 'center', null);
      else { const c = upCost(up); button('up_' + up.id, px + pw - 128 * u, y + 10 * u, 112 * u, rh - 20 * u, '', { color: S.coins >= c ? ['#ffe36a', '#ffb020'] : ['#e0e0e0', '#a8a8a8'], stroke: S.coins >= c ? '#8a5208' : '#6a6a6a', draw: (x, yy) => { coinIcon(x - 30 * u, yy, 10 * u); txt(String(c), x + 8 * u, yy, 17 * u, '#fff', 'center', 'rgba(80,40,0,0.85)'); } }); }
    });
    listClip = null; g.restore();
    // free coins (ad)
    const fy = py + ph - 60 * u, fw = Math.min(pw - 40 * u, 300 * u);
    if (!adButton('free_coins', 'free_coins', W / 2 - fw / 2, fy, fw, 46 * u, '▶ Free +150 coins', 17 * u)) { if (!(Ads.cooldownLeft('free_coins') > 0)) txt('Come back later for free coins', W / 2, fy + 23 * u, 14 * u, '#8a5a3a', 'center', null, 700); }
  }
  // ---------- Crew & shelter screens ----------
  let listClip = null, crewTab = 0;
  function drawCrew() {
    const u = lay.u;
    g.fillStyle = 'rgba(10,30,60,0.55)'; g.fillRect(0, 0, W, H);
    const pw = Math.min(W - 20, 600 * u), px = W / 2 - pw / 2, py = 12 * u, ph = H - 24 * u;
    panel(px, py, pw, ph);
    txt('FIRE CREW', W / 2, py + 30 * u, 26 * u, '#ff7a2a', 'center', 'rgba(90,30,0,0.9)');
    coinIcon(px + 26 * u, py + 30 * u, 12 * u); txt(String(S.coins), px + 44 * u, py + 30 * u, 18 * u, '#ffc81a', 'left', 'rgba(90,50,0,0.8)');
    button('back', px + pw - 92 * u, py + 12 * u, 80 * u, 38 * u, 'BACK', { fs: 16 * u });
    const owned = CREW.filter(c => S.crew[c.id]).length;
    txt(owned + ' / ' + CREW.length + ' firefighters', W / 2, py + 58 * u, 13 * u, '#8a5a3a', 'center', null, 800);
    const top = py + 72 * u, bottom = py + ph - 12 * u, rh = 86 * u;
    maxScroll = Math.max(0, CREW.length * rh - (bottom - top));
    g.save(); g.beginPath(); g.rect(px, top, pw, bottom - top); g.clip(); listClip = [top, bottom];
    const narrow = pw < 470 * u;
    CREW.forEach((C, i) => {
      const y = top + i * rh - scroll; if (y + rh < top || y > bottom) return;
      const lv = S.crew[C.id] || 0, sel = S.sel === C.id;
      g.fillStyle = sel ? 'rgba(120,220,120,0.35)' : i % 2 ? 'rgba(255,200,150,0.25)' : 'rgba(255,255,255,0.5)'; rr(px + 8 * u, y + 3, pw - 16 * u, rh - 6, 12 * u); g.fill();
      if (sel) { g.strokeStyle = '#2aa84a'; g.lineWidth = 3; g.stroke(); }
      const locked = !lv && C.cats && S.cats < C.cats;
      crewPortrait(C, px + 46 * u, y + rh * 0.46, 26 * u, locked);
      const tx = px + 82 * u, bw = narrow ? 96 * u : 118 * u;
      txt(C.name, tx, y + 18 * u, (narrow ? 15 : 17) * u, '#5a2a0a', 'left', null);
      txt(RAR[C.rar].n, tx, y + 36 * u, 11.5 * u, RAR[C.rar].c, 'left', null, 900);
      const curLv = Math.max(1, lv), pv = perkAt(C, curLv);
      let ps = PERK_TXT[C.perk](pv); if (lv && lv < CREW_MAXLV && C.perk !== 'heart') { const m = PERK_TXT[C.perk](perkAt(C, lv + 1)).match(/[0-9.]+/); if (m) ps += ' → ' + m[0]; }
      g.save(); g.beginPath(); g.rect(tx, y, px + pw - bw - 16 * u - tx, rh); g.clip();
      txt(ps, tx, y + 53 * u, 11.5 * u, '#8a5a3a', 'left', null, 700);
      g.restore();
      if (lv) for (let k = 0; k < CREW_MAXLV; k++) { starPath(tx + 7 * u + k * 15 * u, y + 71 * u, 6 * u, 3); g.fillStyle = k < lv ? '#ffc81a' : 'rgba(0,0,0,0.15)'; g.fill(); }
      const bx = px + pw - bw - 14 * u;
      if (lv) {
        if (sel) { g.fillStyle = 'rgba(42,168,74,0.9)'; rr(bx, y + 8 * u, bw, 32 * u, 10 * u); g.fill(); txt('ON DUTY', bx + bw / 2, y + 24 * u, 13 * u, '#fff', 'center', null); }
        else button('sel_' + C.id, bx, y + 8 * u, bw, 32 * u, 'CHOOSE', { color: ['#7ae07a', '#2aa84a'], stroke: '#0e5a1e', ts: 'rgba(10,70,20,0.9)', fs: 14 * u });
        if (lv < CREW_MAXLV) { const c = crewLvCost(C, lv); button('clv_' + C.id, bx, y + 46 * u, bw, 32 * u, '', { color: S.coins >= c ? ['#ffe36a', '#ffb020'] : ['#e0e0e0', '#a8a8a8'], stroke: S.coins >= c ? '#8a5208' : '#6a6a6a', draw: (x, yy) => { txt('▲', x - bw * 0.36, yy, 12 * u, '#fff', 'center', 'rgba(80,40,0,0.85)'); coinIcon(x - bw * 0.18, yy, 8 * u); txt(String(c), x + bw * 0.14, yy, 13 * u, '#fff', 'center', 'rgba(80,40,0,0.85)'); } }); }
        else txt('MAX ★', bx + bw / 2, y + 62 * u, 14 * u, '#2aa84a', 'center', null);
      } else if (C.cats) {
        const ok = S.cats >= C.cats;
        if (ok) button('buy_' + C.id, bx, y + 8 * u, bw, 32 * u, 'JOIN!', { color: ['#ffb0d0', '#e0508a'], stroke: '#6a1040', ts: 'rgba(90,10,50,0.9)', fs: 15 * u });
        else { g.fillStyle = 'rgba(0,0,0,0.12)'; rr(bx, y + 8 * u, bw, 32 * u, 10 * u); g.fill(); catIcon(bx + 16 * u, y + 24 * u, 9 * u); txt(Math.min(S.cats, C.cats) + '/' + C.cats, bx + bw / 2 + 8 * u, y + 24 * u, 13 * u, '#8a5a3a', 'center', null); }
        if (!ok) adButton('try_' + C.id, 'try_crew', bx, y + 46 * u, bw, 32 * u, '▶ Try 1 run', 12.5 * u);
      } else {
        const c = C.price;
        button('buy_' + C.id, bx, y + 8 * u, bw, 32 * u, '', { color: S.coins >= c ? ['#ffe36a', '#ffb020'] : ['#e0e0e0', '#a8a8a8'], stroke: S.coins >= c ? '#8a5208' : '#6a6a6a', draw: (x, yy) => { coinIcon(x - bw * 0.26, yy, 9 * u); txt(String(c), x + bw * 0.1, yy, 14 * u, '#fff', 'center', 'rgba(80,40,0,0.85)'); } });
        adButton('try_' + C.id, 'try_crew', bx, y + 46 * u, bw, 32 * u, '▶ Try 1 run', 12.5 * u);
      }
    });
    listClip = null; g.restore();
  }
  function shelterFound() { return BREEDS.filter((b, i) => S.kit[i]).length; }
  function drawShelter() {
    const u = lay.u;
    g.fillStyle = 'rgba(10,30,60,0.55)'; g.fillRect(0, 0, W, H);
    const pw = Math.min(W - 20, 620 * u), px = W / 2 - pw / 2, py = 12 * u, ph = H - 24 * u;
    panel(px, py, pw, ph);
    txt('KITTY SHELTER', W / 2, py + 30 * u, 24 * u, '#ff7a9a', 'center', 'rgba(90,10,40,0.9)');
    catIcon(px + 26 * u, py + 30 * u, 12 * u); txt(String(S.cats), px + 44 * u, py + 30 * u, 18 * u, '#c86a1a', 'left', null);
    button('back', px + pw - 92 * u, py + 12 * u, 80 * u, 38 * u, 'BACK', { fs: 16 * u });
    const found = shelterFound();
    // goal bar
    const gy = py + 56 * u, gw = pw - 40 * u, gx = px + 20 * u;
    g.fillStyle = 'rgba(0,0,0,0.12)'; rr(gx, gy, gw, 14 * u, 7 * u); g.fill();
    g.fillStyle = lgV(gy, gy + 14 * u, ['#ffb0d0', '#e0508a']); rr(gx, gy, Math.max(14 * u, gw * found / BREEDS.length), 14 * u, 7 * u); g.fill();
    txt(found + ' / ' + BREEDS.length + ' breeds', gx + gw / 2, gy + 7 * u, 11 * u, '#fff', 'center', 'rgba(90,10,40,0.8)', 900);
    let goalY = gy + 22 * u;
    const goal = SHELTER_GOALS.find((q, i) => !S.goals[i]);
    if (goal) { const gi = SHELTER_GOALS.indexOf(goal), ok = found >= goal.n, bw2 = Math.min(gw, 300 * u);
      if (ok) button('goal_' + gi, W / 2 - bw2 / 2, goalY, bw2, 34 * u, 'Claim +' + goal.r + ' coins!', { color: ['#7ae07a', '#2aa84a'], stroke: '#0e5a1e', ts: 'rgba(10,70,20,0.9)', fs: 15 * u });
      else txt('Find ' + goal.n + ' breeds → +' + goal.r + ' coins', W / 2, goalY + 17 * u, 13 * u, '#8a5a3a', 'center', null, 800);
    } else txt('All breeds found — you are a Kitty Hero!', W / 2, goalY + 17 * u, 13 * u, '#2aa84a', 'center', null, 900);
    const top = goalY + 42 * u, bottom = py + ph - 12 * u;
    const cols = Math.max(3, Math.floor((pw - 20 * u) / (112 * u))), cw = (pw - 20 * u) / cols, chh = 124 * u;
    const rows = Math.ceil(BREEDS.length / cols);
    maxScroll = Math.max(0, rows * chh - (bottom - top));
    g.save(); g.beginPath(); g.rect(px, top, pw, bottom - top); g.clip();
    BREEDS.forEach((B, i) => {
      const cx = px + 10 * u + (i % cols) * cw, cy = top + Math.floor(i / cols) * chh - scroll;
      if (cy + chh < top || cy > bottom) return;
      const n = S.kit[i] || 0;
      g.fillStyle = n ? 'rgba(255,255,255,0.7)' : 'rgba(0,0,0,0.08)'; rr(cx + 4 * u, cy + 4 * u, cw - 8 * u, chh - 8 * u, 14 * u); g.fill();
      g.strokeStyle = RAR[B.rar].c; g.lineWidth = n ? 3 : 1.5; g.stroke();
      if (n) {
        drawCat(cx + cw / 2, cy + 74 * u, 86 * u, i, i * 1.7);
        txt(B.n, cx + cw / 2, cy + 90 * u, Math.min(12 * u, cw / 10), '#5a2a0a', 'center', null, 900);
        txt('x' + n, cx + cw - 16 * u, cy + 18 * u, 12 * u, '#c86a1a', 'right', null, 900);
        txt(RAR[B.rar].n, cx + cw / 2, cy + 106 * u, 10.5 * u, RAR[B.rar].c, 'center', null, 800);
      } else {
        g.globalAlpha = 0.55; catSil = true; drawCat(cx + cw / 2, cy + 74 * u, 86 * u, i, i * 1.7); catSil = false; g.globalAlpha = 1;
        txt('?', cx + cw / 2, cy + 50 * u, 22 * u, '#fff', 'center', 'rgba(20,30,50,0.6)');
        txt(B.zone >= 0 ? ZONES[B.zone].name : 'Anywhere', cx + cw / 2, cy + 90 * u, Math.min(11 * u, cw / 10.5), '#8a5a3a', 'center', null, 800);
        txt(RAR[B.rar].n, cx + cw / 2, cy + 106 * u, 10.5 * u, RAR[B.rar].c, 'center', null, 800);
      }
    });
    g.restore();
  }
  // ---------- Goals: missions with ranks, daily tasks, awards ----------
  const MIS = {
    dist1:  { t: 'Run {n} m in one run',            run: 'dist',   n: (r) => Math.min(6000, 300 + 150 * r) },
    fires1: { t: 'Soak {n} flames in one run',      run: 'fires',  n: (r) => 8 + 4 * r },
    cats1:  { t: 'Rescue {n} kitties in one run',   run: 'cats',   n: (r) => 2 + r },
    coins1: { t: 'Collect {n} coins in one run',    run: 'coins',  n: (r) => 80 + 60 * r },
    hydr1:  { t: 'Refill at {n} hydrants in one run', run: 'hydr', n: (r) => 1 + Math.ceil(r / 3) },
    clean1: { t: 'Run {n} m without a bump',        run: 'clean',  n: (r) => 200 + 80 * r },
    pows:   { t: 'Pick up {n} power-ups',           tot: 'pows',   n: (r) => 2 + r },
    jumps:  { t: 'Jump {n} times',                  tot: 'jumps',  n: (r) => 15 + 8 * r },
    slides: { t: 'Slide {n} times',                 tot: 'slides', n: (r) => 10 + 6 * r },
    runs:   { t: 'Do {n} runs',                     tot: 'runs',   n: (r) => 3 + Math.floor(r / 3) },
    catsT:  { t: 'Rescue {n} kitties in total',     tot: 'cats',   n: (r) => 10 + 5 * r },
    firesT: { t: 'Soak {n} flames in total',        tot: 'fires',  n: (r) => 40 + 20 * r }
  };
  const RANK_MAX = 30, rankBonus = () => (S.rank - 1) * 0.03; // +3% coins per rank
  const DLY = [
    { k: 'runs', n: 3, t: 'Do 3 runs' }, { k: 'fires', n: 30, t: 'Soak 30 flames' }, { k: 'cats', n: 8, t: 'Rescue 8 kitties' },
    { k: 'dist', n: 2000, t: 'Run 2000 m in total' }, { k: 'coins', n: 300, t: 'Collect 300 coins' }, { k: 'jumps', n: 25, t: 'Jump 25 times' },
    { k: 'pows', n: 3, t: 'Pick up 3 power-ups' }, { k: 'slides', n: 20, t: 'Slide 20 times' }, { k: 'hydr', n: 4, t: 'Refill at 4 hydrants' }
  ];
  const DLY_R = 150, CHEST_R = 400;
  const upTotal = () => UPS.reduce((a, u) => a + upLv(u.id), 0);
  const AWARDS = [
    ['First steps', 'Best run 500 m', () => S.best, 500, 100], ['Road runner', 'Best run 1000 m', () => S.best, 1000, 200], ['Marathon hero', 'Best run 2000 m', () => S.best, 2000, 400],
    ['Unstoppable', 'Best run 3500 m', () => S.best, 3500, 800], ['Legend of the street', 'Best run 5000 m', () => S.best, 5000, 1500],
    ['City tour', 'Run 10 km in total', () => S.totalDist, 10000, 200], ['Globetrotter', 'Run 50 km in total', () => S.totalDist, 50000, 600], ['Around the world', 'Run 200 km in total', () => S.totalDist, 200000, 2000],
    ['Little splash', 'Soak 100 flames', () => S.fires, 100, 150], ['Big splash', 'Soak 500 flames', () => S.fires, 500, 400], ['Fire chief', 'Soak 2000 flames', () => S.fires, 2000, 1000], ['Flood master', 'Soak 10000 flames', () => S.fires, 10000, 3000],
    ['Kitty friend', 'Rescue 25 kitties', () => S.cats, 25, 150], ['Kitty hero', 'Rescue 100 kitties', () => S.cats, 100, 400], ['Kitty champion', 'Rescue 300 kitties', () => S.cats, 300, 1000], ['Cat whisperer', 'Rescue 1000 kitties', () => S.cats, 1000, 3000],
    ['Warming up', 'Do 10 runs', () => S.runs, 10, 100], ['Regular', 'Do 50 runs', () => S.runs, 50, 400], ['Never tired', 'Do 200 runs', () => S.runs, 200, 1200],
    ['New friend', 'Have 5 firefighters', () => CREW.filter(c => S.crew[c.id]).length, 5, 300], ['Full station', 'Have 12 firefighters', () => CREW.filter(c => S.crew[c.id]).length, 12, 1000], ['Whole crew', 'Have all 24 firefighters', () => CREW.filter(c => S.crew[c.id]).length, 24, 5000],
    ['Star student', 'Level a firefighter to ★5', () => Math.max(...CREW.map(c => S.crew[c.id] || 0)), 5, 500],
    ['Breed spotter', 'Find 8 kitty breeds', () => BREEDS.filter((b, i) => S.kit[i]).length, 8, 200], ['Breed expert', 'Find 16 kitty breeds', () => BREEDS.filter((b, i) => S.kit[i]).length, 16, 600],
    ['Handy', 'Buy 20 upgrade levels', upTotal, 20, 300], ['Gearhead', 'Buy 50 upgrade levels', upTotal, 50, 1000], ['Maxed out', 'Buy every upgrade', upTotal, 72, 3000],
    ['Rising star', 'Reach mission rank 10', () => S.rank, 10, 800], ['Top rank', 'Reach mission rank 30', () => S.rank, 30, 4000],
    ['Busy day', 'Finish all daily tasks 7 times', () => S.chests, 7, 1000],
    ['Blaze buster', 'Soak a Big Blaze', () => S.bosses, 1, 300], ['Blaze tamer', 'Soak 10 Big Blazes', () => S.bosses, 10, 1500], ['Blaze legend', 'Soak 50 Big Blazes', () => S.bosses, 50, 5000]
  ];
  function seedRnd(seed) { let x = seed % 2147483647; if (x <= 0) x += 2147483646; return () => (x = x * 16807 % 2147483647) / 2147483647; }
  function newMission(exclude) {
    const keys = Object.keys(MIS).filter(k => !exclude.includes(k)); const k = keys[Math.floor(Math.random() * keys.length)];
    return { k, n: MIS[k].n(S.rank), p: 0, done: false };
  }
  function ensureGoals() {
    if (!S.mis || S.mis.length !== 3) { S.mis = []; for (let i = 0; i < 3; i++) S.mis.push(newMission(S.mis.map(m => m.k))); }
    if (!S.dly || S.dly.day !== todayStr()) {
      const r = seedRnd(parseInt(todayStr().replace(/-/g, ''), 10)), pool = DLY.map((d, i) => i), pickd = [];
      while (pickd.length < 3) { const i = pool.splice(Math.floor(r() * pool.length), 1)[0]; pickd.push(i); }
      S.dly = { day: todayStr(), tasks: pickd.map(i => ({ i, p: 0, claimed: false })), chest: false, chestX2: false };
    }
  }
  // live check of one-run missions (called from the run loop)
  function runGoalCheck(R) {
    if (R.demo || !S.mis) return;
    const v = { dist: Math.floor(R.dist), fires: R.fires, cats: R.cats, coins: R.coins, hydr: R.st.hydr, clean: Math.floor(R.dist - R.st.cleanFrom) };
    for (const m of S.mis) { const d = MIS[m.k]; if (m.done || !d.run) continue; if (d.run === 'clean') m.p = Math.max(m.p, v.clean); else m.p = Math.max(m.p, v[d.run]); if (m.p >= m.n) { m.done = true; Sound.power(); toastMsg('Mission done: ' + d.t.replace('{n}', m.n)); } }
  }
  // totals after a run is banked
  function goalsAfterRun(o) {
    ensureGoals();
    const st = o.st, add = { pows: st.pows, jumps: st.jumps, slides: st.slides, runs: 1, cats: o.cats, fires: o.fires, dist: o.dist, coins: o.coinsRaw, hydr: st.hydr };
    for (const m of S.mis) { const d = MIS[m.k]; if (m.done || !d.tot) continue; m.p += add[d.tot] || 0; if (m.p >= m.n) m.done = true; }
    for (const tk of S.dly.tasks) { const d = DLY[tk.i]; tk.p = Math.min(d.n, tk.p + (add[d.k] || 0)); }
    S.save();
  }
  function goalsBadge() { return S.mis.every(m => m.done) || S.dly.tasks.some(tk => !tk.claimed && tk.p >= DLY[tk.i].n) || (!S.dly.chest && S.dly.tasks.every(tk => tk.claimed)) || AWARDS.some((a, i) => !S.ach[i] && a[2]() >= a[3]); }
  let goalTab = 0;
  function bar(x, y, w, h, k, c1, c2) { g.fillStyle = 'rgba(0,0,0,0.14)'; rr(x, y, w, h, h / 2); g.fill(); if (k > 0) { g.fillStyle = lgV(y, y + h, [c1, c2]); rr(x, y, Math.max(h, w * clamp(k, 0, 1)), h, h / 2); g.fill(); } }
  function drawGoals() {
    const u = lay.u; ensureGoals();
    g.fillStyle = 'rgba(10,30,60,0.55)'; g.fillRect(0, 0, W, H);
    const pw = Math.min(W - 20, 580 * u), px = W / 2 - pw / 2, py = 12 * u, ph = H - 24 * u;
    panel(px, py, pw, ph);
    txt('GOALS', W / 2, py + 30 * u, 26 * u, '#2a8ae0', 'center', 'rgba(10,30,90,0.9)');
    coinIcon(px + 26 * u, py + 30 * u, 12 * u); txt(String(S.coins), px + 44 * u, py + 30 * u, 18 * u, '#ffc81a', 'left', 'rgba(90,50,0,0.8)');
    button('back', px + pw - 92 * u, py + 12 * u, 80 * u, 38 * u, 'BACK', { fs: 16 * u });
    const tw = (pw - 40 * u) / 3, ty = py + 58 * u;
    ['MISSIONS', 'DAILY', 'AWARDS'].forEach((n, i) => button('gtab_' + i, px + 20 * u + i * tw, ty, tw - 6 * u, 36 * u, n, { color: goalTab === i ? ['#7ac0ff', '#2a8ae0'] : ['#f0f0f0', '#c8c8c8'], stroke: goalTab === i ? '#0e3a7a' : '#8a8a8a', ts: goalTab === i ? 'rgba(10,30,90,0.9)' : 'rgba(80,80,80,0.8)', fs: Math.min(15 * u, tw / 7) }));
    const top = ty + 50 * u, bottom = py + ph - 12 * u, x0 = px + 16 * u, w0 = pw - 32 * u;
    if (goalTab === 0) {
      txt('Rank ' + S.rank + (S.rank >= RANK_MAX ? ' (MAX)' : ''), W / 2, top + 14 * u, 24 * u, '#ff7a2a', 'center', 'rgba(90,30,0,0.9)');
      txt('+' + Math.round(rankBonus() * 100) + '% coins every run', W / 2, top + 40 * u, 13 * u, '#8a5a3a', 'center', null, 800);
      let y = top + 58 * u; const rh = 72 * u;
      S.mis.forEach((m, i) => {
        const d = MIS[m.k];
        g.fillStyle = m.done ? 'rgba(120,220,120,0.35)' : 'rgba(255,255,255,0.55)'; rr(x0, y, w0, rh - 8 * u, 12 * u); g.fill();
        txt(d.t.replace('{n}', m.n), x0 + 14 * u, y + 18 * u, Math.min(15 * u, w0 / 22), '#5a2a0a', 'left', null);
        const bw = w0 - (m.done ? 28 : 140) * u;
        bar(x0 + 14 * u, y + 34 * u, bw - 14 * u, 14 * u, m.p / m.n, '#ffd86a', '#ff9a2a');
        txt(Math.min(m.p, m.n) + ' / ' + m.n, x0 + 14 * u + (bw - 14 * u) / 2, y + 41 * u, 10.5 * u, '#5a2a0a', 'center', 'rgba(255,255,255,0.7)', 900);
        if (m.done) txt('✓', x0 + w0 - 14 * u, y + 18 * u, 20 * u, '#2aa84a', 'right', null);
        else adButton('skip_' + i, 'skip_mission', x0 + w0 - 116 * u, y + 26 * u, 104 * u, 30 * u, '▶ Skip', 13 * u);
        y += rh;
      });
      if (S.mis.every(m => m.done)) button('rankup', W / 2 - Math.min(w0, 280 * u) / 2, y + 4 * u, Math.min(w0, 280 * u), 48 * u, 'RANK UP! +' + (100 * S.rank), { color: ['#7ae07a', '#2aa84a'], stroke: '#0e5a1e', ts: 'rgba(10,70,20,0.9)', fs: 18 * u });
      else txt('Finish all 3 missions to rank up', W / 2, y + 22 * u, 13 * u, '#8a5a3a', 'center', null, 800);
    } else if (goalTab === 1) {
      txt('New tasks every day!', W / 2, top + 14 * u, 15 * u, '#8a5a3a', 'center', null, 800);
      let y = top + 34 * u; const rh = 72 * u;
      S.dly.tasks.forEach((tk, i) => {
        const d = DLY[tk.i], ok = tk.p >= d.n;
        g.fillStyle = tk.claimed ? 'rgba(120,220,120,0.35)' : 'rgba(255,255,255,0.55)'; rr(x0, y, w0, rh - 8 * u, 12 * u); g.fill();
        txt(d.t, x0 + 14 * u, y + 18 * u, Math.min(15 * u, w0 / 20), '#5a2a0a', 'left', null);
        const bw = w0 - 140 * u;
        bar(x0 + 14 * u, y + 34 * u, bw - 14 * u, 14 * u, tk.p / d.n, '#9ad8ff', '#2a8ae0');
        txt(Math.min(tk.p, d.n) + ' / ' + d.n, x0 + 14 * u + (bw - 14 * u) / 2, y + 41 * u, 10.5 * u, '#0e3a7a', 'center', 'rgba(255,255,255,0.7)', 900);
        if (tk.claimed) txt('✓', x0 + w0 - 40 * u, y + 32 * u, 22 * u, '#2aa84a', 'center', null);
        else if (ok) button('dclaim_' + i, x0 + w0 - 116 * u, y + 14 * u, 104 * u, 36 * u, '+' + DLY_R, { color: ['#7ae07a', '#2aa84a'], stroke: '#0e5a1e', ts: 'rgba(10,70,20,0.9)', fs: 15 * u });
        else { coinIcon(x0 + w0 - 86 * u, y + 32 * u, 9 * u); txt(String(DLY_R), x0 + w0 - 72 * u, y + 32 * u, 14 * u, '#c88a10', 'left', null); }
        y += rh;
      });
      // chest
      const all = S.dly.tasks.every(tk => tk.claimed), cx = W / 2, cy = y + 40 * u;
      drawChest(cx - Math.min(w0, 300 * u) / 2 + 36 * u, cy, 26 * u, S.dly.chest);
      const bx = cx - Math.min(w0, 300 * u) / 2 + 76 * u, bw = Math.min(w0, 300 * u) - 76 * u;
      if (!S.dly.chest) { if (all) button('chest', bx, cy - 22 * u, bw, 44 * u, 'Open chest +' + CHEST_R, { color: ['#ffe36a', '#ffb020'], stroke: '#8a5208', fs: 15 * u }); else txt('Finish all 3 → chest +' + CHEST_R, bx + bw / 2, cy, 13 * u, '#8a5a3a', 'center', null, 800); }
      else if (!S.dly.chestX2) { if (!adButton('chest_x2', 'chest_x2', bx, cy - 22 * u, bw, 44 * u, '▶ Chest again +' + CHEST_R, 15 * u)) txt('See you tomorrow!', bx + bw / 2, cy, 14 * u, '#2aa84a', 'center', null, 900); }
      else txt('See you tomorrow!', bx + bw / 2, cy, 14 * u, '#2aa84a', 'center', null, 900);
    } else {
      const rh = 62 * u; maxScroll = Math.max(0, AWARDS.length * rh - (bottom - top));
      g.save(); g.beginPath(); g.rect(px, top, pw, bottom - top); g.clip(); listClip = [top, bottom];
      txt(S.ach.filter(Boolean).length + ' / ' + AWARDS.length, px + pw - 24 * u, ty - 10 * u, 12 * u, '#8a5a3a', 'right', null, 800);
      AWARDS.forEach((a, i) => {
        const y = top + i * rh - scroll; if (y + rh < top || y > bottom) return;
        const v = a[2](), ok = v >= a[3], got = S.ach[i];
        g.fillStyle = got ? 'rgba(255,220,120,0.45)' : 'rgba(255,255,255,0.55)'; rr(x0, y + 2, w0, rh - 6, 12 * u); g.fill();
        g.save(); g.translate(x0 + 26 * u, y + rh / 2); starPath(0, 0, 17 * u, 0); g.fillStyle = got ? '#ffc81a' : ok ? '#ffe9a0' : 'rgba(0,0,0,0.15)'; g.fill(); g.strokeStyle = got ? '#8a5a06' : 'rgba(0,0,0,0.2)'; g.lineWidth = 2; g.stroke(); g.restore();
        txt(a[0], x0 + 52 * u, y + 20 * u, 14.5 * u, '#5a2a0a', 'left', null);
        const bw = w0 - 180 * u;
        txt(a[1], x0 + 52 * u, y + 38 * u, 11.5 * u, '#8a5a3a', 'left', null, 700);
        if (!got) bar(x0 + 52 * u, y + 47 * u, Math.max(40 * u, bw), 6 * u, v / a[3], '#ffd86a', '#ff9a2a');
        if (got) txt('✓', x0 + w0 - 40 * u, y + rh / 2, 22 * u, '#2aa84a', 'center', null);
        else if (ok) button('ach_' + i, x0 + w0 - 112 * u, y + 12 * u, 100 * u, rh - 26 * u, '+' + a[4], { color: ['#7ae07a', '#2aa84a'], stroke: '#0e5a1e', ts: 'rgba(10,70,20,0.9)', fs: 14 * u });
        else { coinIcon(x0 + w0 - 84 * u, y + rh / 2, 9 * u); txt(String(a[4]), x0 + w0 - 70 * u, y + rh / 2, 13 * u, '#c88a10', 'left', null); }
      });
      listClip = null; g.restore();
    }
  }
  function drawChest(x, y, r, open) {
    g.save(); g.translate(x, y);
    g.fillStyle = lgV(-r * 0.2, r * 0.8, ['#c87a3a', '#8a4a1a']); g.strokeStyle = '#4a2008'; g.lineWidth = 3; rr(-r, -r * 0.1, r * 2, r * 0.9, r * 0.15); g.fill(); g.stroke();
    g.save(); if (open) { g.translate(0, -r * 0.1); g.rotate(-0.5); } g.fillStyle = lgV(-r * 0.8, 0, ['#e89a4a', '#b0601a']); g.beginPath(); g.moveTo(-r, -r * 0.1); g.quadraticCurveTo(0, -r * 1.0, r, -r * 0.1); g.closePath(); g.fill(); g.stroke(); g.restore();
    g.fillStyle = '#ffd23a'; g.fillRect(-r * 0.15, -r * 0.2, r * 0.3, r * 0.4); g.strokeRect(-r * 0.15, -r * 0.2, r * 0.3, r * 0.4);
    if (open) { coinIcon(-r * 0.3, -r * 0.35, r * 0.25); coinIcon(r * 0.25, -r * 0.45, r * 0.25); }
    g.restore();
  }
  function drawOver() {
    const u = lay.u, o = overInfo;
    g.fillStyle = 'rgba(10,30,60,0.55)'; g.fillRect(0, 0, W, H);
    const pw = Math.min(W - 24, 400 * u), ph = Math.min(H - 24, 470 * u), px = W / 2 - pw / 2, py = H / 2 - ph / 2;
    panel(px, py, pw, ph);
    txt(o.newBest ? 'NEW BEST!' : 'Great run!', W / 2, py + 36 * u, 30 * u, o.newBest ? '#ffb01a' : '#ff7a2a', 'center', 'rgba(90,30,0,0.9)');
    txt(o.dist + ' m', W / 2, py + 80 * u, 40 * u, '#2a6ac8', 'center', 'rgba(10,30,80,0.5)');
    const ry = py + 124 * u, cw = pw / 3;
    coinIcon(px + cw * 0.5, ry, 14 * u); txt(String(o.coins * (o.doubled ? 2 : 1)), px + cw * 0.5, ry + 26 * u, 20 * u, '#c88a10', 'center', null);
    catIcon(px + cw * 1.5, ry, 14 * u); txt(String(o.cats), px + cw * 1.5, ry + 26 * u, 20 * u, '#c86a1a', 'center', null);
    drawFlame(px + cw * 2.5, ry + 14 * u, 30 * u, { size: 1, hpk: 1, seed: 1, wet: true }); txt(String(o.fires), px + cw * 2.5, ry + 26 * u, 20 * u, '#c83a1a', 'center', null);
    let by = py + 180 * u; const bw = pw - 50 * u, bx = W / 2 - bw / 2;
    const extra = [];
    if (o.bonus > 0) extra.push('Bonus +' + o.bonus);
    if (o.bosses > 0) extra.push('Big Blaze x' + o.bosses + '!');
    const md = S.mis.filter(m => m.done).length; if (md) extra.push('Missions ' + md + '/3');
    if (o.newBreeds > 0) extra.push(o.newBreeds + ' new kitty breed' + (o.newBreeds > 1 ? 's' : '') + '!');
    if (o.trial && !S.crew[o.crew]) extra.push('Liked ' + crewById(o.crew).name + '? Find them in CREW');
    if (extra.length) { txt(extra.join('  •  '), W / 2, py + 168 * u, Math.min(13 * u, pw / (extra.join('  •  ').length * 0.55)), '#7a4a1a', 'center', null, 800); by += 6 * u; }
    if (!run.revived && !o.banked) { if (adButton('revive', 'revive', bx, by, bw, 50 * u, '▶ Keep running!', 20 * u)) by += 60 * u; }
    if (!o.doubled && !o.banked && o.coins > 0) { if (adButton('run_x2', 'run_x2', bx, by, bw, 46 * u, '▶ x2 coins (+' + o.coins + ')', 18 * u)) by += 56 * u; }
    else if (o.doubled) { txt('Coins doubled!', W / 2, by + 20 * u, 18 * u, '#7a4ee0', 'center', null); by += 44 * u; }
    by = Math.max(by, py + ph - 130 * u);
    button('retry', bx, by, bw, 54 * u, 'RUN AGAIN', { color: ['#7ae07a', '#2aa84a'], stroke: '#0e5a1e', ts: 'rgba(10,70,20,0.9)', fs: 22 * u });
    const hw = (bw - 10) / 2;
    button('menu', bx, by + 64 * u, hw, 42 * u, 'MENU', { color: ['#e8f4ff', '#9ac0e0'], stroke: '#2a4a6a', ts: 'rgba(20,40,70,0.8)', fs: 16 * u });
    button('over_shop', bx + hw + 10, by + 64 * u, hw, 42 * u, 'UPGRADES', { fs: 16 * u });
  }
  function drawPause() {
    const u = lay.u;
    g.fillStyle = 'rgba(10,30,60,0.55)'; g.fillRect(0, 0, W, H);
    txt('PAUSED', W / 2, H * 0.32, 40 * u, '#fff');
    const bw = Math.min(W - 60, 240 * u), bx = W / 2 - bw / 2;
    button('resume', bx, H * 0.42, bw, 58 * u, 'RESUME', { color: ['#7ae07a', '#2aa84a'], stroke: '#0e5a1e', ts: 'rgba(10,70,20,0.9)', fs: 24 * u });
    button('quit', bx, H * 0.42 + 72 * u, bw, 46 * u, 'END RUN', { color: ['#e8f4ff', '#9ac0e0'], stroke: '#2a4a6a', ts: 'rgba(20,40,70,0.8)', fs: 18 * u });
    soundBtn();
  }

  function zoneFx() {
    const k = zoneAt(run.dist).kind, zt = run.dist % ZLEN, fade = clamp(Math.min(zt / 40, (ZLEN - zt) / 40), 0, 1);
    if (fade <= 0) return;
    if (k === 'trees') { g.globalAlpha = 0.45 * fade; g.strokeStyle = '#d8ecff'; g.lineWidth = 1.5; g.beginPath(); for (let i = 0; i < 70; i++) { const x = (i * 137.3 + t * 90) % (W + 40) - 20, y = (i * 71.7 + t * 900) % (H + 40) - 20; g.moveTo(x, y); g.lineTo(x - 6, y + 22); } g.stroke(); g.globalAlpha = 1; }
    else if (k === 'rock') { g.globalAlpha = 0.25 * fade; g.fillStyle = lgV(H * 0.5, H, ['rgba(255,120,40,0)', 'rgba(255,110,30,0.9)']); g.fillRect(0, H * 0.5, W, H * 0.5); g.globalAlpha = 0.8 * fade; g.fillStyle = '#ffb04a'; for (let i = 0; i < 24; i++) { const x = (i * 97.1 + Math.sin(t + i) * 20) % W, y = H - ((t * 60 + i * 53) % (H * 0.7)); g.fillRect(x, y, 3, 3); } g.globalAlpha = 1; }
  }
  // ---------- Menu demo run (background) ----------
  function menuDemo(dt) {
    if (!run || run.demo !== true || run.crew !== S.sel) { const keep = state, tr = trial; trial = null; newRun(false); trial = tr; run.demo = true; run.tutStep = 99; run.tutQ = []; state = keep; Platform.gameplayStop(); }
    const R = run;
    // simple autopilot: dodge things in my lane
    const ahead = R.objs.filter(o => !o.gone && o.z - R.dist > 0 && o.z - R.dist < 9 && o.lane === R.lane && ['cone', 'barrier', 'pipe', 'car'].includes(o.k) || (o.k === 'fire' && o.lane === R.lane && o.z - R.dist < 3 && o.z - R.dist > 0));
    if (ahead.length) { const opts = [-1, 0, 1].filter(l => Math.abs(l - R.lane) === 1 && !R.objs.some(o => !o.gone && o.lane === l && o.z - R.dist > -1 && o.z - R.dist < 9 && ['cone', 'barrier', 'pipe', 'car', 'fire'].includes(o.k))); if (opts.length) R.lane = opts[0]; }
    R.hearts = 3; R.inv = 0;
    stepRun(dt);
  }

  // ---------- 3D world (three.js, world3d.js) ----------
  function init3D() {
    w3Tried = true;
    try { USE3D = !!(window.World3D && w3Cv && skyG && !COVER_2D && window.World3D.init(w3Cv, { LW, RW, SW, FX, CD, FAR, BREEDS })); } catch (e) { USE3D = false; }
    if (!USE3D) { if (w3Cv) w3Cv.style.display = 'none'; if (skyCv) skyCv.style.display = 'none'; }
  }
  const COVER_2D = /[?&]flat/.test(location.search);
  function draw3D(raw) {
    g.clearRect(0, 0, W, H);
    const R = run, d = R ? R.dist : (t * 6) % 100000, Z = zoneAt(d), zt = d % ZLEN, zk = zt > ZLEN - 40 ? (zt - (ZLEN - 40)) / 40 : 0, nZ = zoneAt(d + (ZLEN - zt) + 1);
    // sky layer (2D, behind the 3D canvas)
    g = skyG; g.setTransform(skyCv._s || 1, 0, 0, skyCv._s || 1, 0, 0);
    const SZ = zk > 0.5 ? nZ : Z; drawSky(SZ, d); g.fillStyle = SZ.sky[1]; g.fillRect(0, lay.hY + 3, W, H);
    g = g0; g.setTransform(DPR, 0, 0, DPR, 0, 0);
    const C = crewById(R ? (R.crew || S.sel) : S.sel);
    try { World3D.frame({ run: R, d, t, lay, W, H, Z, nextZ: nZ, zk, crew: C, tone: TONES[C.tone] || TONES[0], zoneAt, pickBreed, raw }); }
    catch (e) { console.error(e); USE3D = false; w3Cv.style.display = 'none'; skyCv.style.display = 'none'; }
    if (R) {
      drawSpray(R);
      if (R.dash > 0) { const q = P(R.x, R.y + 0.6, 0); if (q) for (let i = 0; i < 2; i++) part(q.x + rnd(-10, 10), q.y, { col: 'rgba(150,220,255,0.9)', sp: 60, a: Math.PI / 2, up: -200, life: 0.4, size: 6, grav: 0 }); }
      if (R.boss && Math.random() < 0.4) { const p = P(0, rnd(1, 5), R.boss.ob.z - d); if (p) part(p.x + rnd(-60, 60), p.y, { col: '#ffcf4a', sp: 30, a: -Math.PI / 2, up: 60, life: 0.7, size: 3, grav: -30 }); }
    }
  }

  // ---------- Main loop ----------
  let last = performance.now();
  function frame(now) {
    const raw = (now - last) / 1000, dt = Math.min(0.05, raw); last = now;
    if (!w3Tried) init3D();
    if (state === 'menu' || LISTS.includes(state)) menuDemo(dt);
    update(dt);
    Sound.music(COVER || Ads.busy ? null : state === 'run' ? (paused || !run || run.over ? null : 'run') : 'menu');
    buttons = [];
    g.setTransform(DPR, 0, 0, DPR, 0, 0);
    if (USE3D) draw3D(raw); else drawWorld();
    for (const p of parts) { g.globalAlpha = clamp(p.life / p.max, 0, 1); g.fillStyle = p.col; g.beginPath(); g.arc(p.x, p.y, p.size, 0, TAU); g.fill(); }
    g.globalAlpha = 1;
    for (const f of floats) { g.globalAlpha = clamp(f.life * 1.5, 0, 1); txt(f.s, f.x, f.y, f.size * lay.u, f.col); }
    g.globalAlpha = 1;
    if (run && !COVER) zoneFx();
    if (COVER) { g.save(); g.translate(W / 2, H * 0.16); g.rotate(-0.03); txt('SOAKSTRIDE', 0, 0, Math.min(W * 0.13, H * 0.14), '#4ab8ff', 'center', 'rgba(10,40,90,0.95)'); g.restore(); }
    if (!COVER) {
      if (state === 'run') { drawHUD(); if (paused) drawPause(); }
      else if (state === 'menu') drawMenu();
      else if (state === 'shop') drawShop();
      else if (state === 'crew') drawCrew();
      else if (state === 'shelter') drawShelter();
      else if (state === 'goals') drawGoals();
      else if (state === 'over') drawOver();
    }
    if (toast) { const u = lay.u; g.globalAlpha = clamp(toast.t * 2, 0, 1); g.font = `900 ${17 * u}px "Trebuchet MS", system-ui, sans-serif`; const w = g.measureText(toast.m).width + 40 * u; g.fillStyle = 'rgba(10,30,60,0.85)'; rr(W / 2 - w / 2, H * 0.12, w, 40 * u, 20 * u); g.fill(); txt(toast.m, W / 2, H * 0.12 + 20 * u, 17 * u, '#fff', 'center', null); g.globalAlpha = 1; }
    requestAnimationFrame(frame);
  }
  window.addEventListener('resize', resize);
  resize();
  Platform.loadingStop();
  requestAnimationFrame(frame);

  // test hook
  window.__ss = { get USE3D() { return USE3D; }, S, get run() { return run; }, get state() { return state; }, set state(v) { state = v; }, press, laneTo, jump, step: (dt) => stepRun(dt), slide, newRun, endRun, upVal, get overInfo() { return overInfo; }, daily, get paused() { return paused; }, CREW, BREEDS, perk, pickBreed, get trial() { return trial; }, AWARDS, goalsInit, get goalTab() { return goalTab; } };
})();

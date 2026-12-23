/* ═══════════════════════════════════════════════════════════════
   🎄 크리스마스 깜짝 선물 카드 — app.js
   외부 라이브러리 없이 Canvas + Web Audio + DOM 만으로 동작합니다.
   ═══════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var DEFAULT_NAME = '구종희';
  var MAX_NAME = 20;

  /* ───────────────────────────── helpers ───────────────────────────── */
  function $(id) { return document.getElementById(id); }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function debounce(fn, ms) {
    var id = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(id);
      id = setTimeout(function () { fn.apply(self, args); }, ms);
    };
  }
  function hexToRgb(hex) {
    if (hex.charAt(0) === '#') hex = hex.slice(1);
    if (hex.length === 3) hex = hex.charAt(0) + hex.charAt(0) + hex.charAt(1) + hex.charAt(1) + hex.charAt(2) + hex.charAt(2);
    return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
  }
  function hexA(hex, a) {
    var c = hexToRgb(hex);
    return 'rgba(' + c[0] + ',' + c[1] + ',' + c[2] + ',' + a + ')';
  }

  var REDUCED = false;
  try { REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* ───────────────────────────── state ───────────────────────────── */
  var state = { name: DEFAULT_NAME, opened: false, light: 0, lightTarget: 0, soundOn: true };

  function cleanName(raw) {
    if (typeof raw !== 'string') return '';
    var s = raw.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\ufeff]/g, '');
    s = s.replace(/\s+/g, ' ').trim();
    var chars = Array.from(s);
    if (chars.length > MAX_NAME) s = chars.slice(0, MAX_NAME).join('');
    return s.trim();
  }
  function nameFromUrl() {
    var raw = null;
    try {
      var url = new URL(window.location.href);
      raw = url.searchParams.get('from');
      if (raw == null || raw.trim() === '') {
        if (url.hash && url.hash.length > 1) {
          var h = url.hash.slice(1);
          try { h = decodeURIComponent(h); } catch (e) {}
          if (h.trim() !== '') raw = h;
        }
      }
    } catch (e) {}
    var n = cleanName(raw || '');
    return n || DEFAULT_NAME;
  }
  function shareUrlFor(name) {
    var url = new URL(window.location.href);
    url.hash = '';
    url.search = '';
    url.searchParams.set('from', name);
    return url.toString();
  }

  /* ───────────────────────────── DOM refs ───────────────────────────── */
  var els = {
    scene: $('scene'), canvas: $('scene-canvas'),
    greeting: $('greeting'), greetName: $('greetName'),
    message: $('message'), msgTitle: $('msgTitle'), msgName: $('msgName'), fromLine: $('fromLine'),
    hint: $('hint'), starBtn: $('starBtn'),
    giftLabel: $('giftLabel'), giftTitle: $('giftTitle'), giftName: $('giftName'),
    soundBtn: $('soundBtn'), soundIcon: $('soundIcon'),
    shareSection: $('share'), shareForm: $('shareForm'), nameInput: $('nameInput'), createBtn: $('createBtn'),
    shareLink: $('shareLink'), copyBtn: $('copyBtn'), shareBtn: $('shareBtn'), linkBox: $('linkBox'),
    previewBtn: $('previewBtn'), shareCue: $('shareCue'), toast: $('toast')
  };

  /* ───────────────────────────── 이름 반영 ───────────────────────────── */
  function nameFactor(name) {
    var n = Array.from(name).length;
    if (n <= 4) return 1;
    if (n <= 6) return 0.86;
    if (n <= 9) return 0.68;
    if (n <= 12) return 0.55;
    return 0.44;
  }
  function fitFont(el, maxW, basePx) {
    if (!el) return;
    el.style.fontSize = basePx + 'px';
    var w = el.scrollWidth;
    if (w > maxW && w > 0) {
      el.style.fontSize = Math.max(8, Math.floor(basePx * maxW / w)) + 'px';
    }
  }
  function fitAll() {
    if (!layout || !layout.H) return;
    var H = layout.H;
    // "from {이름}" 줄
    var msgW = els.message.clientWidth;
    if (msgW > 0) {
      var cs = window.getComputedStyle(els.message);
      var padX = (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0);
      fitFont(els.fromLine, Math.max(80, msgW - padX), clamp(H * 0.048, 21, 30));
    }
    // 선물 라벨 이름
    var labW = layout.plaque.w * 0.82;
    fitFont(els.giftName, labW, clamp(H * 0.052, 14, 30));
  }
  function applyName(name, opts) {
    opts = opts || {};
    state.name = name;
    els.greetName.textContent = name;
    els.greetName.style.setProperty('--name-k', String(nameFactor(name)));
    els.greeting.setAttribute('aria-label', name + ' 님이 크리스마스 깜짝 선물을 남겼어요 🎄');
    els.msgName.textContent = name;
    els.giftName.textContent = name;
    els.shareLink.value = shareUrlFor(name);
    fitAll();
    if (opts.flash) {
      flashOnce(els.greeting, 'flash');
      flashOnce(els.giftLabel, 'flash');
    }
  }
  function flashOnce(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    setTimeout(function () { el.classList.remove(cls); }, 950);
  }

  /* ───────────────────────────── Web Audio (오르골) ───────────────────────────── */
  var AudioCtx = window.AudioContext || window.webkitAudioContext;
  var audio = { ctx: null, master: null };
  function ensureAudio() {
    if (!AudioCtx) return null;
    if (!audio.ctx) {
      try {
        audio.ctx = new AudioCtx();
        audio.master = audio.ctx.createGain();
        audio.master.gain.value = 0.8;
        audio.master.connect(audio.ctx.destination);
      } catch (e) { audio.ctx = null; }
    }
    if (audio.ctx && audio.ctx.state === 'suspended') {
      try { audio.ctx.resume(); } catch (e2) {}
    }
    return audio.ctx;
  }
  function bell(freq, t, dur, vol) {
    if (!audio.ctx) return;
    var c = audio.ctx, t0 = c.currentTime + t;
    var osc = c.createOscillator();
    var g = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(audio.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);

    var o2 = c.createOscillator();
    var g2 = c.createGain();
    o2.type = 'triangle';
    o2.frequency.setValueAtTime(freq * 2, t0);
    g2.gain.setValueAtTime(0.0001, t0);
    g2.gain.exponentialRampToValueAtTime(vol * 0.3, t0 + 0.008);
    g2.gain.exponentialRampToValueAtTime(0.0001, t0 + dur * 0.5);
    o2.connect(g2); g2.connect(audio.master);
    o2.start(t0); o2.stop(t0 + dur * 0.55);
  }
  function playJingle() {
    if (!state.soundOn) return;
    if (!ensureAudio()) return;
    var E5 = 659.25, G5 = 783.99, C5 = 523.25, D5 = 587.33;
    var beat = 0.215;
    var notes = [
      [E5, 0.00, 0.55], [E5, 0.22, 0.55], [E5, 0.44, 0.55],
      [E5, 0.80, 0.55], [E5, 1.02, 0.55], [E5, 1.24, 0.55],
      [E5, 1.60, 0.5], [G5, 1.76, 0.45], [C5, 1.92, 0.45], [D5, 2.08, 0.45], [E5, 2.24, 1.1]
    ];
    for (var i = 0; i < notes.length; i++) {
      bell(notes[i][0], notes[i][1], notes[i][2], 0.11);
    }
    // 반짝이는 아르페지오
    var spark = [1046.5, 1318.5, 1568.0, 2093.0];
    for (i = 0; i < spark.length; i++) bell(spark[i], 0.02 + i * 0.06, 0.5, 0.035);
    bell(2637.0, 2.42, 0.9, 0.03);
    void beat;
  }
  function playSparkle() {
    if (!state.soundOn) return;
    if (!ensureAudio()) return;
    var seq = [1174.7, 1568.0, 2093.0, 2637.0];
    for (var i = 0; i < seq.length; i++) bell(seq[i], i * 0.05, 0.45, 0.05);
  }
  function playDing(freq, vol) {
    if (!state.soundOn) return;
    if (!ensureAudio()) return;
    bell(freq || 1318.5, 0.0, 0.55, vol || 0.07);
  }
  function updateSoundUI() {
    els.soundBtn.setAttribute('aria-pressed', state.soundOn ? 'true' : 'false');
    els.soundBtn.setAttribute('aria-label', state.soundOn ? '효과음 끄기' : '효과음 켜기');
    els.soundIcon.textContent = state.soundOn ? '🔊' : '🔇';
  }
  function loadSoundPref() {
    try {
      var v = window.localStorage.getItem('xmas-card-sound');
      if (v === '0') state.soundOn = false;
      if (v === '1') state.soundOn = true;
    } catch (e) {}
  }
  function saveSoundPref() {
    try { window.localStorage.setItem('xmas-card-sound', state.soundOn ? '1' : '0'); } catch (e) {}
  }

  /* ───────────────────────────── Canvas 장면 ───────────────────────────── */
  var canvas = els.canvas;
  var ctx = canvas.getContext('2d');
  var layout = { w: 0, h: 0, dpr: 1, H: 0, cx: 0, baseY: 0 };
  var sceneData = { stars: [], heroStars: [], pines: [], tiers: [], ornaments: [], bulbs: [], cabin: null };
  var off = { sceneLit: null, sceneDark: null, bg: null, auroraA: null, auroraB: null };
  var skyGrad = null;
  var time = 0, lastT = 0;
  var bgReady = false, lastBgAt = -10, lastLightDrawn = -1;

  var BAUBLES = [
    { hi: '#ffb3b3', mid: '#e02434', dark: '#6a0a14', glow: '#ff6b6b' },
    { hi: '#fff4c2', mid: '#f2b62e', dark: '#7a4a08', glow: '#ffd35c' },
    { hi: '#bcd2ff', mid: '#2c4fcf', dark: '#0a1550', glow: '#7aa8ff' },
    { hi: '#f0c2ff', mid: '#8a2bd0', dark: '#300a55', glow: '#c98bff' },
    { hi: '#c4fbf0', mid: '#18a89a', dark: '#06403c', glow: '#5ef0d0' }
  ];
  var BULB_COLORS = ['#fff1b8', '#ffcf5a', '#ff8a6b', '#7df0cf', '#8ab4ff', '#ff9bd8'];
  var GIFT_PAL = {
    green: { face1: '#2f8a58', face2: '#1c5c3a', side: '#12452c', lid1: '#3a9c66', lid2: '#22714a', ribbon: '#f0c050', ribbonDark: '#c08f2c' },
    cream: { face1: '#f7e7c2', face2: '#e3c793', side: '#c2a26c', lid1: '#fdf0d2', lid2: '#e9cf9f', ribbon: '#e9a23a', ribbonDark: '#b97a22' },
    navy: { face1: '#33489c', face2: '#1e2f73', side: '#141f4f', lid1: '#3f57b3', lid2: '#263a8a', ribbon: '#e8b24a', ribbonDark: '#b5862c' },
    red: { face1: '#e22f3c', face2: '#b51826', side: '#7c0f19', lid1: '#f0434f', lid2: '#c51e2b', ribbon: '#f6c64c', ribbonDark: '#c9932a' }
  };

  function computeLayout(w, h) {
    var narrow = w < 700;
    var H = Math.max(220, Math.min(h * 0.55, w * 1.10));
    var cx = w / 2;
    var baseY = Math.min(h * 0.765, h - 140);
    var L = {
      w: w, h: h, H: H, cx: cx, baseY: baseY,
      horizon: h * (narrow ? 0.725 : 0.70),
      gift: {
        green: { x: cx - H * 0.335, bottom: baseY + H * 0.078, w: H * 0.195, bodyH: H * 0.105, lidH: H * 0.032, depth: H * 0.030 },
        cream: { x: cx - H * 0.175, bottom: baseY + H * 0.106, w: H * 0.118, bodyH: H * 0.072, lidH: H * 0.026, depth: H * 0.022 },
        navy: { x: cx + H * 0.062, bottom: baseY + H * 0.052, w: H * 0.142, bodyH: H * 0.112, lidH: H * 0.030, depth: H * 0.026 },
        red: { x: cx + H * 0.232, bottom: baseY + H * 0.088, w: H * 0.248, bodyH: H * 0.140, lidH: H * 0.050, depth: H * 0.038 }
      },
      star: { x: cx, y: baseY + H * 0.048, size: Math.max(56, H * 0.165) },
      hint: { x: cx, y: baseY + H * 0.172 },
      plaque: null,
      topStar: { x: cx, y: baseY - H + H * 0.006, r: H * 0.072 }
    };
    var r = L.gift.red;
    L.plaque = { x: r.x, y: r.bottom - r.bodyH * 0.5, w: r.w * 0.74, h: r.bodyH * 0.66 };
    return L;
  }

  function roundRectPath(c, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    c.beginPath();
    c.moveTo(x + r, y);
    c.lineTo(x + w - r, y); c.quadraticCurveTo(x + w, y, x + w, y + r);
    c.lineTo(x + w, y + h - r); c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    c.lineTo(x + r, y + h); c.quadraticCurveTo(x, y + h, x, y + h - r);
    c.lineTo(x, y + r); c.quadraticCurveTo(x, y, x + r, y);
    c.closePath();
  }
  function starPath(c, x, y, outer, inner, points, rot) {
    c.beginPath();
    var n = points * 2;
    for (var i = 0; i < n; i++) {
      var rr = (i % 2 === 0) ? outer : inner;
      var a = (rot || 0) - Math.PI / 2 + i * Math.PI / points;
      var px = x + Math.cos(a) * rr, py = y + Math.sin(a) * rr;
      if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
    }
    c.closePath();
  }
  function drawSoftEllipse(c, x, y, rx, ry, rgb, alpha) {
    c.save();
    c.translate(x, y);
    c.scale(rx, ry);
    var g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
    g.addColorStop(0, 'rgba(' + rgb + ',' + alpha + ')');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    c.fillStyle = g;
    c.beginPath(); c.arc(0, 0, 1, 0, 6.283); c.fill();
    c.restore();
  }

  var glowCache = {};
  function getGlow(color) {
    if (glowCache[color]) return glowCache[color];
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    var x = cv.getContext('2d');
    var g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.92)');
    g.addColorStop(0.12, hexA(color, 0.75));
    g.addColorStop(0.42, hexA(color, 0.28));
    g.addColorStop(1, hexA(color, 0));
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    glowCache[color] = cv;
    return cv;
  }
  var snowSprite = null;
  function getSnowSprite() {
    if (snowSprite) return snowSprite;
    var cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
    var x = cv.getContext('2d');
    var g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(235,244,255,0.85)');
    g.addColorStop(1, 'rgba(220,235,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    snowSprite = cv; return cv;
  }

  /* ── 장면 데이터 (별·소나무·트리·오너먼트·전구) ── */
  function buildSceneData() {
    var L = layout, w = L.w, h = L.h, H = L.H, cx = L.cx, baseY = L.baseY;
    var hor = L.horizon;
    var r = mulberry32(20261225);
    var i;

    // 별
    var stars = [];
    var starCount = Math.round(clamp(w * hor / 4600, 70, 230) * (REDUCED ? 0.6 : 1));
    for (i = 0; i < starCount; i++) {
      stars.push({
        x: r() * w,
        y: Math.pow(r(), 0.85) * (hor - 12),
        r: 0.45 + Math.pow(r(), 2.2) * 1.55,
        a: 0.3 + r() * 0.6,
        sp: 0.5 + r() * 2.2,
        ph: r() * 6.283
      });
    }
    var heroStars = [];
    var heroes = Math.round(clamp(w / 220, 5, 10));
    for (i = 0; i < heroes; i++) {
      heroStars.push({
        x: w * (0.04 + r() * 0.92),
        y: hor * (0.05 + r() * 0.55),
        r: 2.6 + r() * 4.2,
        sp: 0.9 + r() * 1.3,
        ph: r() * 6.283,
        color: r() < 0.4 ? '#ffe9b0' : '#e4f0ff'
      });
    }

    // 멀리 작은 소나무들
    var pines = [];
    var farCount = Math.round(clamp(w / 70, 8, 26));
    for (i = 0; i < farCount; i++) {
      var fx = ((i + 0.2 + r() * 0.6) / farCount) * w;
      var fh = hor * (0.055 + r() * 0.07);
      pines.push({ x: fx, baseY: hor + 4 + r() * 4, height: fh, colTop: '#0e2450', colBottom: '#071530', seed: (r() * 1e9) | 0, detail: false });
    }
    // 좌우를 감싸는 큰 소나무들
    var flank = [
      [0.045, 0.50], [0.105, 0.34], [0.155, 0.40], [0.215, 0.28], [0.275, 0.31], [0.335, 0.19], [0.40, 0.14],
      [0.955, 0.48], [0.895, 0.36], [0.84, 0.31], [0.78, 0.35], [0.72, 0.25], [0.66, 0.18], [0.60, 0.13]
    ];
    for (i = 0; i < flank.length; i++) {
      var px = flank[i][0] * w, phh = flank[i][1] * h;
      var big = phh > h * 0.3;
      pines.push({
        x: px + (r() - 0.5) * w * 0.008,
        baseY: hor + 6 + (r() - 0.5) * 10 + (big ? h * 0.012 : 0),
        height: phh,
        colTop: big ? '#10284f' : '#0c2046',
        colBottom: big ? '#040d24' : '#06112a',
        seed: (r() * 1e9) | 0,
        detail: true
      });
    }
    pines.sort(function (a, b) { return a.height - b.height; });

    // 작은 오두막 (왼쪽 언덕)
    var cs = clamp(H * 0.235, 52, 126);
    var cabx = cx - Math.min(H * 0.66, w * 0.36);
    var cabin = { x: cabx, gy: hor + 5, w: cs, wins: [] };
    var winY = hor + 5 - cs * 0.46 * 0.70 + (cs * 0.21) / 2;
    cabin.wins = [
      { x: cabx - cs * 0.26 + cs * 0.085, y: winY, r: cs * 0.55 },
      { x: cabx + cs * 0.09 + cs * 0.085, y: winY, r: cs * 0.55 }
    ];

    // 나무 기하
    var topY = baseY - H + H * 0.045;
    var geo = { topY: topY, coneTop: topY + H * 0.025, maxHalf: H * 0.405, span: H * 0.95 };
    L.geo = geo;
    var n = 7;
    var tiers = [];
    for (i = 0; i < n; i++) {
      var f = i / (n - 1);
      tiers.push({
        apexY: topY + i * (H * 0.655 / (n - 1)),
        h: H * (0.30 + 0.035 * f),
        w: H * 0.86 * Math.pow((i + 1.15) / (n + 0.55), 0.98),
        sp: 4 + Math.round(f * 7),
        hi: i % 2 === 0 ? '#227453' : '#1d684a',
        mid: '#124a37',
        lo: '#0a2c24'
      });
    }
    function halfAt(y) {
      var fr = (y - geo.coneTop) / geo.span;
      if (fr < 0) fr = 0;
      if (fr > 1) fr = 1;
      return geo.maxHalf * Math.pow(fr, 0.94);
    }

    // 오너먼트
    var ornaments = [];
    var ornColors = [0, 0, 1, 1, 2, 2, 3, 4, 0, 1, 2, 4];
    for (i = 0; i < 26; i++) {
      var oy = topY + H * (0.10 + r() * 0.82);
      var depthO = (oy - topY) / (H * 0.97);
      var ohalf = halfAt(oy) * 0.80;
      ornaments.push({
        x: cx + (r() * 2 - 1) * ohalf,
        y: oy,
        r: H * (0.0155 + 0.0155 * depthO) * (0.85 + r() * 0.4),
        pal: BAUBLES[ornColors[(r() * ornColors.length) | 0]],
        ph: r() * 6.283
      });
    }

    // 전구 (나선형 배치)
    var bulbs = [];
    var bulbCount = Math.round(clamp(H * 0.17, 54, 96) * (REDUCED ? 0.7 : 1));
    var turns = 3.3, startPh = 0.7;
    for (i = 0; i < bulbCount; i++) {
      var t = 0.05 + (i / bulbCount) * 0.88;
      var by = geo.coneTop + t * geo.span;
      var th = t * turns * 6.283 + startPh;
      var bhalf = halfAt(by) * 0.88;
      bulbs.push({
        x: cx + Math.sin(th) * bhalf,
        y: by,
        r: H * (0.0062 + r() * 0.0034),
        color: BULB_COLORS[(r() * BULB_COLORS.length) | 0],
        depthF: Math.cos(th) < 0 ? 0.62 : 1,
        sp: 1.4 + r() * 3.2,
        ph: r() * 6.283
      });
    }

    sceneData = { stars: stars, heroStars: heroStars, pines: pines, cabin: cabin, tiers: tiers, ornaments: ornaments, bulbs: bulbs };
  }

  /* ── 배경: 눈밭 ── */
  function drawGround(c) {
    var L = layout, w = L.w, h = L.h, hor = L.horizon;
    var g = c.createLinearGradient(0, hor - 20, 0, h);
    g.addColorStop(0, '#1c4276');
    g.addColorStop(0.22, '#163869');
    g.addColorStop(0.55, '#0d2451');
    g.addColorStop(1, '#071633');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, hor + 10);
    c.quadraticCurveTo(w * 0.2, hor - 18, w * 0.48, hor + 2);
    c.quadraticCurveTo(w * 0.78, hor + 20, w, hor - 8);
    c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.fill();

    var g2 = c.createLinearGradient(0, hor - 26, 0, hor + 34);
    g2.addColorStop(0, 'rgba(110,165,235,0)');
    g2.addColorStop(0.5, 'rgba(120,170,235,0.26)');
    g2.addColorStop(1, 'rgba(120,170,235,0)');
    c.fillStyle = g2; c.fillRect(0, hor - 26, w, 60);

    drawSoftEllipse(c, w * 0.22, hor + h * 0.085, w * 0.30, h * 0.030, '150,190,250', 0.13);
    drawSoftEllipse(c, w * 0.80, hor + h * 0.115, w * 0.30, h * 0.034, '150,190,250', 0.11);
    drawSoftEllipse(c, L.cx, L.baseY + L.H * 0.075, L.H * 0.62, L.H * 0.075, '140,185,245', 0.10);

    var g3 = c.createLinearGradient(0, h - 90, 0, h);
    g3.addColorStop(0, 'rgba(2,5,16,0)');
    g3.addColorStop(1, 'rgba(2,5,16,0.42)');
    c.fillStyle = g3; c.fillRect(0, h - 90, w, 90);
  }

  /* ── 소나무 실루엣 ── */
  function drawPine(c, x, baseY, height, colTop, colBottom, seed, detail) {
    var r = mulberry32(seed);
    var tiers = height > layout.h * 0.30 ? 8 : 6;
    var maxW = height * (0.40 + r() * 0.08);
    var grad = c.createLinearGradient(0, baseY - height, 0, baseY);
    grad.addColorStop(0, colTop); grad.addColorStop(1, colBottom);
    c.fillStyle = colBottom;
    c.fillRect(x - height * 0.018, baseY - height * 0.20, height * 0.036, height * 0.22);
    c.fillStyle = grad;
    for (var i = 0; i < tiers; i++) {
      var f = i / tiers;
      var topY = baseY - height + f * height * 0.80;
      var tierH = height * 0.30 * (1 - f * 0.22);
      var wd = maxW * Math.pow((i + 1.35) / tiers, 0.95);
      var sp = 3 + Math.round(f * 3);
      var bot = topY + tierH;
      c.beginPath();
      c.moveTo(x + (r() - 0.5) * height * 0.012, topY);
      c.lineTo(x + wd / 2, bot);
      for (var k = sp - 1; k >= 0; k--) {
        var x1 = x - wd / 2 + ((k + 1) / sp) * wd;
        var x0 = x - wd / 2 + (k / sp) * wd;
        c.lineTo((x0 + x1) / 2, bot - tierH * (0.14 + r() * 0.05));
        c.lineTo(x0, bot + (r() - 0.5) * tierH * 0.05);
      }
      c.closePath(); c.fill();
    }
    if (detail) {
      var flecks = Math.round(height / 22);
      for (var j = 0; j < flecks; j++) {
        var fy = baseY - height + r() * height * 0.88;
        var ffrac = (fy - (baseY - height)) / height;
        var half = maxW * 0.46 * Math.pow(Math.max(0.02, ffrac), 0.95);
        var side = r() < 0.5 ? -1 : 1;
        var px = x + side * half * (0.25 + r() * 0.7);
        var py = fy + r() * 4;
        c.strokeStyle = 'rgba(190,216,255,' + (0.10 + r() * 0.16).toFixed(3) + ')';
        c.lineWidth = Math.max(0.8, height * 0.0035);
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px + side * height * (0.02 + r() * 0.02), py + height * (0.012 + r() * 0.01));
        c.stroke();
      }
    }
  }

  function drawCabin(c, cab) {
    var s = cab.w, x = cab.x, gy = cab.gy;
    var bh = s * 0.46, rh = s * 0.36;
    var g = c.createLinearGradient(0, gy - bh, 0, gy);
    g.addColorStop(0, '#45302b'); g.addColorStop(1, '#2a1d20');
    c.fillStyle = g; c.fillRect(x - s / 2, gy - bh, s, bh);
    c.fillStyle = '#2c2533';
    c.beginPath(); c.moveTo(x - s * 0.60, gy - bh + 1); c.lineTo(x, gy - bh - rh); c.lineTo(x + s * 0.60, gy - bh + 1); c.closePath(); c.fill();
    c.fillStyle = 'rgba(214,230,255,0.82)';
    c.beginPath(); c.moveTo(x - s * 0.60, gy - bh + 1); c.lineTo(x, gy - bh - rh); c.lineTo(x + s * 0.60, gy - bh + 1);
    c.lineTo(x + s * 0.52, gy - bh + 1); c.lineTo(x, gy - bh - rh * 0.80); c.lineTo(x - s * 0.52, gy - bh + 1); c.closePath(); c.fill();
    var ww = s * 0.17, wh = s * 0.21, wy = gy - bh * 0.70;
    var wx1 = x - s * 0.26, wx2 = x + s * 0.09;
    c.fillStyle = '#ffdc8a';
    c.fillRect(wx1, wy, ww, wh); c.fillRect(wx2, wy, ww, wh);
    c.strokeStyle = 'rgba(120,70,20,0.55)'; c.lineWidth = Math.max(1, s * 0.014);
    c.strokeRect(wx1, wy, ww, wh); c.strokeRect(wx2, wy, ww, wh);
    c.beginPath();
    c.moveTo(wx1 + ww / 2, wy); c.lineTo(wx1 + ww / 2, wy + wh);
    c.moveTo(wx2 + ww / 2, wy); c.lineTo(wx2 + ww / 2, wy + wh);
    c.stroke();
  }

  /* ── 장식 구슬 ── */
  function drawBauble(c, o) {
    var p = o.pal, r = o.r;
    var g = c.createRadialGradient(o.x - r * 0.35, o.y - r * 0.4, r * 0.08, o.x, o.y, r * 1.05);
    g.addColorStop(0, p.hi);
    g.addColorStop(0.45, p.mid);
    g.addColorStop(1, p.dark);
    c.fillStyle = g;
    c.beginPath(); c.arc(o.x, o.y, r, 0, 6.283); c.fill();
    c.strokeStyle = 'rgba(255,255,255,0.18)';
    c.lineWidth = Math.max(0.8, r * 0.08);
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.75)';
    c.beginPath();
    c.ellipse(o.x - r * 0.34, o.y - r * 0.38, r * 0.22, r * 0.14, -0.6, 0, 6.283);
    c.fill();
    c.fillStyle = '#e8c168';
    c.fillRect(o.x - r * 0.18, o.y - r * 1.14, r * 0.36, r * 0.26);
  }

  /* ── 메인 트리 ── */
  function drawMainTree(c) {
    var L = layout, H = L.H, cx = L.cx, baseY = L.baseY;
    drawSoftEllipse(c, cx, baseY + H * 0.045, H * 0.52, H * 0.085, '2,6,18', 0.62);

    var tg = c.createLinearGradient(cx - H * 0.03, 0, cx + H * 0.03, 0);
    tg.addColorStop(0, '#3b2414'); tg.addColorStop(0.55, '#2a170c'); tg.addColorStop(1, '#170b05');
    c.fillStyle = tg;
    c.fillRect(cx - H * 0.024, baseY - H * 0.075, H * 0.048, H * 0.13);

    var tiers = sceneData.tiers;
    var rng = mulberry32(77123);
    var i, j, k;
    for (var idx = tiers.length - 1; idx >= 0; idx--) {
      var t = tiers[idx];
      var wd = t.w, bot = t.apexY + t.h, sp = t.sp, step = wd / sp;
      var grad = c.createLinearGradient(0, t.apexY, 0, bot);
      grad.addColorStop(0, t.hi);
      grad.addColorStop(0.55, t.mid);
      grad.addColorStop(1, t.lo);
      c.fillStyle = grad;
      c.beginPath();
      c.moveTo(cx, t.apexY);
      c.lineTo(cx + wd / 2, bot);
      for (k = sp - 1; k >= 0; k--) {
        var x0 = cx - wd / 2 + k * step;
        var x1 = x0 + step;
        c.lineTo((x0 + x1) / 2, bot - t.h * (0.14 + rng() * 0.06));
        c.lineTo(x0, bot + (rng() - 0.5) * t.h * 0.06);
      }
      c.closePath();
      c.fill();

      c.save();
      c.clip();
      var cnt = 34 + Math.round(t.w / (H * 0.012));
      for (j = 0; j < cnt; j++) {
        var py = t.apexY + (0.18 + rng() * 0.86) * t.h;
        var frac = (py - t.apexY) / t.h;
        var halfW = (wd / 2) * Math.min(1, frac * 1.02);
        var px = cx + (rng() * 2 - 1) * halfW;
        var len = H * (0.008 + rng() * 0.013);
        var dir = (px < cx ? -1 : 1) * (0.55 + rng() * 0.65);
        c.strokeStyle = rng() < 0.46
          ? 'rgba(105,215,155,' + (0.08 + rng() * 0.15).toFixed(3) + ')'
          : 'rgba(6,36,28,' + (0.14 + rng() * 0.2).toFixed(3) + ')';
        c.lineWidth = Math.max(0.8, H * 0.0024);
        c.beginPath();
        c.moveTo(px, py);
        c.lineTo(px + Math.sin(dir) * len, py + Math.cos(dir) * len * 0.8);
        c.stroke();
      }
      var flecks = 5 + Math.round(t.w / (H * 0.09));
      for (j = 0; j < flecks; j++) {
        var side = rng() < 0.5 ? -1 : 1;
        var f2 = 0.2 + rng() * 0.62;
        var sx = cx + side * (wd / 2) * f2 * (0.5 + rng() * 0.4);
        var sy = t.apexY + (Math.abs(sx - cx) / (wd / 2)) * t.h * 0.82 + rng() * t.h * 0.1;
        c.fillStyle = 'rgba(215,233,255,' + (0.22 + rng() * 0.34).toFixed(3) + ')';
        c.beginPath();
        c.arc(sx, sy, Math.max(0.7, H * 0.0028 * (0.6 + rng())), 0, 6.283);
        c.fill();
      }
      c.restore();

      c.strokeStyle = 'rgba(160,235,190,0.20)';
      c.lineWidth = Math.max(1, H * 0.0026);
      c.beginPath();
      c.moveTo(cx - 1, t.apexY + 2);
      c.lineTo(cx - wd / 2, bot);
      c.stroke();
    }

    for (i = 0; i < sceneData.ornaments.length; i++) drawBauble(c, sceneData.ornaments[i]);

    var ts = L.topStar;
    var sg = c.createLinearGradient(0, ts.y - ts.r, 0, ts.y + ts.r);
    sg.addColorStop(0, '#fffbe0'); sg.addColorStop(0.45, '#ffdf7a'); sg.addColorStop(1, '#f2a11f');
    c.save();
    starPath(c, ts.x, ts.y, ts.r, ts.r * 0.42, 5, 0);
    c.fillStyle = sg; c.fill();
    c.strokeStyle = 'rgba(255,246,205,0.8)';
    c.lineWidth = Math.max(1, H * 0.0028);
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.55)';
    c.beginPath(); c.arc(ts.x - ts.r * 0.08, ts.y - ts.r * 0.18, ts.r * 0.18, 0, 6.283); c.fill();
    c.restore();
  }

  /* ── 선물 상자 ── */
  function drawBow(c, x, y, s, pal) {
    c.save();
    c.lineCap = 'round';
    c.strokeStyle = pal.ribbon;
    c.lineWidth = Math.max(2, s * 0.20);
    c.beginPath(); c.ellipse(x - s * 0.42, y - s * 0.22, s * 0.42, s * 0.26, -0.5, 0, 6.283); c.stroke();
    c.beginPath(); c.ellipse(x + s * 0.42, y - s * 0.22, s * 0.42, s * 0.26, 0.5, 0, 6.283); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.35)';
    c.lineWidth = Math.max(1, s * 0.06);
    c.beginPath(); c.ellipse(x - s * 0.42, y - s * 0.28, s * 0.30, s * 0.14, -0.5, Math.PI * 1.05, Math.PI * 1.9); c.stroke();
    c.beginPath(); c.ellipse(x + s * 0.42, y - s * 0.28, s * 0.30, s * 0.14, 0.5, Math.PI * 1.1, Math.PI * 1.95); c.stroke();
    c.fillStyle = pal.ribbonDark;
    c.beginPath(); c.arc(x, y - s * 0.06, s * 0.18, 0, 6.283); c.fill();
    c.fillStyle = pal.ribbon;
    c.beginPath(); c.arc(x - s * 0.03, y - s * 0.10, s * 0.14, 0, 6.283); c.fill();
    c.restore();
  }

  function drawGift(c, g, pal, opts) {
    opts = opts || {};
    var H = layout.H;
    var x = g.x, w = g.w, d = g.depth, b = g.bottom, bh = g.bodyH, lh = g.lidH;
    var bx0 = x - w / 2, bx1 = x + w / 2;
    var bodyTop = b - bh;
    var lidW = w + w * 0.06, lx0 = x - lidW / 2, lx1 = x + lidW / 2;
    var lidTop = bodyTop - lh * 0.78;
    var lidBot = bodyTop + lh * 0.22;

    // 그림자
    c.save();
    c.fillStyle = 'rgba(2,6,18,0.45)';
    c.beginPath(); c.ellipse(x + d * 0.4, b + H * 0.006, w * 0.62, H * 0.018, 0, 0, 6.283); c.fill();
    c.restore();

    // 몸통 앞면
    var gf = c.createLinearGradient(bx0, bodyTop, bx1, b);
    gf.addColorStop(0, pal.face1); gf.addColorStop(1, pal.face2);
    c.fillStyle = gf; c.fillRect(bx0, bodyTop, w, bh);
    // 몸통 오른쪽 옆면
    c.fillStyle = pal.side;
    c.beginPath(); c.moveTo(bx1, bodyTop); c.lineTo(bx1 + d, bodyTop - d * 0.5); c.lineTo(bx1 + d, b - d * 0.5); c.lineTo(bx1, b); c.closePath(); c.fill();
    // 뚜껑 윗면
    c.fillStyle = pal.lid1;
    c.beginPath(); c.moveTo(lx0, lidTop); c.lineTo(lx0 + d, lidTop - d * 0.5); c.lineTo(lx1 + d, lidTop - d * 0.5); c.lineTo(lx1, lidTop); c.closePath(); c.fill();
    // 뚜껑 옆면
    c.fillStyle = pal.lid2;
    c.beginPath(); c.moveTo(lx1, lidTop); c.lineTo(lx1 + d, lidTop - d * 0.5); c.lineTo(lx1 + d, lidBot - d * 0.5); c.lineTo(lx1, lidBot); c.closePath(); c.fill();
    // 뚜껑 앞면
    var gl = c.createLinearGradient(0, lidTop, 0, lidBot);
    gl.addColorStop(0, pal.lid1); gl.addColorStop(1, pal.lid2);
    c.fillStyle = gl; c.fillRect(lx0, lidTop, lidW, lidBot - lidTop);

    // 세로 리본
    var rw = w * 0.24;
    c.fillStyle = pal.ribbon; c.fillRect(x - rw / 2, lidTop, rw, b - lidTop);
    c.fillStyle = 'rgba(255,255,255,0.22)'; c.fillRect(x - rw / 2, lidTop, rw * 0.28, b - lidTop);
    // 뚜껑 윗면 리본
    c.fillStyle = pal.ribbon;
    c.beginPath(); c.moveTo(x - rw / 2, lidTop); c.lineTo(x - rw / 2 + d, lidTop - d * 0.5); c.lineTo(x + rw / 2 + d, lidTop - d * 0.5); c.lineTo(x + rw / 2, lidTop); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(0,0,0,0.15)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(x - rw / 2, lidTop); c.lineTo(x - rw / 2, b); c.stroke();
    // 뚜껑 아래 그림자
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(lx0, lidBot, lidW, Math.max(1, H * 0.004));

    if (opts.stars) {
      // 뚜껑 금색 테두리 + 작은 별 장식
      c.fillStyle = pal.ribbon;
      c.fillRect(lx0, lidTop + lh * 0.10, lidW, Math.max(1.5, lh * 0.10));
      c.fillRect(lx0, lidBot - lh * 0.22, lidW, Math.max(1.2, lh * 0.08));
      var sy = (lidTop + lh * 0.10 + lidBot - lh * 0.22) / 2 + (lh * 0.10) / 2;
      var starN = 6;
      for (var i = 0; i < starN; i++) {
        var sx = lx0 + (i + 0.5) * (lidW / starN);
        if (Math.abs(sx - x) < rw * 0.85) continue;
        starPath(c, sx, sy, lh * 0.19, lh * 0.075, 4, 0);
        c.fillStyle = 'rgba(255,222,120,0.9)';
        c.fill();
      }
    }

    // 리본 나비
    drawBow(c, x + d * 0.35, lidTop - d * 0.5, w * 0.30, pal);

    // 라벨 판 (빨간 상자)
    if (opts.plaque) {
      var p = layout.plaque;
      roundRectPath(c, p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, Math.min(p.w, p.h) * 0.16);
      var pg = c.createLinearGradient(0, p.y - p.h / 2, 0, p.y + p.h / 2);
      pg.addColorStop(0, '#fdf6e3'); pg.addColorStop(1, '#f0e2c0');
      c.fillStyle = pg; c.fill();
      c.strokeStyle = '#c9a052';
      c.lineWidth = Math.max(1.2, H * 0.0035);
      c.stroke();
      roundRectPath(c, p.x - p.w / 2 + p.w * 0.055, p.y - p.h / 2 + p.h * 0.085, p.w * 0.89, p.h * 0.83, Math.min(p.w, p.h) * 0.1);
      c.strokeStyle = 'rgba(201,160,82,0.5)';
      c.lineWidth = Math.max(1, H * 0.002);
      c.stroke();
    }
  }

  function drawBaseLit(c) {
    var L = layout;
    drawGround(c);
    var pines = sceneData.pines;
    for (var i = 0; i < pines.length; i++) {
      var p = pines[i];
      drawPine(c, p.x, p.baseY, p.height, p.colTop, p.colBottom, p.seed, p.detail);
    }
    if (sceneData.cabin) drawCabin(c, sceneData.cabin);
    drawMainTree(c);
    drawGift(c, L.gift.green, GIFT_PAL.green, {});
    drawGift(c, L.gift.navy, GIFT_PAL.navy, {});
    drawGift(c, L.gift.cream, GIFT_PAL.cream, {});
    drawGift(c, L.gift.red, GIFT_PAL.red, { plaque: true, stars: true });
  }

  function drawGlow(c) {
    var L = layout, H = L.H, cx = L.cx, baseY = L.baseY;
    var i;
    drawSoftEllipse(c, cx, baseY - H * 0.28, H * 0.72, H * 0.62, '255,176,88', 0.10);
    drawSoftEllipse(c, cx + H * 0.02, baseY + H * 0.06, H * 0.62, H * 0.15, '255,198,120', 0.28);
    drawSoftEllipse(c, cx + H * 0.02, baseY + H * 0.055, H * 0.34, H * 0.085, '255,214,140', 0.22);

    var ts = L.topStar;
    drawSoftEllipse(c, ts.x, ts.y, ts.r * 2.3, ts.r * 2.3, '255,232,168', 0.55);
    drawSoftEllipse(c, ts.x, ts.y, ts.r * 4.6, ts.r * 4.6, '255,204,110', 0.16);

    c.save();
    c.globalCompositeOperation = 'lighter';
    var rayLen = ts.r * 3.2, rayW = ts.r * 0.22;
    var rg = c.createLinearGradient(ts.x - rayLen, ts.y, ts.x + rayLen, ts.y);
    rg.addColorStop(0, 'rgba(255,230,160,0)'); rg.addColorStop(0.5, 'rgba(255,244,205,0.7)'); rg.addColorStop(1, 'rgba(255,230,160,0)');
    c.fillStyle = rg;
    c.beginPath(); c.moveTo(ts.x - rayLen, ts.y); c.lineTo(ts.x, ts.y - rayW); c.lineTo(ts.x + rayLen, ts.y); c.lineTo(ts.x, ts.y + rayW); c.closePath(); c.fill();
    var vg = c.createLinearGradient(ts.x, ts.y - rayLen * 1.15, ts.x, ts.y + rayLen * 1.15);
    vg.addColorStop(0, 'rgba(255,230,160,0)'); vg.addColorStop(0.5, 'rgba(255,244,205,0.7)'); vg.addColorStop(1, 'rgba(255,230,160,0)');
    c.fillStyle = vg;
    c.beginPath(); c.moveTo(ts.x, ts.y - rayLen * 1.15); c.lineTo(ts.x + rayW, ts.y); c.lineTo(ts.x, ts.y + rayLen * 1.15); c.lineTo(ts.x - rayW, ts.y); c.closePath(); c.fill();
    c.restore();

    if (sceneData.cabin && sceneData.cabin.wins) {
      var spw = getGlow('#ffd98a');
      for (i = 0; i < sceneData.cabin.wins.length; i++) {
        var wv = sceneData.cabin.wins[i];
        c.globalAlpha = 0.55;
        c.drawImage(spw, wv.x - wv.r, wv.y - wv.r, wv.r * 2, wv.r * 2);
      }
      c.globalAlpha = 1;
    }

    var bulbs = sceneData.bulbs;
    for (i = 0; i < bulbs.length; i++) {
      var b = bulbs[i];
      var sp = getGlow(b.color);
      var rad = b.r * 5.4;
      c.globalAlpha = 0.55 * b.depthF;
      c.drawImage(sp, b.x - rad, b.y - rad, rad * 2, rad * 2);
      c.globalAlpha = 1;
      c.fillStyle = 'rgba(255,255,255,0.82)';
      c.beginPath(); c.arc(b.x, b.y, b.r * 0.5, 0, 6.283); c.fill();
    }
    var orns = sceneData.ornaments;
    for (i = 0; i < orns.length; i++) {
      var o = orns[i];
      var osp = getGlow(o.pal.glow);
      var orad = o.r * 2.0;
      c.globalAlpha = 0.26;
      c.drawImage(osp, o.x - orad, o.y - orad, orad * 2, orad * 2);
      c.globalAlpha = 1;
    }
  }

  /* ── 오로라 (저해상도 레이어를 키워서 부드럽게) ── */
  function makeAurora(seed) {
    var aw = 300, ah = 170;
    var cv = document.createElement('canvas'); cv.width = aw; cv.height = ah;
    var x = cv.getContext('2d');
    var r = mulberry32(seed * 971 + 5);
    var cols = seed === 1
      ? ['#2be3a6', '#28c9c0', '#3fd68a', '#5f7dff']
      : ['#44d8b8', '#7e5cff', '#b06bff', '#2fd0b0'];
    var bands = seed === 1
      ? [[0.10, 0.36], [0.50, 0.22], [0.86, 0.30]]
      : [[0.28, 0.26], [0.72, 0.32]];
    for (var b = 0; b < bands.length; b++) {
      var bx = bands[b][0] * aw, bw = bands[b][1] * aw;
      var col = cols[b % cols.length];
      var rays = 46;
      for (var i = 0; i < rays; i++) {
        var fx = (i + r()) / rays;
        var px = bx - bw / 2 + fx * bw;
        var top = ah * (0.05 + 0.20 * Math.abs(Math.sin(fx * Math.PI)) + r() * 0.12);
        var wRay = (bw / rays) * (1.1 + r() * 1.4);
        var g = x.createLinearGradient(0, top, 0, ah * 0.86);
        var a = 0.35 + 0.4 * Math.sin(fx * Math.PI) * (0.6 + 0.4 * r());
        g.addColorStop(0, hexA(col, 0));
        g.addColorStop(0.25, hexA(col, a * 0.55));
        g.addColorStop(0.72, hexA(col, a));
        g.addColorStop(1, hexA(col, 0));
        x.fillStyle = g;
        x.fillRect(px - wRay / 2, top, wRay, ah * 0.86 - top);
      }
      var g2 = x.createLinearGradient(0, ah * 0.12, 0, ah * 0.85);
      g2.addColorStop(0, hexA(col, 0));
      g2.addColorStop(0.5, hexA(col, 0.22));
      g2.addColorStop(1, hexA(col, 0));
      x.fillStyle = g2;
      x.fillRect(bx - bw * 0.18, ah * 0.12, bw * 0.36, ah * 0.73);
    }
    return cv;
  }

  function makeLayer() {
    var cv = document.createElement('canvas');
    cv.width = canvas.width; cv.height = canvas.height;
    var x = cv.getContext('2d');
    x.setTransform(layout.dpr, 0, 0, layout.dpr, 0, 0);
    return { canvas: cv, ctx: x };
  }

  function prerender() {
    buildSceneData();
    layout.topStar = { x: layout.cx, y: layout.baseY - layout.H + layout.H * 0.006, r: layout.H * 0.072 };
    var pw = canvas.width, ph = canvas.height, dpr = layout.dpr;
    var base = makeLayer();
    drawBaseLit(base.ctx);
    var glow = makeLayer();
    drawGlow(glow.ctx);

    // 불 켜진 장면 = 기본 장면 + 빛 레이어(screen)
    var lit = makeLayer();
    lit.ctx.save();
    lit.ctx.setTransform(1, 0, 0, 1, 0, 0);
    lit.ctx.drawImage(base.canvas, 0, 0);
    lit.ctx.globalCompositeOperation = 'screen';
    lit.ctx.drawImage(glow.canvas, 0, 0);
    lit.ctx.restore();
    off.sceneLit = lit;

    // 꺼진 장면 = 기본 장면을 밤빛으로 살짝 가라앉히고 빛은 아주 은은하게
    var dark = makeLayer();
    dark.ctx.save();
    dark.ctx.setTransform(1, 0, 0, 1, 0, 0);
    dark.ctx.drawImage(base.canvas, 0, 0);
    dark.ctx.globalCompositeOperation = 'source-atop';
    dark.ctx.fillStyle = 'rgba(4, 10, 30, 0.50)';
    dark.ctx.fillRect(0, 0, pw, ph);
    dark.ctx.fillStyle = 'rgba(30, 60, 120, 0.26)';
    dark.ctx.fillRect(0, 0, pw, ph);
    dark.ctx.globalCompositeOperation = 'screen';
    dark.ctx.globalAlpha = 0.10;
    dark.ctx.drawImage(glow.canvas, 0, 0);
    dark.ctx.globalAlpha = 1;
    drawSoftEllipse(dark.ctx, layout.topStar.x, layout.topStar.y, layout.topStar.r * 1.9, layout.topStar.r * 1.9, '255,210,120', 0.5);
    dark.ctx.restore();
    off.sceneDark = dark;

    off.bg = makeLayer();
    skyGrad = off.bg.ctx.createLinearGradient(0, 0, 0, layout.horizon * 1.05);
    skyGrad.addColorStop(0, '#030816');
    skyGrad.addColorStop(0.35, '#06142f');
    skyGrad.addColorStop(0.68, '#0b2550');
    skyGrad.addColorStop(0.92, '#16407a');
    skyGrad.addColorStop(1, '#1c4c86');
    off.auroraA = makeAurora(1);
    off.auroraB = makeAurora(2);
    // 하늘 + 오로라 정적 레이어
    var sky = makeLayer();
    sky.ctx.fillStyle = skyGrad;
    sky.ctx.fillRect(0, 0, layout.w, layout.h);
    drawAurora(sky.ctx, 0);
    off.sky = sky;
    bgReady = false;
    lastBgAt = -10;
    lastLightDrawn = -1;
    void dpr;
  }

  /* ───────────────────────────── 눈 & 불꽃 파티클 ───────────────────────────── */
  var flakes = [];
  var particles = [];
  var rings = [];

  function initSnow() {
    var w = layout.w, h = layout.h;
    var count = Math.round(clamp((w * h) / 15000, 40, 108) * (REDUCED ? 0.55 : 1));
    flakes = [];
    for (var i = 0; i < count; i++) {
      var d = 0.35 + Math.random() * 0.65;
      flakes.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: (0.9 + d * 2.6),
        d: d,
        vy: 18 + d * 46,
        vx: (Math.random() - 0.5) * 10,
        drift: 6 + Math.random() * 16,
        ph: Math.random() * 6.283,
        sp: 0.5 + Math.random() * 1.2,
        a: 0.3 + d * 0.55
      });
    }
  }
  function updateSnow(dt) {
    var w = layout.w, h = layout.h;
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.vy * dt;
      f.x += (f.vx + Math.sin(time * 0.7 * f.sp + f.ph) * f.drift) * dt;
      if (f.y > h + 8) { f.y = -8; f.x = Math.random() * w; }
      if (f.x < -12) f.x = w + 10;
      if (f.x > w + 12) f.x = -10;
    }
  }
  function drawSnow() {
    var sp = getSnowSprite();
    var i, f;
    for (i = 0; i < flakes.length; i++) {
      f = flakes[i];
      var tw = 0.75 + 0.25 * Math.sin(time * 1.3 * f.sp + f.ph);
      ctx.globalAlpha = 1;
      if (f.r < 1.7) {
        ctx.fillStyle = 'rgba(240,247,255,' + (f.a * tw).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.r, 0, 6.283);
        ctx.fill();
      } else {
        ctx.globalAlpha = f.a * tw;
        var rr = f.r * 2.0;
        ctx.drawImage(sp, f.x - rr, f.y - rr, rr * 2, rr * 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  function spawnBurst(x, y, count, power) {
    var pal = ['#ffe9a8', '#ffd35c', '#ffffff', '#ff9a9a', '#7df0d0', '#8ab4ff', '#ff9bd8'];
    var scale = layout.H / 480;
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2;
      var spd = (60 + Math.pow(Math.random(), 0.6) * 380) * power * scale;
      var tr = Math.random();
      var type = tr < 0.5 ? 0 : (tr < 0.78 ? 1 : 2);
      particles.push({
        x: x, y: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20 * scale,
        life: 0,
        max: 1.0 + Math.random() * 1.5,
        size: (1.6 + Math.random() * 3.2) * (type === 1 ? 1.6 : 1) * Math.max(0.8, scale),
        color: pal[(Math.random() * pal.length) | 0],
        type: type,
        rot: Math.random() * 6.283,
        vr: (Math.random() - 0.5) * 5,
        grav: 150 + Math.random() * 140
      });
    }
    if (particles.length > 700) particles.splice(0, particles.length - 700);
  }
  function addRing(x, y, r0) {
    rings.push({ x: x, y: y, age: 0, life: 0.9, r0: r0 || 8, r1: (r0 || 8) + layout.H * 0.26, color: '255,235,170' });
  }
  function updateBurst(dt) {
    var i;
    for (i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life += dt;
      if (p.life >= p.max) { particles.splice(i, 1); continue; }
      var drag = Math.exp(-1.7 * dt);
      p.vx *= drag;
      p.vy = p.vy * drag + p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    for (i = rings.length - 1; i >= 0; i--) {
      rings[i].age += dt;
      if (rings[i].age >= rings[i].life) rings.splice(i, 1);
    }
  }
  function drawBurst() {
    if (!particles.length && !rings.length) return;
    var i;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < rings.length; i++) {
      var r = rings[i];
      var k = r.age / r.life;
      ctx.globalAlpha = (1 - k) * 0.75;
      ctx.strokeStyle = 'rgba(' + r.color + ',1)';
      ctx.lineWidth = Math.max(1, (1 - k) * 3.5);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - k, 2.2)), 0, 6.283);
      ctx.stroke();
    }
    for (i = 0; i < particles.length; i++) {
      var p = particles[i];
      var f = p.life / p.max;
      var a = Math.pow(1 - f, 1.25);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      if (p.type === 0) {
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * (0.6 + 0.4 * a), 0, 6.283); ctx.fill();
      } else if (p.type === 1) {
        starPath(ctx, p.x, p.y, p.size * 1.7, p.size * 0.5, 4, p.rot);
        ctx.fill();
      } else {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(0.8, p.size * 0.34);
        ctx.lineCap = 'round';
        for (var s = 0; s < 3; s++) {
          var wa = p.rot + s * Math.PI / 3;
          var c0 = Math.cos(wa), s0 = Math.sin(wa);
          ctx.beginPath();
          ctx.moveTo(p.x - c0 * p.size * 1.5, p.y - s0 * p.size * 1.5);
          ctx.lineTo(p.x + c0 * p.size * 1.5, p.y + s0 * p.size * 1.5);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  /* ───────────────────────────── 프레임 그리기 ───────────────────────────── */
  function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }

  function drawAurora(c, t) {
    var L = layout, w = L.w, hor = L.horizon;
    c.save();
    c.globalCompositeOperation = 'screen';
    var ax = Math.sin(t * 0.11) * w * 0.012;
    c.globalAlpha = 0.52;
    c.drawImage(off.auroraA, ax, 0, w, hor * 1.08);
    c.globalAlpha = 0.36;
    c.drawImage(off.auroraB, -ax * 1.5 + w * 0.015, 0, w, hor * 1.03);
    c.restore();
  }

  function drawStars(c, t) {
    var i;
    var stars = sceneData.stars;
    for (i = 0; i < stars.length; i++) {
      var s = stars[i];
      var a = s.a * (0.55 + 0.45 * Math.sin(t * s.sp + s.ph));
      c.fillStyle = 'rgba(222,236,255,' + a.toFixed(3) + ')';
      c.beginPath(); c.arc(s.x, s.y, s.r, 0, 6.283); c.fill();
    }
    var hs = sceneData.heroStars;
    for (i = 0; i < hs.length; i++) {
      var h = hs[i];
      var ha = 0.45 + 0.55 * Math.sin(t * h.sp + h.ph);
      if (ha < 0.06) ha = 0.06;
      c.save();
      c.globalAlpha = ha;
      c.fillStyle = h.color;
      starPath(c, h.x, h.y, h.r * (0.8 + 0.2 * ha), h.r * 0.22, 4, 0);
      c.fill();
      c.restore();
    }
  }

  function drawTwinkles(t, L2) {
    var L = layout, H = L.H;
    var ts = L.topStar;
    var pulse = 0.5 + 0.5 * Math.sin(t * 2.1);
    var R = ts.r * (2.9 + 0.4 * pulse);
    var a = (0.26 + 0.34 * L2) * (0.75 + 0.25 * pulse);
    var g = ctx.createRadialGradient(ts.x, ts.y, 0, ts.x, ts.y, R);
    g.addColorStop(0, 'rgba(255,240,190,' + a.toFixed(3) + ')');
    g.addColorStop(0.45, 'rgba(255,210,120,' + (a * 0.45).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,200,110,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(ts.x, ts.y, R, 0, 6.283); ctx.fill();

    if (L2 > 0.02) {
      ctx.save();
      ctx.globalAlpha = clamp(L2 * (0.45 + 0.25 * Math.sin(t * 2.7)), 0, 1);
      var rayLen = ts.r * (3.8 + 0.4 * Math.sin(t * 1.9));
      var rayW = ts.r * 0.18;
      var rg = ctx.createLinearGradient(ts.x - rayLen, ts.y, ts.x + rayLen, ts.y);
      rg.addColorStop(0, 'rgba(255,235,175,0)'); rg.addColorStop(0.5, 'rgba(250,246,215,0.9)'); rg.addColorStop(1, 'rgba(255,235,175,0)');
      ctx.fillStyle = rg;
      ctx.beginPath(); ctx.moveTo(ts.x - rayLen, ts.y); ctx.lineTo(ts.x, ts.y - rayW); ctx.lineTo(ts.x + rayLen, ts.y); ctx.lineTo(ts.x, ts.y + rayW); ctx.closePath(); ctx.fill();
      var vg = ctx.createLinearGradient(ts.x, ts.y - rayLen * 1.1, ts.x, ts.y + rayLen * 1.1);
      vg.addColorStop(0, 'rgba(255,235,175,0)'); vg.addColorStop(0.5, 'rgba(250,246,215,0.9)'); vg.addColorStop(1, 'rgba(255,235,175,0)');
      ctx.fillStyle = vg;
      ctx.beginPath(); ctx.moveTo(ts.x, ts.y - rayLen * 1.1); ctx.lineTo(ts.x + rayW, ts.y); ctx.lineTo(ts.x, ts.y + rayLen * 1.1); ctx.lineTo(ts.x - rayW, ts.y); ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var bulbs = sceneData.bulbs;
    var i;
    for (i = 0; i < bulbs.length; i++) {
      if (i % 3 !== 0) continue;
      var b = bulbs[i];
      var fl = 0.5 + 0.5 * Math.sin(t * b.sp + b.ph);
      var alpha = b.depthF * (0.18 + 0.82 * L2) * (0.3 + 0.65 * fl * fl);
      if (alpha < 0.03) continue;
      ctx.globalAlpha = Math.min(1, alpha);
      var sp = getGlow(b.color);
      var rad = b.r * (4.8 + 2.2 * fl);
      ctx.drawImage(sp, b.x - rad, b.y - rad, rad * 2, rad * 2);
    }
    var orns = sceneData.ornaments;
    for (i = 0; i < orns.length; i++) {
      if (i % 3 !== 0) continue;
      var o = orns[i];
      var g2 = Math.sin(t * 1.4 + o.ph);
      if (g2 < 0.55) continue;
      ctx.globalAlpha = L2 * (g2 - 0.55) * 1.4;
      var osp = getGlow(o.pal.glow);
      var orad = o.r * 2.0;
      ctx.drawImage(osp, o.x - orad, o.y - orad, orad * 2, orad * 2);
    }
    ctx.restore();
  }

  /* 캐시용 배경 프레임: 하늘+오로라 + (꺼짐/켜짐) 장면 */
  function renderBgFrame(t) {
    var L = layout, w = L.w, h = L.h;
    var c = off.bg.ctx;
    c.setTransform(L.dpr, 0, 0, L.dpr, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.drawImage(off.sky.canvas, 0, 0, w, h);
    c.drawImage(off.sceneDark.canvas, 0, 0, w, h);
    var L2 = easeOutCubic(clamp(state.light, 0, 1));
    if (L2 > 0.001) {
      c.globalAlpha = L2;
      c.drawImage(off.sceneLit.canvas, 0, 0, w, h);
      c.globalAlpha = 1;
    }
    bgReady = true;
    lastBgAt = t;
    lastLightDrawn = state.light;
  }

  function drawFrame(t, dt) {
    var L = layout, w = L.w, h = L.h;
    var dpr = L.dpr;
    var L2 = easeOutCubic(clamp(state.light, 0, 1));
    var needsBg = !bgReady || state.light !== lastLightDrawn || Math.abs(state.light - state.lightTarget) > 0.0005;
    if (needsBg) renderBgFrame(t);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(off.bg.canvas, 0, 0, w, h);

    // 반짝이는 별 (작은 점이라 매 프레임 그려도 가벼움)
    drawStars(ctx, t);
    // 반짝임
    drawTwinkles(t, L2);

    // 눈 & 불꽃
    drawSnow();
    drawBurst();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!lastT) lastT = now;
    var dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;

    if (state.light < state.lightTarget) state.light = Math.min(state.lightTarget, state.light + dt * 0.95);
    else if (state.light > state.lightTarget) state.light = Math.max(state.lightTarget, state.light - dt * 0.95);

    if (!layout.H) return;
    updateSnow(dt);
    updateBurst(dt);
    drawFrame(time, dt);
  }

  /* ───────────────────────────── 레이아웃 / 리사이즈 ───────────────────────────── */
  function positionDom() {
    var L = layout;
    if (!L.H) return;
    els.starBtn.style.left = L.star.x + 'px';
    els.starBtn.style.top = L.star.y + 'px';
    els.starBtn.style.width = L.star.size + 'px';
    els.starBtn.style.height = L.star.size + 'px';
    els.hint.style.left = L.hint.x + 'px';
    els.hint.style.top = L.hint.y + 'px';
    els.hint.style.fontSize = clamp(L.H * 0.042, 15, 21) + 'px';
    els.giftLabel.style.left = L.plaque.x + 'px';
    els.giftLabel.style.top = L.plaque.y + 'px';
    els.giftLabel.style.width = L.plaque.w + 'px';
    els.giftLabel.style.height = L.plaque.h + 'px';
    els.giftTitle.style.fontSize = clamp(L.H * 0.0245, 9.5, 15) + 'px';
    fitAll();
  }

  function resize() {
    var w = els.scene.clientWidth, h = els.scene.clientHeight;
    if (!w || !h) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (w > 1200) dpr = Math.min(dpr, 1.5);
    var L = computeLayout(w, h);
    L.dpr = dpr;
    layout = L;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = w + 'px';
    canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    prerender();
    initSnow();
    positionDom();
  }

  /* ───────────────────────────── 열기 / 불꽃 ───────────────────────────── */
  function doBurstWaves(small) {
    var L = layout;
    if (!L.H) return;
    if (small) {
      spawnBurst(L.star.x, L.star.y, 44, 0.7);
      addRing(L.star.x, L.star.y, 6);
      return;
    }
    var k = REDUCED ? 0.45 : 1;
    spawnBurst(L.star.x, L.star.y, Math.round(120 * k), 1);
    addRing(L.star.x, L.star.y, 8);
    setTimeout(function () {
      spawnBurst(L.cx, L.topStar.y, Math.round(84 * k), 0.9);
      addRing(L.cx, L.topStar.y, L.H * 0.08);
    }, 240);
    setTimeout(function () {
      spawnBurst(L.cx - L.H * 0.34, L.baseY - L.H * 0.30, Math.round(52 * k), 0.75);
      spawnBurst(L.cx + L.H * 0.36, L.baseY - L.H * 0.36, Math.round(52 * k), 0.75);
    }, 520);
  }

  function openCard() {
    if (!state.opened) {
      state.opened = true;
      document.body.classList.add('opened');
      state.lightTarget = 1;
      els.message.setAttribute('aria-hidden', 'false');
      els.starBtn.setAttribute('aria-label', '별을 다시 눌러 반짝이게 하기');
      doBurstWaves(false);
      playJingle();
      setTimeout(function () {
        els.shareCue.classList.add('show');
        syncCue();
      }, 1500);
      try { els.msgTitle.focus({ preventScroll: true }); } catch (e) {}
    } else {
      doBurstWaves(true);
      playSparkle();
    }
  }

  /* ───────────────────────────── 공유 / 토스트 ───────────────────────────── */
  var toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.classList.remove('show'); }, 2400);
  }
  function fallbackCopy(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.top = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, text.length);
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }
  function copyText(text) {
    return new Promise(function (resolve) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(
          function () { resolve(true); },
          function () { resolve(fallbackCopy(text)); }
        );
      } else {
        resolve(fallbackCopy(text));
      }
    });
  }
  function syncCue() {
    if (!els.shareCue.classList.contains('show')) return;
    var top = els.shareSection.getBoundingClientRect().top;
    if (top < window.innerHeight * 0.8) els.shareCue.classList.add('hidden-by-scroll');
    else els.shareCue.classList.remove('hidden-by-scroll');
  }

  /* ───────────────────────────── 이벤트 연결 ───────────────────────────── */
  els.starBtn.addEventListener('click', openCard);

  els.soundBtn.addEventListener('click', function () {
    state.soundOn = !state.soundOn;
    saveSoundPref();
    updateSoundUI();
    if (state.soundOn) { ensureAudio(); bell(880, 0, 0.5, 0.07); bell(1174.7, 0.07, 0.5, 0.05); }
  });

  els.shareForm.addEventListener('submit', function (ev) {
    ev.preventDefault();
    var name = cleanName(els.nameInput.value);
    if (!name) {
      els.nameInput.classList.remove('shake');
      void els.nameInput.offsetWidth;
      els.nameInput.classList.add('shake');
      try { els.nameInput.focus(); } catch (e) {}
      showToast('이름을 입력해 주세요 🙂');
      return;
    }
    try { history.replaceState(null, '', shareUrlFor(name)); } catch (e) {}
    applyName(name, { flash: true });
    els.linkBox.classList.remove('pulse');
    void els.linkBox.offsetWidth;
    els.linkBox.classList.add('pulse');
    showToast(name + ' 님 이름으로 카드를 만들었어요 🎄');
    playDing(1174.7, 0.08);
    if (layout.H) spawnBurst(layout.cx, layout.topStar.y, 28, 0.55);
    try { els.nameInput.blur(); } catch (e2) {}
  });

  els.nameInput.addEventListener('input', function () {
    els.nameInput.classList.remove('shake');
  });

  els.copyBtn.addEventListener('click', function () {
    copyText(els.shareLink.value).then(function (ok) {
      if (ok) {
        showToast('링크가 복사되었어요! 💌');
        playDing(1318.5, 0.07);
      } else {
        showToast('링크를 길게 눌러 직접 복사해 주세요');
        try { els.shareLink.focus(); els.shareLink.select(); } catch (e) {}
      }
    });
  });

  els.shareBtn.addEventListener('click', function () {
    var url = els.shareLink.value;
    var payload = {
      title: '크리스마스 깜짝 선물이 도착했어요 🎄',
      text: '메리 크리스마스~♡ 행복한 성탄절 되세요. from ' + state.name,
      url: url
    };
    if (navigator.share) {
      try {
        navigator.share(payload).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          copyText(url).then(function (ok) {
            showToast(ok ? '링크를 복사했어요! 💌' : '링크를 길게 눌러 직접 복사해 주세요');
          });
        });
      } catch (e) {
        copyText(url).then(function (ok) {
          showToast(ok ? '링크를 복사했어요! 💌' : '링크를 길게 눌러 직접 복사해 주세요');
        });
      }
    } else {
      copyText(url).then(function (ok) {
        showToast(ok ? '공유 기능이 없어 링크를 복사했어요! 💌' : '링크를 길게 눌러 직접 복사해 주세요');
      });
    }
  });

  els.previewBtn.addEventListener('click', function () {
    try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
  });

  els.shareCue.addEventListener('click', function () {
    try { els.shareSection.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch (e) { els.shareSection.scrollIntoView(); }
  });

  window.addEventListener('scroll', syncCue, { passive: true });
  window.addEventListener('resize', debounce(resize, 140));
  window.addEventListener('orientationchange', function () { setTimeout(resize, 260); });

  window.addEventListener('hashchange', function () {
    var n = nameFromUrl();
    if (n !== state.name) applyName(n);
  });

  /* ───────────────────────────── 시작 ───────────────────────────── */
  function init() {
    loadSoundPref();
    updateSoundUI();
    applyName(nameFromUrl());
    resize();
    if (window.ResizeObserver) {
      try {
        var ro = new ResizeObserver(debounce(function () { resize(); }, 140));
        ro.observe(els.scene);
      } catch (e) {}
    }
    requestAnimationFrame(frame);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

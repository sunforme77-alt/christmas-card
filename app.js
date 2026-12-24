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
  function hexRgbStr(hex) {
    var c = hexToRgb(hex);
    return c[0] + ',' + c[1] + ',' + c[2];
  }

  var REDUCED = false;
  try { REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}

  /* ───────────────────────────── state ───────────────────────────── */
  var state = { name: DEFAULT_NAME, opened: false, light: 0, lightTarget: 0, soundOn: true, boost: 0, flash: 0 };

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
    soundBtn: $('soundBtn'), soundIcon: $('soundIcon'), carol: $('carolAudio'),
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
  function playFireworksCrackle() {
    if (!state.soundOn) return;
    if (!ensureAudio()) return;
    // 불꽃 터지는 느낌의 낮은 울림 + 반짝이는 고음
    var low = [196.0, 174.6, 220.0, 164.8, 246.9];
    for (var i = 0; i < low.length; i++) bell(low[i], 0.12 + i * 0.235, 0.42, 0.045);
    var hi = [1318.5, 1760.0, 2093.0, 2637.0, 1975.5, 3136.0];
    for (var j = 0; j < hi.length; j++) bell(hi[j], 0.18 + j * 0.19, 0.32, 0.022);
  }
  function playDing(freq, vol) {
    if (!state.soundOn) return;
    if (!ensureAudio()) return;
    bell(freq || 1318.5, 0.0, 0.55, vol || 0.07);
  }
  function updateSoundUI() {
    els.soundBtn.setAttribute('aria-pressed', state.soundOn ? 'true' : 'false');
    els.soundBtn.setAttribute('aria-label', state.soundOn ? '음악 끄기' : '음악 켜기');
    els.soundIcon.textContent = state.soundOn ? '🔊' : '🔇';
  }

  /* ───────────────────────────── 배경 캐롤 (carol.mp3, 반복 재생) ───────────────────────────── */
  var CAROL_VOLUME = 0.62;
  var carol = { el: els.carol || null, failed: false, started: false, fadeTimer: null };

  function carolNow() {
    return (window.performance && window.performance.now) ? window.performance.now() : Date.now();
  }
  function carolFadeTo(target, ms) {
    var el = carol.el;
    if (!el) return;
    if (carol.fadeTimer) { clearInterval(carol.fadeTimer); carol.fadeTimer = null; }
    var from = el.volume;
    if (!ms || ms <= 0) {
      try { el.volume = target; } catch (e) {}
      return;
    }
    var t0 = carolNow();
    carol.fadeTimer = setInterval(function () {
      var k = Math.min(1, (carolNow() - t0) / ms);
      try { el.volume = clamp(from + (target - from) * k, 0, 1); } catch (e) {}
      if (k >= 1) { clearInterval(carol.fadeTimer); carol.fadeTimer = null; }
    }, 40);
  }
  function startCarol(isFirst) {
    var el = carol.el;
    if (!el || carol.failed) return false;
    if (!state.soundOn) return true; // 사용자가 꺼 둔 상태
    try {
      if (el.error) { carol.failed = true; return false; }
      el.loop = true;
      if (!el.paused) { carolFadeTo(CAROL_VOLUME, 400); return true; }
      try { el.volume = 0; } catch (e0) {}
      var p = el.play();
      if (p && typeof p.then === 'function') {
        p.then(function () {
          carol.started = true;
          carolFadeTo(CAROL_VOLUME, 900);
        }, function () {
          // 자동재생이 막혔을 때: 첫 열림이면 오르골 징글로 대체
          if (isFirst) playJingle();
        });
      } else {
        carol.started = true;
        carolFadeTo(CAROL_VOLUME, 900);
      }
      return true;
    } catch (e) {
      carol.failed = true;
      return false;
    }
  }
  function stopCarol() {
    var el = carol.el;
    if (!el) return;
    if (carol.fadeTimer) { clearInterval(carol.fadeTimer); carol.fadeTimer = null; }
    try { el.pause(); } catch (e) {}
  }
  function initCarol() {
    if (!carol.el) return;
    carol.el.loop = true;
    try { carol.el.volume = 0; } catch (e) {}
    carol.el.addEventListener('error', function () { carol.failed = true; });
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
  var sceneData = { stars: [], heroStars: [], constellations: [], pines: [], tiers: [], ornaments: [], bulbs: [], cabin: null };
  var off = { sceneLit: null, sceneDark: null, sceneFrame: null, sky: null, auroraA: null, auroraB: null };
  var skyGrad = null;
  var time = 0, lastT = 0;
  var sceneFrameReady = false, lastLightDrawn = -1;

  var BAUBLES = [
    { hi: '#ffcccc', mid: '#e02434', dark: '#6a0a14', glow: '#ff6b6b' },
    { hi: '#fff4c2', mid: '#f2b62e', dark: '#7a4a08', glow: '#ffd35c' },
    { hi: '#c8d8ff', mid: '#2c4fcf', dark: '#0a1550', glow: '#7aa8ff' },
    { hi: '#f0c2ff', mid: '#8a2bd0', dark: '#300a55', glow: '#c98bff' },
    { hi: '#d0fff4', mid: '#18a89a', dark: '#06403c', glow: '#5ef0d0' },
    { hi: '#fff0e2', mid: '#e8967a', dark: '#7a3a28', glow: '#ffb48f' },
    { hi: '#ffffff', mid: '#ffe2a6', dark: '#a67c3a', glow: '#ffe2a8' }
  ];
  // 웜골드 · 루비레드 · 에메랄드 · 사파이어 · 샴페인
  var BULB_COLORS = ['#ffd35c', '#ff5c74', '#3df0b0', '#5aa0ff', '#ffe9c4'];
  var STAR_COLORS = ['#ffffff', '#dbe9ff', '#fff3d0', '#ffd9e6', '#c9f5ff'];
  var GIFT_PAL = {
    plum: { face1: '#8444ae', face2: '#5a2a85', side: '#34164f', lid1: '#9a56c6', lid2: '#6b3298', ribbon: '#ffd76a', ribbonDark: '#c9932a' },
    green: { face1: '#2f8a58', face2: '#1c5c3a', side: '#12452c', lid1: '#3a9c66', lid2: '#22714a', ribbon: '#f0c050', ribbonDark: '#c08f2c' },
    cream: { face1: '#f7e7c2', face2: '#e3c793', side: '#c2a26c', lid1: '#fdf0d2', lid2: '#e9cf9f', ribbon: '#e9a23a', ribbonDark: '#b97a22' },
    navy: { face1: '#33489c', face2: '#1e2f73', side: '#141f4f', lid1: '#3f57b3', lid2: '#263a8a', ribbon: '#e8b24a', ribbonDark: '#b5862c' },
    red: { face1: '#e22f3c', face2: '#b51826', side: '#7c0f19', lid1: '#f0434f', lid2: '#c51e2b', ribbon: '#f6c64c', ribbonDark: '#c9932a' }
  };
  var FW_PALETTES = [
    ['#ffe27a', '#ffc94d', '#ffb02e', '#ff8f1a', '#fff1c2'],   // gold
    ['#ffc4a3', '#ff9bb8', '#ff7d9c', '#ff6888', '#ffd6c2'],   // rose gold
    ['#ff7b8a', '#ff4d66', '#e02444', '#c41230', '#ffb3bd'],   // ruby
    ['#7dffd0', '#3df0b0', '#18c896', '#0ea87c', '#b8ffe8'],   // emerald
    ['#ffeccb', '#ffdca8', '#f5c27a', '#e3a85a', '#fff7e6'],   // champagne
    ['#9cc4ff', '#6aa0ff', '#3f7ae6', '#2c5fd0', '#cfe2ff']    // sapphire
  ];
  var CONFETTI_COLORS = ['#ffe38a', '#ffd05a', '#ffb347', '#fff3c9', '#ff6b7a', '#5fe0a8', '#ff9bb8'];

  function computeLayout(w, h) {
    var narrow = w < 700;
    var H = Math.max(220, Math.min(h * 0.55, w * 1.10));
    var cx = w / 2;
    var baseY = Math.min(h * 0.765, h - 140);
    var L = {
      w: w, h: h, H: H, cx: cx, baseY: baseY,
      horizon: h * (narrow ? 0.725 : 0.70),
      gift: {
        plum: { x: cx - H * 0.470, bottom: baseY + H * 0.040, w: H * 0.122, bodyH: H * 0.066, lidH: H * 0.024, depth: H * 0.020 },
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
    c.beginPath(); c.moveTo(x + r, y);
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
  // 색을 하얗게 날리지 않고 색깔 그대로 빛나게 하는 글로우 (전구·불꽃용)
  var hueGlowCache = {};
  function getHueGlow(color) {
    if (hueGlowCache[color]) return hueGlowCache[color];
    var cv = document.createElement('canvas'); cv.width = 64; cv.height = 64;
    var x = cv.getContext('2d');
    var g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, hexA(color, 0.95));
    g.addColorStop(0.16, hexA(color, 0.80));
    g.addColorStop(0.42, hexA(color, 0.34));
    g.addColorStop(1, hexA(color, 0));
    x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    hueGlowCache[color] = cv;
    return cv;
  }
  var snowSprite = null;
  function getSnowSprite() {
    if (snowSprite) return snowSprite;
    var cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
    var x = cv.getContext('2d'); var g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(235,244,255,0.85)');
    g.addColorStop(1, 'rgba(220,235,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 32, 32);
    snowSprite = cv; return cv;
  }
  var crystalSprite = null;
  function getCrystalSprite() {
    if (crystalSprite) return crystalSprite;
    var s = 48, cv = document.createElement('canvas'); cv.width = s; cv.height = s;
    var x = cv.getContext('2d');
    x.translate(s / 2, s / 2);
    var g = x.createRadialGradient(0, 0, 0, 0, 0, s * 0.5);
    g.addColorStop(0, 'rgba(255,255,255,0.7)');
    g.addColorStop(0.5, 'rgba(220,238,255,0.16)');
    g.addColorStop(1, 'rgba(220,238,255,0)');
    x.fillStyle = g; x.beginPath(); x.arc(0, 0, s * 0.5, 0, 6.283); x.fill();
    x.strokeStyle = 'rgba(240,248,255,0.95)';
    x.lineCap = 'round';
    for (var k = 0; k < 6; k++) {
      x.save();
      x.rotate(k * Math.PI / 3);
      x.lineWidth = 2.2;
      x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -s * 0.44); x.stroke();
      x.lineWidth = 1.5;
      x.beginPath();
      x.moveTo(0, -s * 0.20); x.lineTo(-s * 0.10, -s * 0.29);
      x.moveTo(0, -s * 0.20); x.lineTo(s * 0.10, -s * 0.29);
      x.moveTo(0, -s * 0.32); x.lineTo(-s * 0.07, -s * 0.38);
      x.moveTo(0, -s * 0.32); x.lineTo(s * 0.07, -s * 0.38);
      x.stroke();
      x.restore();
    }
    crystalSprite = cv; return cv;
  }
  var bokehCache = {};
  function getBokehSprite(color) {
    if (bokehCache[color]) return bokehCache[color];
    var s = 96, cv = document.createElement('canvas'); cv.width = s; cv.height = s;
    var x = cv.getContext('2d');
    var g = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
    g.addColorStop(0, hexA(color, 0.58));
    g.addColorStop(0.62, hexA(color, 0.40));
    g.addColorStop(0.86, hexA(color, 0.55));
    g.addColorStop(0.95, hexA(color, 0.25));
    g.addColorStop(1, hexA(color, 0));
    x.fillStyle = g; x.beginPath(); x.arc(s / 2, s / 2, s / 2, 0, 6.283); x.fill();
    bokehCache[color] = cv; return cv;
  }

  function treeHalfAt(y) {
    var geo = layout.geo;
    if (!geo) return 0;
    var fr = (y - geo.coneTop) / geo.span;
    if (fr < 0) fr = 0;
    if (fr > 1) fr = 1;
    return geo.maxHalf * Math.pow(fr, 0.94);
  }

  /* ── 장면 데이터 (별·별자리·소나무·트리·오너먼트·전구) ── */
  function buildSceneData() {
    var L = layout, w = L.w, h = L.h, H = L.H, cx = L.cx, baseY = L.baseY;
    var hor = L.horizon;
    var r = mulberry32(20261225);
    var i, j;

    // 별
    var stars = [];
    var starCount = Math.round(clamp(w * hor / 2300, 110, 440) * (REDUCED ? 0.6 : 1));
    for (i = 0; i < starCount; i++) {
      stars.push({
        x: r() * w,
        y: Math.pow(r(), 0.85) * (hor - 10),
        r: 0.4 + Math.pow(r(), 2.3) * 1.7,
        a: 0.28 + r() * 0.62,
        sp: 0.6 + r() * 2.6,
        ph: r() * 6.283,
        col: STAR_COLORS[(r() * STAR_COLORS.length) | 0]
      });
    }
    var heroStars = [];
    var heroes = Math.round(clamp(w / 150, 8, 18));
    for (i = 0; i < heroes; i++) {
      heroStars.push({
        x: w * (0.035 + r() * 0.93),
        y: hor * (0.04 + r() * 0.62),
        r: 2.2 + r() * 4.0,
        sp: 0.9 + r() * 1.5,
        ph: r() * 6.283,
        color: r() < 0.42 ? '#ffe9b0' : (r() < 0.5 ? '#dbeaff' : '#ffd7e6')
      });
    }

    // 별자리: 반짝이는 별들을 가느다란 선으로 이은 느낌
    var constellations = [];
    var cnCount = clamp(Math.round(w / 430), 2, 4);
    for (var cIdx = 0; cIdx < cnCount; cIdx++) {
      var nCount = 4 + ((r() * 3) | 0);
      var sc = clamp(w * 0.045, 24, 66);
      var ox = w * (0.07 + cIdx * (0.86 / cnCount) + r() * 0.08);
      var oy = hor * (0.10 + r() * 0.42);
      var ang = r() * 6.283;
      var nodes = [];
      var px = ox, py = oy;
      for (j = 0; j < nCount; j++) {
        nodes.push({
          x: px, y: clamp(py, hor * 0.04, hor * 0.70),
          r: 1.3 + r() * 1.5,
          ph: r() * 6.283,
          sp: 0.9 + r() * 1.6
        });
        ang += (r() - 0.5) * 1.3;
        px += Math.cos(ang) * sc * (0.55 + r() * 0.5);
        py += Math.sin(ang) * sc * (0.45 + r() * 0.45);
        px = clamp(px, w * 0.03, w * 0.97);
      }
      var links = [];
      for (j = 0; j < nCount - 1; j++) links.push([j, j + 1]);
      if (nCount >= 5) links.push([1, 3]);
      constellations.push({ nodes: nodes, links: links, ph: r() * 6.283 });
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
      var px2 = flank[i][0] * w, phh = flank[i][1] * h;
      var big = phh > h * 0.3;
      pines.push({
        x: px2 + (r() - 0.5) * w * 0.008,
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

    // 오너먼트
    var ornaments = [];
    var ornColors = [0, 0, 1, 1, 2, 2, 3, 4, 5, 6, 0, 1, 2, 4, 5, 0];
    for (i = 0; i < 34; i++) {
      var oy = topY + H * (0.085 + r() * 0.845);
      var depthO = (oy - topY) / (H * 0.97);
      var ohalf = treeHalfAt(oy) * 0.80;
      ornaments.push({
        x: cx + (r() * 2 - 1) * ohalf,
        y: oy,
        r: H * (0.0150 + 0.0160 * depthO) * (0.85 + r() * 0.4),
        pal: BAUBLES[ornColors[(r() * ornColors.length) | 0]],
        ph: r() * 6.283,
        glint: r() < 0.42
      });
    }
    ornaments.sort(function (a, b) { return a.y - b.y; });

    // 전구 (나선형 배치, 5색이 리듬감 있게 반복)
    var bulbs = [];
    var bulbCount = Math.round(clamp(H * 0.225, 72, 130) * (REDUCED ? 0.7 : 1));
    var turns = 4.15, startPh = 0.55;
    for (i = 0; i < bulbCount; i++) {
      var t = 0.045 + (i / bulbCount) * 0.895;
      var by = geo.coneTop + t * geo.span;
      var th = t * turns * 6.283 + startPh;
      var bhalf = treeHalfAt(by) * 0.90;
      var ci = i % BULB_COLORS.length;
      bulbs.push({
        x: cx + Math.sin(th) * bhalf,
        y: by,
        r: H * (0.0064 + r() * 0.0036),
        color: BULB_COLORS[ci],
        group: ci,
        depthF: Math.cos(th) < 0 ? 0.58 : 1,
        sp: 1.6 + r() * 2.0,
        ph: r() * 6.283
      });
    }

    sceneData = { stars: stars, heroStars: heroStars, constellations: constellations, pines: pines, cabin: cabin, tiers: tiers, ornaments: ornaments, bulbs: bulbs };
  }

  /* ── 배경: 눈밭 ── */
  function drawGround(c) {
    var L = layout, w = L.w, h = L.h, hor = L.horizon;
    var g = c.createLinearGradient(0, hor - 20, 0, h);
    g.addColorStop(0, '#1e4a82');
    g.addColorStop(0.22, '#173c72');
    g.addColorStop(0.55, '#0d2757');
    g.addColorStop(1, '#071633');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(0, hor + 10);
    c.quadraticCurveTo(w * 0.2, hor - 18, w * 0.48, hor + 2);
    c.quadraticCurveTo(w * 0.78, hor + 20, w, hor - 8);
    c.lineTo(w, h); c.lineTo(0, h); c.closePath(); c.fill();

    var g2 = c.createLinearGradient(0, hor - 26, 0, hor + 34);
    g2.addColorStop(0, 'rgba(110,165,235,0)');
    g2.addColorStop(0.5, 'rgba(120,170,235,0.28)');
    g2.addColorStop(1, 'rgba(120,170,235,0)');
    c.fillStyle = g2; c.fillRect(0, hor - 26, w, 60);

    drawSoftEllipse(c, w * 0.22, hor + h * 0.085, w * 0.30, h * 0.030, '150,190,250', 0.14);
    drawSoftEllipse(c, w * 0.80, hor + h * 0.115, w * 0.30, h * 0.034, '170,190,255', 0.12);
    drawSoftEllipse(c, w * 0.78, hor + h * 0.09, w * 0.22, h * 0.028, '255,170,190', 0.07);
    drawSoftEllipse(c, L.cx, L.baseY + L.H * 0.075, L.H * 0.64, L.H * 0.075, '140,185,245', 0.11);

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
        c.strokeStyle = 'rgba(195,220,255,' + (0.10 + r() * 0.18).toFixed(3) + ')';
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
    c.strokeStyle = 'rgba(255,255,255,0.22)';
    c.lineWidth = Math.max(0.8, r * 0.08);
    c.stroke();
    // 아래쪽 반사광
    c.fillStyle = 'rgba(255,240,210,0.20)';
    c.beginPath();
    c.ellipse(o.x + r * 0.22, o.y + r * 0.42, r * 0.34, r * 0.18, 0.5, 0, 6.283);
    c.fill();
    c.fillStyle = 'rgba(255,255,255,0.80)';
    c.beginPath();
    c.ellipse(o.x - r * 0.34, o.y - r * 0.38, r * 0.24, r * 0.15, -0.6, 0, 6.283);
    c.fill();
    c.fillStyle = '#e8c168';
    c.fillRect(o.x - r * 0.20, o.y - r * 1.18, r * 0.40, r * 0.28);
    c.fillStyle = 'rgba(255,250,220,0.75)';
    c.fillRect(o.x - r * 0.20, o.y - r * 1.18, r * 0.14, r * 0.28);
  }

  /* ── 황금 가랜드(리본 장식) ── */
  function garlandSegments(strand) {
    var L = layout, H = L.H, cx = L.cx, geo = L.geo;
    if (!geo) return [];
    var turns = strand === 0 ? 2.3 : 2.05;
    var startPh = 0.85 + strand * 2.15;
    var N = 84;
    var segs = [], cur = null;
    for (var i = 0; i <= N; i++) {
      var t = 0.11 + (i / N) * 0.77;
      var y = geo.coneTop + t * geo.span;
      var th = t * turns * 6.283 + startPh;
      var front = Math.cos(th);
      if (front > 0.08) {
        var half = treeHalfAt(y) * 0.91;
        var gx = cx + Math.sin(th) * half;
        var swag = Math.sin(i * 0.95 + strand * 1.7) * H * 0.011;
        var pt = { x: gx, y: y + swag };
        if (!cur) { cur = [pt]; segs.push(cur); } else cur.push(pt);
      } else { cur = null; }
    }
    return segs;
  }
  function strokePolyline(c, seg) {
    c.beginPath();
    c.moveTo(seg[0].x, seg[0].y);
    for (var i = 1; i < seg.length; i++) c.lineTo(seg[i].x, seg[i].y);
  }
  function drawGarland(c) {
    var L = layout, H = L.H, geo = L.geo;
    if (!geo) return;
    var g = c.createLinearGradient(0, geo.coneTop, 0, geo.coneTop + geo.span);
    g.addColorStop(0, '#fff6cf'); g.addColorStop(0.35, '#ffd86a'); g.addColorStop(0.7, '#f5b53a'); g.addColorStop(1, '#d9952a');
    c.save();
    c.lineJoin = 'round'; c.lineCap = 'round';
    for (var s = 0; s < 2; s++) {
      var segs = garlandSegments(s);
      for (var k = 0; k < segs.length; k++) {
        var seg = segs[k];
        if (seg.length < 2) continue;
        // 그림자
        c.save();
        c.translate(0, Math.max(1, H * 0.004));
        c.strokeStyle = 'rgba(4,24,18,0.45)';
        c.lineWidth = Math.max(2, H * 0.0125);
        strokePolyline(c, seg); c.stroke();
        c.restore();
        // 금빛 몸통
        c.strokeStyle = g;
        c.lineWidth = Math.max(1.8, H * 0.0092);
        strokePolyline(c, seg); c.stroke();
        // 하이라이트
        c.save();
        c.translate(0, -H * 0.0026);
        c.strokeStyle = 'rgba(255,252,232,0.78)';
        c.lineWidth = Math.max(0.7, H * 0.0026);
        strokePolyline(c, seg); c.stroke();
        c.restore();
        // 반짝이 장식
        for (var i = 2; i < seg.length; i += 5) {
          var p = seg[i];
          var tw = 0.55 + 0.45 * Math.sin(i * 1.7 + s * 2.1);
          c.fillStyle = 'rgba(255,248,215,' + (0.55 + 0.35 * tw).toFixed(3) + ')';
          c.beginPath(); c.arc(p.x, p.y, Math.max(0.8, H * 0.0032), 0, 6.283); c.fill();
        }
      }
    }
    c.restore();
  }
  function drawGarlandGlow(c) {
    var H = layout.H;
    c.save();
    c.globalCompositeOperation = 'lighter';
    c.lineJoin = 'round'; c.lineCap = 'round';
    for (var s = 0; s < 2; s++) {
      var segs = garlandSegments(s);
      for (var k = 0; k < segs.length; k++) {
        var seg = segs[k];
        if (seg.length < 2) continue;
        c.strokeStyle = 'rgba(255,200,90,0.20)';
        c.lineWidth = Math.max(3, H * 0.024);
        strokePolyline(c, seg); c.stroke();
        c.strokeStyle = 'rgba(255,235,170,0.30)';
        c.lineWidth = Math.max(1.5, H * 0.010);
        strokePolyline(c, seg); c.stroke();
      }
    }
    c.restore();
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
          ? 'rgba(105,225,160,' + (0.08 + rng() * 0.17).toFixed(3) + ')'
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
        c.fillStyle = 'rgba(220,238,255,' + (0.22 + rng() * 0.36).toFixed(3) + ')';
        c.beginPath();
        c.arc(sx, sy, Math.max(0.7, H * 0.0028 * (0.6 + rng())), 0, 6.283);
        c.fill();
      }
      c.restore();

      c.strokeStyle = 'rgba(170,240,195,0.24)';
      c.lineWidth = Math.max(1, H * 0.0026);
      c.beginPath();
      c.moveTo(cx - 1, t.apexY + 2);
      c.lineTo(cx - wd / 2, bot);
      c.stroke();
    }

    // 황금 가랜드
    drawGarland(c);

    for (i = 0; i < sceneData.ornaments.length; i++) drawBauble(c, sceneData.ornaments[i]);

    var ts = L.topStar;
    var sg = c.createLinearGradient(0, ts.y - ts.r, 0, ts.y + ts.r);
    sg.addColorStop(0, '#fffbe0'); sg.addColorStop(0.45, '#ffdf7a'); sg.addColorStop(1, '#f2a11f');
    c.save();
    starPath(c, ts.x, ts.y, ts.r, ts.r * 0.42, 5, 0);
    c.fillStyle = sg; c.fill();
    c.strokeStyle = 'rgba(255,246,205,0.85)';
    c.lineWidth = Math.max(1, H * 0.0028);
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.6)';
    c.beginPath(); c.arc(ts.x - ts.r * 0.08, ts.y - ts.r * 0.18, ts.r * 0.18, 0, 6.283); c.fill();
    c.restore();
  }

  /* ── 선물 상자 ── */
  function goldRibbonGradient(c, x0, x1) {
    var g = c.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, '#fff8dd');
    g.addColorStop(0.22, '#ffe07a');
    g.addColorStop(0.45, '#cf9026');
    g.addColorStop(0.60, '#b8771a');
    g.addColorStop(0.78, '#ffd45c');
    g.addColorStop(1, '#f3b63c');
    return g;
  }
  function drawBow(c, x, y, s, pal) {
    c.save();
    c.lineCap = 'round';
    var gb = c.createLinearGradient(x - s * 0.9, y - s * 0.5, x + s * 0.9, y + s * 0.2);
    gb.addColorStop(0, '#fff6d6');
    gb.addColorStop(0.35, pal.ribbon);
    gb.addColorStop(0.65, pal.ribbonDark);
    gb.addColorStop(1, pal.ribbon);
    c.strokeStyle = gb;
    c.lineWidth = Math.max(2, s * 0.20);
    c.beginPath(); c.ellipse(x - s * 0.42, y - s * 0.22, s * 0.42, s * 0.26, -0.5, 0, 6.283); c.stroke();
    c.beginPath(); c.ellipse(x + s * 0.42, y - s * 0.22, s * 0.42, s * 0.26, 0.5, 0, 6.283); c.stroke();
    c.strokeStyle = 'rgba(255,255,255,0.45)';
    c.lineWidth = Math.max(1, s * 0.06);
    c.beginPath(); c.ellipse(x - s * 0.42, y - s * 0.28, s * 0.30, s * 0.14, -0.5, Math.PI * 1.05, Math.PI * 1.9); c.stroke();
    c.beginPath(); c.ellipse(x + s * 0.42, y - s * 0.28, s * 0.30, s * 0.14, 0.5, Math.PI * 1.1, Math.PI * 1.95); c.stroke();
    c.fillStyle = pal.ribbonDark;
    c.beginPath(); c.arc(x, y - s * 0.06, s * 0.19, 0, 6.283); c.fill();
    c.fillStyle = pal.ribbon;
    c.beginPath(); c.arc(x - s * 0.03, y - s * 0.10, s * 0.14, 0, 6.283); c.fill();
    c.fillStyle = 'rgba(255,250,225,0.8)';
    c.beginPath(); c.arc(x - s * 0.08, y - s * 0.14, s * 0.05, 0, 6.283); c.fill();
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
    gf.addColorStop(0, pal.face1); gf.addColorStop(0.5, pal.face1); gf.addColorStop(1, pal.face2);
    c.fillStyle = gf; c.fillRect(bx0, bodyTop, w, bh);
    // 은은한 반사광 (대각선 광택)
    var sheen = c.createLinearGradient(bx0, bodyTop, bx1, bodyTop + bh * 0.9);
    sheen.addColorStop(0, 'rgba(255,255,255,0.18)');
    sheen.addColorStop(0.38, 'rgba(255,255,255,0.04)');
    sheen.addColorStop(1, 'rgba(0,0,0,0.12)');
    c.fillStyle = sheen; c.fillRect(bx0, bodyTop, w, bh);
    // 몸통 오른쪽 옆면
    c.fillStyle = pal.side;
    c.beginPath(); c.moveTo(bx1, bodyTop); c.lineTo(bx1 + d, bodyTop - d * 0.5); c.lineTo(bx1 + d, b - d * 0.5); c.lineTo(bx1, b); c.closePath(); c.fill();
    // 뚜껑 윗면
    var glt = c.createLinearGradient(lx0, lidTop - d * 0.5, lx1, lidTop);
    glt.addColorStop(0, '#ffffff'); glt.addColorStop(0.25, pal.lid1); glt.addColorStop(1, pal.lid1);
    c.fillStyle = pal.lid1;
    c.beginPath(); c.moveTo(lx0, lidTop); c.lineTo(lx0 + d, lidTop - d * 0.5); c.lineTo(lx1 + d, lidTop - d * 0.5); c.lineTo(lx1, lidTop); c.closePath();
    c.fillStyle = glt; c.fill();
    // 뚜껑 옆면
    c.fillStyle = pal.lid2;
    c.beginPath(); c.moveTo(lx1, lidTop); c.lineTo(lx1 + d, lidTop - d * 0.5); c.lineTo(lx1 + d, lidBot - d * 0.5); c.lineTo(lx1, lidBot); c.closePath(); c.fill();
    // 뚜껑 앞면
    var gl = c.createLinearGradient(0, lidTop, 0, lidBot);
    gl.addColorStop(0, pal.lid1); gl.addColorStop(1, pal.lid2);
    c.fillStyle = gl; c.fillRect(lx0, lidTop, lidW, lidBot - lidTop);
    c.fillStyle = 'rgba(255,255,255,0.26)';
    c.fillRect(lx0, lidTop, lidW, Math.max(1, lh * 0.10));

    // 세로 리본 (금박 광택)
    var rw = w * 0.24;
    c.fillStyle = goldRibbonGradient(c, x - rw / 2, x + rw / 2);
    c.fillRect(x - rw / 2, lidTop, rw, b - lidTop);
    c.fillStyle = 'rgba(255,255,255,0.38)';
    c.fillRect(x - rw / 2 + rw * 0.12, lidTop, rw * 0.12, b - lidTop);
    c.fillStyle = 'rgba(80,40,0,0.22)';
    c.fillRect(x + rw / 2 - rw * 0.10, lidTop, rw * 0.10, b - lidTop);
    // 뚜껑 윗면 리본
    c.fillStyle = goldRibbonGradient(c, x - rw / 2, x + rw / 2 + d);
    c.beginPath(); c.moveTo(x - rw / 2, lidTop); c.lineTo(x - rw / 2 + d, lidTop - d * 0.5); c.lineTo(x + rw / 2 + d, lidTop - d * 0.5); c.lineTo(x + rw / 2, lidTop); c.closePath(); c.fill();
    c.strokeStyle = 'rgba(60,30,0,0.18)'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(x - rw / 2, lidTop); c.lineTo(x - rw / 2, b); c.stroke();
    // 뚜껑 아래 그림자
    c.fillStyle = 'rgba(0,0,0,0.22)'; c.fillRect(lx0, lidBot, lidW, Math.max(1, H * 0.004));

    if (opts.stars) {
      // 뚜껑 금색 테두리 + 작은 별 장식
      c.fillStyle = goldRibbonGradient(c, lx0, lx1);
      c.fillRect(lx0, lidTop + lh * 0.10, lidW, Math.max(1.5, lh * 0.10));
      c.fillRect(lx0, lidBot - lh * 0.22, lidW, Math.max(1.2, lh * 0.08));
      var sy = (lidTop + lh * 0.10 + lidBot - lh * 0.22) / 2 + (lh * 0.10) / 2;
      var starN = 6;
      for (var i = 0; i < starN; i++) {
        var sx = lx0 + (i + 0.5) * (lidW / starN);
        if (Math.abs(sx - x) < rw * 0.85) continue;
        starPath(c, sx, sy, lh * 0.19, lh * 0.075, 4, 0);
        c.fillStyle = 'rgba(255,244,200,0.95)';
        c.fill();
      }
    } else {
      // 다른 선물에도 은은한 금빛 띠 장식
      c.fillStyle = 'rgba(255,226,150,0.55)';
      c.fillRect(lx0, lidBot - lh * 0.20, lidW, Math.max(1, lh * 0.07));
    }

    // 리본 나비
    drawBow(c, x + d * 0.35, lidTop - d * 0.5, w * 0.30, pal);

    // 정적인 금빛 반짝임
    var gsp = [
      { x: x + d * 0.35, y: lidTop - d * 0.5 - w * 0.12, s: w * 0.045 },
      { x: lx0 + lidW * 0.12, y: lidTop + lh * 0.55, s: w * 0.028 }
    ];
    for (var gi = 0; gi < gsp.length; gi++) {
      starPath(c, gsp[gi].x, gsp[gi].y, gsp[gi].s, gsp[gi].s * 0.25, 4, 0);
      c.fillStyle = 'rgba(255,250,228,0.9)';
      c.fill();
    }

    // 라벨 판 (빨간 상자)
    if (opts.plaque) {
      var p = layout.plaque;
      c.save();
      roundRectPath(c, p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, Math.min(p.w, p.h) * 0.16);
      c.strokeStyle = 'rgba(255,225,150,0.40)';
      c.lineWidth = Math.max(3, H * 0.009);
      c.stroke();
      c.restore();
      roundRectPath(c, p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, Math.min(p.w, p.h) * 0.16);
      var pg = c.createLinearGradient(0, p.y - p.h / 2, 0, p.y + p.h / 2);
      pg.addColorStop(0, '#fffaf0'); pg.addColorStop(0.5, '#fdf3dd'); pg.addColorStop(1, '#f0e2c0');
      c.fillStyle = pg; c.fill();
      c.strokeStyle = '#c9a052';
      c.lineWidth = Math.max(1.2, H * 0.0035);
      c.stroke();
      roundRectPath(c, p.x - p.w / 2 + p.w * 0.055, p.y - p.h / 2 + p.h * 0.085, p.w * 0.89, p.h * 0.83, Math.min(p.w, p.h) * 0.1);
      c.strokeStyle = 'rgba(201,160,82,0.55)';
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
    if (L.w >= 700 && L.gift.plum) drawGift(c, L.gift.plum, GIFT_PAL.plum, {});
    drawGift(c, L.gift.green, GIFT_PAL.green, {});
    drawGift(c, L.gift.navy, GIFT_PAL.navy, {});
    drawGift(c, L.gift.cream, GIFT_PAL.cream, {});
    drawGift(c, L.gift.red, GIFT_PAL.red, { plaque: true, stars: true });
  }

  function flareRay(c, x, y, len, halfW, angle, mid) {
    c.save();
    c.translate(x, y);
    c.rotate(angle);
    var g = c.createLinearGradient(-len, 0, len, 0);
    g.addColorStop(0, 'rgba(255,230,160,0)');
    g.addColorStop(0.30, mid);
    g.addColorStop(0.5, 'rgba(255,252,235,0.95)');
    g.addColorStop(0.70, mid);
    g.addColorStop(1, 'rgba(255,230,160,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(-len, 0); c.lineTo(0, -halfW); c.lineTo(len, 0); c.lineTo(0, halfW); c.closePath();
    c.fill();
    c.restore();
  }

  function drawGlow(c) {
    var L = layout, H = L.H, cx = L.cx, baseY = L.baseY;
    var i;
    drawSoftEllipse(c, cx, baseY - H * 0.30, H * 0.80, H * 0.68, '255,176,88', 0.12);
    drawSoftEllipse(c, cx, baseY - H * 0.44, H * 0.54, H * 0.46, '255,205,130', 0.08);
    drawSoftEllipse(c, cx + H * 0.02, baseY + H * 0.065, H * 0.68, H * 0.16, '255,198,120', 0.30);
    drawSoftEllipse(c, cx + H * 0.02, baseY + H * 0.058, H * 0.36, H * 0.09, '255,218,150', 0.25);
    drawSoftEllipse(c, cx + H * 0.30, baseY + H * 0.05, H * 0.28, H * 0.07, '255,150,170', 0.12);

    var ts = L.topStar;
    // 꼭대기 별 다중 후광
    drawSoftEllipse(c, ts.x, ts.y, ts.r * 1.9, ts.r * 1.9, '255,246,215', 0.70);
    drawSoftEllipse(c, ts.x, ts.y, ts.r * 3.6, ts.r * 3.6, '255,230,160', 0.42);
    drawSoftEllipse(c, ts.x, ts.y, ts.r * 6.4, ts.r * 6.4, '255,190,96', 0.18);
    drawSoftEllipse(c, ts.x, ts.y, ts.r * 9.5, ts.r * 9.5, '255,150,120', 0.07);

    c.save();
    c.globalCompositeOperation = 'lighter';
    flareRay(c, ts.x, ts.y, ts.r * 5.4, ts.r * 0.22, 0, 'rgba(255,232,165,0.78)');
    flareRay(c, ts.x, ts.y, ts.r * 6.4, ts.r * 0.24, Math.PI / 2, 'rgba(255,232,165,0.78)');
    flareRay(c, ts.x, ts.y, ts.r * 2.6, ts.r * 0.14, Math.PI / 4, 'rgba(255,220,170,0.55)');
    flareRay(c, ts.x, ts.y, ts.r * 2.6, ts.r * 0.14, -Math.PI / 4, 'rgba(255,220,170,0.55)');
    c.restore();

    drawGarlandGlow(c);

    if (sceneData.cabin && sceneData.cabin.wins) {
      var spw = getGlow('#ffd98a');
      for (i = 0; i < sceneData.cabin.wins.length; i++) {
        var wv = sceneData.cabin.wins[i];
        c.globalAlpha = 0.55;
        c.drawImage(spw, wv.x - wv.r, wv.y - wv.r, wv.r * 2, wv.r * 2);
      }
      c.globalAlpha = 1;
    }

    // 전구: 색깔 있는 유리구슬 + 작은 백열 코어
    var bulbs = sceneData.bulbs;
    for (i = 0; i < bulbs.length; i++) {
      var b = bulbs[i];
      var sp = getHueGlow(b.color);
      var rad = b.r * 4.4;
      c.globalAlpha = 0.62 * b.depthF;
      c.drawImage(sp, b.x - rad, b.y - rad, rad * 2, rad * 2);
      c.globalAlpha = 1;
      c.fillStyle = b.color;
      c.beginPath(); c.arc(b.x, b.y, b.r * 1.05, 0, 6.283); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.92)';
      c.beginPath(); c.arc(b.x - b.r * 0.10, b.y - b.r * 0.12, b.r * 0.36, 0, 6.283); c.fill();
    }
    var orns = sceneData.ornaments;
    for (i = 0; i < orns.length; i++) {
      var o = orns[i];
      var osp = getGlow(o.pal.glow);
      var orad = o.r * 2.0;
      c.globalAlpha = 0.30;
      c.drawImage(osp, o.x - orad, o.y - orad, orad * 2, orad * 2);
      c.globalAlpha = 1;
    }
  }

  /* ── 오로라 (저해상도 레이어를 키워서 부드럽게) ── */
  function makeAurora(seed) {
    var aw = 320, ah = 190;
    var cv = document.createElement('canvas'); cv.width = aw; cv.height = ah;
    var x = cv.getContext('2d');
    var r = mulberry32(seed * 977 + 13);
    var pal = seed === 1
      ? ['#27f0b0', '#1fd2e6', '#5a8bff', '#b07cff']
      : ['#3cf0c4', '#57d8ff', '#8a6bff', '#ff8fb8', '#ffb38a'];
    var bands = seed === 1
      ? [
          { cx: 0.20, w: 0.50, top: 0.20, amp: 0.10, a: 0.78, cols: [pal[0], pal[1]] },
          { cx: 0.68, w: 0.56, top: 0.12, amp: 0.13, a: 0.64, cols: [pal[2], pal[3]] },
          { cx: 0.46, w: 0.30, top: 0.28, amp: 0.08, a: 0.42, cols: [pal[1], pal[0]] }
        ]
      : [
          { cx: 0.34, w: 0.46, top: 0.26, amp: 0.10, a: 0.52, cols: [pal[0], pal[1]] },
          { cx: 0.80, w: 0.46, top: 0.16, amp: 0.11, a: 0.50, cols: [pal[2], pal[3]] },
          { cx: 0.56, w: 0.34, top: 0.30, amp: 0.09, a: 0.34, cols: [pal[4], pal[3]] }
        ];
    for (var b = 0; b < bands.length; b++) {
      var bd = bands[b];
      var ph1 = r() * 6.283, ph2 = r() * 6.283, ph3 = r() * 6.283;
      var tops = [];
      for (var px = 0; px < aw; px++) {
        var fx = px / aw;
        var env = Math.exp(-Math.pow((fx - bd.cx) / (bd.w * 0.42), 2));
        if (env < 0.012) { tops.push(ah); continue; }
        var wave = bd.top * ah
          + Math.sin(fx * 8.6 + ph1) * bd.amp * ah * 0.60
          + Math.sin(fx * 17.5 + ph2) * bd.amp * ah * 0.28
          + Math.sin(fx * 3.1 + ph3) * bd.amp * ah * 0.45;
        wave = clamp(wave, 2, ah * 0.62);
        tops.push(wave);
        var jitter = 0.72 + r() * 0.56;
        var g = x.createLinearGradient(0, wave, 0, ah);
        g.addColorStop(0, hexA(bd.cols[1], 0));
        g.addColorStop(0.08, hexA(bd.cols[1], env * bd.a * 0.70 * jitter));
        g.addColorStop(0.30, hexA(bd.cols[0], env * bd.a * 0.55 * jitter));
        g.addColorStop(0.58, hexA(bd.cols[1], env * bd.a * 0.26 * jitter));
        g.addColorStop(0.84, hexA(bd.cols[0], env * bd.a * 0.10 * jitter));
        g.addColorStop(1, hexA(bd.cols[0], 0));
        x.fillStyle = g;
        x.fillRect(px, 0, 1.1, ah);
      }
      // 밝은 수직 광선
      var rays = 26;
      for (var i = 0; i < rays; i++) {
        var rx = (bd.cx + (r() - 0.5) * bd.w * 0.85) * aw;
        var ix = clamp(Math.round(rx), 0, aw - 1);
        var ty = tops[ix];
        if (ty >= ah * 0.8) continue;
        var len = ah * (0.30 + r() * 0.42);
        var rg = x.createLinearGradient(0, ty + 2, 0, ty + len);
        var col = bd.cols[r() < 0.5 ? 0 : 1];
        rg.addColorStop(0, hexA(col, 0.5 * bd.a));
        rg.addColorStop(0.4, hexA(col, 0.22 * bd.a));
        rg.addColorStop(1, hexA(col, 0));
        x.fillStyle = rg;
        x.fillRect(ix, ty, 0.9 + r() * 1.3, len);
      }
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
    var pw = canvas.width, ph = canvas.height;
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

    // 하늘: 그라데이션 + 은하수 띠 + 수평선 빛무리
    off.sky = makeLayer();
    var sc = off.sky.ctx;
    skyGrad = sc.createLinearGradient(0, 0, 0, layout.horizon * 1.12);
    skyGrad.addColorStop(0, '#02051a');
    skyGrad.addColorStop(0.28, '#051233');
    skyGrad.addColorStop(0.55, '#0a2252');
    skyGrad.addColorStop(0.8, '#123574');
    skyGrad.addColorStop(0.95, '#1b4890');
    skyGrad.addColorStop(1, '#24569c');
    sc.fillStyle = skyGrad;
    sc.fillRect(0, 0, layout.w, layout.h);

    drawSoftEllipse(sc, layout.w * 0.5, layout.horizon * 0.92, layout.w * 0.62, layout.horizon * 0.36, '80,190,255', 0.16);
    drawSoftEllipse(sc, layout.w * 0.86, layout.horizon * 0.8, layout.w * 0.36, layout.horizon * 0.28, '255,150,170', 0.11);
    drawSoftEllipse(sc, layout.w * 0.12, layout.horizon * 0.55, layout.w * 0.30, layout.horizon * 0.30, '140,110,255', 0.11);

    sc.save();
    sc.translate(layout.w * 0.52, layout.horizon * 0.36);
    sc.rotate(-0.42);
    var mg = sc.createLinearGradient(0, -layout.horizon * 0.11, 0, layout.horizon * 0.11);
    mg.addColorStop(0, 'rgba(120,150,255,0)');
    mg.addColorStop(0.45, 'rgba(150,180,255,0.06)');
    mg.addColorStop(0.55, 'rgba(200,210,255,0.09)');
    mg.addColorStop(1, 'rgba(120,150,255,0)');
    sc.fillStyle = mg;
    sc.fillRect(-layout.w * 0.8, -layout.horizon * 0.11, layout.w * 1.6, layout.horizon * 0.22);
    sc.restore();

    off.auroraA = makeAurora(1);
    off.auroraB = makeAurora(2);

    off.sceneFrame = makeLayer();
    sceneFrameReady = false;
    lastLightDrawn = -1;
  }

  /* ───────────────────────────── 눈 · 보케 · 별똥별 · 불꽃 파티클 ───────────────────────────── */
  var flakes = [];
  var bokeh = [];
  var meteors = [];
  var particles = [];
  var rings = [];
  var flashes = [];
  var confetti = [];
  var nextMeteorAt = 2.0;

  function initSnow() {
    var w = layout.w, h = layout.h;
    var count = Math.round(clamp((w * h) / 10500, 54, 150) * (REDUCED ? 0.55 : 1));
    flakes = [];
    for (var i = 0; i < count; i++) {
      var d = 0.18 + Math.pow(Math.random(), 1.3) * 0.82;
      var big = d > 0.86 && Math.random() < 0.55 && !REDUCED;
      var f = {
        x: Math.random() * w,
        y: Math.random() * h,
        r: 0.7 + d * 2.3,
        d: d,
        vy: 14 + d * 52,
        vx: (Math.random() - 0.5) * 12,
        drift: 5 + Math.random() * 18,
        ph: Math.random() * 6.283,
        sp: 0.5 + Math.random() * 1.3,
        a: 0.26 + d * 0.58,
        crystal: big,
        rot: Math.random() * 6.283,
        vr: (Math.random() - 0.5) * 1.1
      };
      if (big) { f.r = 6.5 + Math.random() * 5.5; f.vy = 18 + Math.random() * 14; f.a = 0.55 + Math.random() * 0.3; }
      flakes.push(f);
    }
    // 금빛/샴페인/로즈 보케
    var bn = Math.round(clamp((w * h) / 40000, 8, 22) * (REDUCED ? 0.5 : 1));
    bokeh = [];
    for (var j = 0; j < bn; j++) {
      bokeh.push({
        x: Math.random() * w,
        y: Math.random() * h,
        r: 12 + Math.random() * 34,
        a: 0.05 + Math.random() * 0.085,
        vy: -(3 + Math.random() * 10),
        vx: (Math.random() - 0.5) * 5,
        ph: Math.random() * 6.283,
        sp: 0.35 + Math.random() * 0.8,
        col: Math.random() < 0.62 ? '#ffd98a' : (Math.random() < 0.6 ? '#ffeccb' : '#ffc2b0')
      });
    }
    meteors = [];
    nextMeteorAt = time + 1.0 + Math.random() * 1.4;
  }
  function updateSnow(dt) {
    var w = layout.w, h = layout.h;
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.vy * dt;
      f.x += (f.vx + Math.sin(time * 0.7 * f.sp + f.ph) * f.drift) * dt;
      if (f.crystal) f.rot += f.vr * dt;
      if (f.y > h + 16) { f.y = -14; f.x = Math.random() * w; }
      if (f.x < -16) f.x = w + 14;
      if (f.x > w + 16) f.x = -14;
    }
  }
  function updateBokeh(dt) {
    var w = layout.w, h = layout.h;
    for (var i = 0; i < bokeh.length; i++) {
      var b = bokeh[i];
      b.y += b.vy * dt;
      b.x += (b.vx + Math.sin(time * 0.5 * b.sp + b.ph) * 6) * dt;
      if (b.y < -b.r) { b.y = h + b.r; b.x = Math.random() * w; }
      if (b.x < -b.r) b.x = w + b.r;
      if (b.x > w + b.r) b.x = -b.r;
    }
  }
  function drawSnow() {
    var sp = getSnowSprite(), cr = getCrystalSprite();
    var i, f;
    for (i = 0; i < flakes.length; i++) {
      f = flakes[i];
      if (f.crystal) {
        var tw = 0.72 + 0.28 * Math.sin(time * 0.9 * f.sp + f.ph);
        ctx.save();
        ctx.translate(f.x, f.y);
        ctx.rotate(f.rot + Math.sin(time * 0.5 + f.ph) * 0.25);
        ctx.globalAlpha = f.a * tw;
        var cs = f.r * 2.9;
        ctx.drawImage(cr, -cs / 2, -cs / 2, cs, cs);
        ctx.restore();
        continue;
      }
      var tw2 = 0.75 + 0.25 * Math.sin(time * 1.3 * f.sp + f.ph);
      ctx.globalAlpha = 1;
      if (f.r < 1.6) {
        ctx.fillStyle = 'rgba(240,247,255,' + (f.a * tw2).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fill();
      } else {
        ctx.globalAlpha = f.a * tw2;
        var rr = f.r * 2.1;
        ctx.drawImage(sp, f.x - rr, f.y - rr, rr * 2, rr * 2);
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawBokeh(t) {
    if (!bokeh.length) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < bokeh.length; i++) {
      var b = bokeh[i];
      var tw = 0.65 + 0.35 * Math.sin(t * b.sp + b.ph);
      ctx.globalAlpha = b.a * tw;
      var sp = getBokehSprite(b.col);
      ctx.drawImage(sp, b.x - b.r, b.y - b.r, b.r * 2, b.r * 2);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function spawnMeteor() {
    var w = layout.w, hor = layout.horizon;
    var dir = Math.random() < 0.5 ? 1 : -1;
    var sx = dir === 1 ? w * (0.02 + Math.random() * 0.42) : w * (0.56 + Math.random() * 0.42);
    var sy = hor * (0.03 + Math.random() * 0.30);
    var ang = (dir === 1 ? 0.42 : Math.PI - 0.42) + (Math.random() - 0.5) * 0.18;
    var spd = (w * 0.65 + 280) * (0.85 + Math.random() * 0.4);
    if (meteors.length >= 2) meteors.shift();
    meteors.push({
      x: sx, y: sy,
      vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd,
      age: 0, life: 0.7 + Math.random() * 0.55,
      len: clamp(w * 0.085, 76, 190),
      col: Math.random() < 0.45 ? '#ffe9c0' : '#e2f2ff'
    });
  }
  function updateMeteors(dt) {
    if (!REDUCED && layout.H && time > nextMeteorAt) {
      nextMeteorAt = time + 2.6 + Math.random() * 4.2;
      spawnMeteor();
      if (Math.random() < 0.18) setTimeout(function () { if (layout.H) spawnMeteor(); }, 260);
    }
    for (var i = meteors.length - 1; i >= 0; i--) {
      var m = meteors[i];
      m.age += dt;
      if (m.age >= m.life) { meteors.splice(i, 1); continue; }
      m.x += m.vx * dt; m.y += m.vy * dt;
    }
  }
  function drawMeteors(c) {
    if (!meteors.length) return;
    c.save();
    c.globalCompositeOperation = 'lighter';
    for (var i = 0; i < meteors.length; i++) {
      var m = meteors[i];
      var k = m.age / m.life;
      var a = Math.pow(Math.sin(Math.min(1, k) * Math.PI), 0.7);
      if (a < 0.02) continue;
      var spd = Math.sqrt(m.vx * m.vx + m.vy * m.vy) || 1;
      var ux = m.vx / spd, uy = m.vy / spd;
      var tx = m.x - ux * m.len * (0.35 + 0.65 * k), ty = m.y - uy * m.len * (0.35 + 0.65 * k);
      var g = c.createLinearGradient(tx, ty, m.x, m.y);
      g.addColorStop(0, hexA(m.col, 0));
      g.addColorStop(0.72, hexA(m.col, 0.35 * a));
      g.addColorStop(1, hexA('#ffffff', 0.95 * a));
      c.globalAlpha = 1;
      c.strokeStyle = g;
      c.lineWidth = Math.max(1.2, layout.w * 0.0014);
      c.lineCap = 'round';
      c.beginPath(); c.moveTo(tx, ty); c.lineTo(m.x, m.y); c.stroke();
      var gp = getGlow(m.col);
      var gr = clamp(layout.w * 0.012, 7, 16);
      c.globalAlpha = a;
      c.drawImage(gp, m.x - gr, m.y - gr, gr * 2, gr * 2);
    }
    c.restore();
    c.globalAlpha = 1;
  }

  function spawnBurst(x, y, count, power, opts) {
    opts = opts || {};
    var pal = opts.pal || FW_PALETTES[(Math.random() * FW_PALETTES.length) | 0];
    var scale = Math.max(0.8, layout.H / 480);
    var wFactor = layout.w < 700 ? 0.85 : 1;
    count = Math.round(count * (REDUCED ? 0.4 : 1) * wFactor);
    var speedBase = (opts.speed || 310) * power * Math.min(1.3, scale) * (layout.w < 700 ? 0.76 : 1);
    for (var i = 0; i < count; i++) {
      var ang = Math.random() * Math.PI * 2;
      var ring = Math.random() < 0.62;
      var spd = ring ? speedBase * (0.82 + Math.random() * 0.22) : speedBase * (0.18 + Math.pow(Math.random(), 0.6) * 0.62);
      var tr = Math.random();
      var type = tr < 0.48 ? 0 : (tr < 0.72 ? 1 : (tr < 0.86 ? 2 : 3));
      particles.push({
        x: x, y: y, px: x, py: y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 0,
        max: 1.25 + Math.random() * 1.15 + (type === 2 ? 0.5 : 0) + (type === 3 ? 0.7 : 0),
        size: (1.7 + Math.random() * 2.3) * (type === 1 ? 1.8 : 1) * scale,
        color: pal[(Math.random() * pal.length) | 0],
        type: type,
        rot: Math.random() * 6.283,
        vr: (Math.random() - 0.5) * 5,
        grav: type === 2 ? 42 : (type === 3 ? 56 : 78 + Math.random() * 54),
        drag: type === 2 ? 1.15 : 1.5,
        sparkle: Math.random() < 0.42,
        sph: Math.random() * 6.283
      });
    }
    if (particles.length > 1700) particles.splice(0, particles.length - 1700);
    rings.push({ x: x, y: y, age: 0, life: 0.8, r0: 4, r1: layout.H * 0.25 * power, color: hexRgbStr(pal[1]) });
    if (rings.length > 14) rings.splice(0, rings.length - 14);
    flashes.push({ x: x, y: y, age: 0, life: 0.5, r: layout.H * 0.42 * power, color: hexRgbStr(pal[1]) });
    if (flashes.length > 10) flashes.splice(0, flashes.length - 10);
  }
  function spawnConfetti(count, opts) {
    opts = opts || {};
    var w = layout.w, h = layout.h;
    count = Math.round(count * (REDUCED ? 0.4 : 1));
    for (var i = 0; i < count; i++) {
      var fromArea = !!opts.area;
      confetti.push({
        x: fromArea ? opts.x + (Math.random() - 0.5) * opts.area : Math.random() * w,
        y: fromArea ? opts.y + (Math.random() - 0.5) * opts.area * 0.6 : -12 - Math.random() * h * 0.35,
        vx: (Math.random() - 0.5) * (fromArea ? 190 : 46),
        vy: fromArea ? -40 - Math.random() * 170 : 46 + Math.random() * 88,
        rot: Math.random() * 6.283,
        vr: (Math.random() - 0.5) * 7,
        w: 3.5 + Math.random() * 4.5,
        h: 2 + Math.random() * 5.5,
        life: 0,
        max: opts.max || (3.6 + Math.random() * 2.2),
        color: CONFETTI_COLORS[(Math.random() * CONFETTI_COLORS.length) | 0],
        sway: Math.random() * 6.283
      });
    }
    if (confetti.length > 260) confetti.splice(0, confetti.length - 260);
  }
  function updateConfetti(dt) {
    for (var i = confetti.length - 1; i >= 0; i--) {
      var c = confetti[i];
      c.life += dt;
      if (c.life >= c.max) { confetti.splice(i, 1); continue; }
      c.vy += 95 * dt;
      if (c.vy > 150) c.vy = 150;
      c.x += (c.vx + Math.sin(time * 2.2 + c.sway) * 22) * dt;
      c.vx *= Math.exp(-0.5 * dt);
      c.y += c.vy * dt;
      c.rot += c.vr * dt;
    }
  }
  function updateBurst(dt) {
    var i;
    for (i = particles.length - 1; i >= 0; i--) {
      var p = particles[i];
      p.life += dt;
      if (p.life >= p.max) { particles.splice(i, 1); continue; }
      var drag = Math.exp(-p.drag * dt);
      p.vx *= drag;
      p.vy = p.vy * drag + p.grav * dt;
      p.px = p.x; p.py = p.y;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
    }
    for (i = rings.length - 1; i >= 0; i--) {
      rings[i].age += dt;
      if (rings[i].age >= rings[i].life) rings.splice(i, 1);
    }
    for (i = flashes.length - 1; i >= 0; i--) {
      flashes[i].age += dt;
      if (flashes[i].age >= flashes[i].life) flashes.splice(i, 1);
    }
    updateConfetti(dt);
  }
  function drawBurst() {
    if (!particles.length && !rings.length && !flashes.length) return;
    var i;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    // 터질 때의 짧은 섬광
    for (i = 0; i < flashes.length; i++) {
      var fl = flashes[i];
      var kf = fl.age / fl.life;
      var af = Math.pow(1 - kf, 1.6) * 0.8;
      var fr = fl.r * (0.5 + 0.5 * kf);
      var gr = ctx.createRadialGradient(fl.x, fl.y, 0, fl.x, fl.y, fr);
      gr.addColorStop(0, 'rgba(' + fl.color + ',' + (af * 0.9).toFixed(3) + ')');
      gr.addColorStop(0.4, 'rgba(' + fl.color + ',' + (af * 0.35).toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(' + fl.color + ',0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = gr;
      ctx.beginPath(); ctx.arc(fl.x, fl.y, fr, 0, 6.283); ctx.fill();
    }
    // 퍼지는 잔상 고리
    for (i = 0; i < rings.length; i++) {
      var r = rings[i];
      var k = r.age / r.life;
      ctx.globalAlpha = (1 - k) * 0.7;
      ctx.strokeStyle = 'rgba(' + r.color + ',1)';
      ctx.lineWidth = Math.max(1, (1 - k) * 3.2);
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * (1 - Math.pow(1 - k, 2.4)), 0, 6.283);
      ctx.stroke();
    }
    ctx.lineCap = 'round';
    for (i = 0; i < particles.length; i++) {
      var p = particles[i];
      var f = p.life / p.max;
      // 처음 55% 동안은 밝게 타오르고 그 뒤에 서서히 사라짐
      var a = f < 0.55 ? 1 : Math.pow(Math.max(0, (1 - f) / 0.45), 1.15);
      if (p.sparkle) a *= 0.45 + 0.55 * Math.abs(Math.sin(p.life * 26 + p.sph));
      if (a < 0.02) continue;
      if (p.type === 3) {
        // 황금 콘페티 조각
        ctx.globalAlpha = a * 0.95;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size * 1.1, -p.size * 0.55, p.size * 2.2, p.size * 1.1);
        ctx.restore();
        continue;
      }
      if (p.type === 0) {
        // 꼬리를 그리는 불꽃 가루
        var hg = getHueGlow(p.color);
        var hr = p.size * 3.4;
        ctx.globalAlpha = a * 0.55;
        ctx.drawImage(hg, p.x - hr, p.y - hr, hr * 2, hr * 2);
        ctx.globalAlpha = a * 0.95;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1.2, p.size * 1.05);
        ctx.beginPath();
        ctx.moveTo(p.x - p.vx * 0.062, p.y - p.vy * 0.062);
        ctx.lineTo(p.x, p.y);
        ctx.stroke();
        ctx.globalAlpha = a;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(0.7, p.size * 0.5), 0, 6.283); ctx.fill();
      } else if (p.type === 1) {
        // 반짝이는 별가루
        var sg2 = getHueGlow(p.color);
        var sr = p.size * 4.2;
        ctx.globalAlpha = a * 0.55;
        ctx.drawImage(sg2, p.x - sr, p.y - sr, sr * 2, sr * 2);
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        starPath(ctx, p.x, p.y, p.size * 2.1, p.size * 0.46, 4, p.rot);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.34, 0, 6.283); ctx.fill();
      } else {
        // 눈꽃
        ctx.globalAlpha = a;
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, p.size * 0.5);
        for (var s = 0; s < 3; s++) {
          var wa = p.rot + s * Math.PI / 3;
          var c0 = Math.cos(wa), s0 = Math.sin(wa);
          ctx.beginPath();
          ctx.moveTo(p.x - c0 * p.size * 2.0, p.y - s0 * p.size * 2.0);
          ctx.lineTo(p.x + c0 * p.size * 2.0, p.y + s0 * p.size * 2.0);
          ctx.stroke();
        }
        ctx.fillStyle = 'rgba(255,255,255,0.9)';
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 0.5, 0, 6.283); ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  function drawConfetti() {
    if (!confetti.length) return;
    ctx.save();
    for (var i = 0; i < confetti.length; i++) {
      var c = confetti[i];
      var f = c.life / c.max;
      var a = f < 0.08 ? f / 0.08 : (f > 0.82 ? (1 - f) / 0.18 : 1);
      if (a <= 0.01) continue;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.scale(1, 0.45 + 0.55 * Math.abs(Math.sin(c.rot * 1.3 + c.sway)));
      ctx.globalAlpha = a * 0.95;
      ctx.fillStyle = c.color;
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.fillRect(-c.w / 2, -c.h / 2, c.w, Math.max(0.8, c.h * 0.28));
      ctx.restore();
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  /* ───────────────────────────── 프레임 그리기 ───────────────────────────── */
  function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }

  function drawAurora(c, t) {
    var L = layout, w = L.w, hor = L.horizon;
    if (!off.auroraA || !off.auroraB) return;
    c.save();
    c.globalCompositeOperation = 'screen';
    var ax = REDUCED ? 0 : Math.sin(t * 0.075);
    var ay = REDUCED ? 0 : Math.cos(t * 0.06);
    c.globalAlpha = 0.88 + (REDUCED ? 0 : 0.06 * Math.sin(t * 0.5));
    c.drawImage(off.auroraA, ax * w * 0.022 - w * 0.018, -hor * 0.02, w * 1.04, hor * 1.12);
    c.globalAlpha = 0.72 + (REDUCED ? 0 : 0.08 * Math.sin(t * 0.37 + 1.3));
    c.drawImage(off.auroraB, ay * w * 0.028 - w * 0.014, -hor * 0.03, w * 1.04, hor * 1.07);
    c.restore();
  }

  function drawStars(c, t) {
    var i;
    var stars = sceneData.stars;
    for (i = 0; i < stars.length; i++) {
      var s = stars[i];
      var a = s.a * (0.5 + 0.5 * Math.sin(t * s.sp + s.ph));
      if (a <= 0.02) continue;
      c.fillStyle = hexA(s.col, a);
      c.beginPath(); c.arc(s.x, s.y, s.r, 0, 6.283); c.fill();
      if (s.r > 1.35) {
        c.save();
        c.globalAlpha = a * 0.6;
        c.strokeStyle = s.col;
        c.lineWidth = 0.7;
        var sl = s.r * 3.2;
        c.beginPath();
        c.moveTo(s.x - sl, s.y); c.lineTo(s.x + sl, s.y);
        c.moveTo(s.x, s.y - sl); c.lineTo(s.x, s.y + sl);
        c.stroke();
        c.restore();
      }
    }
    var hs = sceneData.heroStars;
    for (i = 0; i < hs.length; i++) {
      var h = hs[i];
      var ha = 0.5 + 0.5 * Math.sin(t * h.sp + h.ph);
      if (ha < 0.08) ha = 0.08;
      c.save();
      c.globalAlpha = ha * 0.85;
      c.globalCompositeOperation = 'lighter';
      var gp = getGlow(h.color);
      var gr = h.r * 3.2;
      c.drawImage(gp, h.x - gr, h.y - gr, gr * 2, gr * 2);
      c.restore();
      c.save();
      c.globalAlpha = ha;
      c.fillStyle = h.color;
      starPath(c, h.x, h.y, h.r * (0.82 + 0.22 * ha), h.r * 0.20, 4, 0);
      c.fill();
      c.restore();
    }
  }

  function drawConstellations(c, t) {
    var list = sceneData.constellations;
    if (!list || !list.length) return;
    var i, j;
    c.save();
    for (i = 0; i < list.length; i++) {
      var con = list[i];
      var pulse = 0.55 + 0.45 * Math.sin(t * 0.65 + con.ph);
      c.strokeStyle = 'rgba(165,200,255,' + (0.12 + 0.10 * pulse).toFixed(3) + ')';
      c.lineWidth = 0.8;
      c.beginPath();
      for (j = 0; j < con.links.length; j++) {
        var a = con.nodes[con.links[j][0]], b = con.nodes[con.links[j][1]];
        if (!a || !b) continue;
        c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
      }
      c.stroke();
      for (j = 0; j < con.nodes.length; j++) {
        var nd = con.nodes[j];
        var tw = 0.5 + 0.5 * Math.sin(t * nd.sp + nd.ph);
        c.save();
        c.globalAlpha = 0.35 + 0.55 * tw;
        var gp = getGlow('#cfe2ff');
        var gr = nd.r * 4.2;
        c.drawImage(gp, nd.x - gr, nd.y - gr, gr * 2, gr * 2);
        c.fillStyle = '#eef5ff';
        c.beginPath(); c.arc(nd.x, nd.y, nd.r * (0.8 + 0.3 * tw), 0, 6.283); c.fill();
        c.restore();
      }
    }
    c.restore();
  }

  function drawTwinkles(t, L2) {
    var L = layout, H = L.H;
    var ts = L.topStar;
    var boost = state.boost || 0;
    var litF = 0.22 + 0.78 * L2;
    var pulse = 0.5 + 0.5 * Math.sin(t * 2.1);
    var i;

    // ── 꼭대기 별: 다중 후광 + 십자 플레어 + 대각선 광채 ──
    var bMul = 1 + boost * 0.55;
    var R = ts.r * (3.3 + 0.45 * pulse) * (1 + boost * 0.2);
    var a = (0.20 + 0.34 * L2) * (0.78 + 0.22 * pulse) * bMul;
    var g = ctx.createRadialGradient(ts.x, ts.y, 0, ts.x, ts.y, R);
    g.addColorStop(0, 'rgba(255,246,210,' + Math.min(1, a * 1.25).toFixed(3) + ')');
    g.addColorStop(0.35, 'rgba(255,220,140,' + (a * 0.55).toFixed(3) + ')');
    g.addColorStop(0.72, 'rgba(255,190,110,' + (a * 0.20).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(255,170,90,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(ts.x, ts.y, R, 0, 6.283); ctx.fill();

    var g2 = ctx.createRadialGradient(ts.x, ts.y, ts.r * 0.6, ts.x, ts.y, ts.r * 7.5);
    g2.addColorStop(0, 'rgba(255,205,150,' + Math.min(1, 0.16 * litF * bMul).toFixed(3) + ')');
    g2.addColorStop(0.5, 'rgba(255,160,130,' + (0.07 * litF * bMul).toFixed(3) + ')');
    g2.addColorStop(1, 'rgba(255,150,120,0)');
    ctx.fillStyle = g2;
    ctx.beginPath(); ctx.arc(ts.x, ts.y, ts.r * 7.5, 0, 6.283); ctx.fill();

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var fa = clamp((0.30 + 0.60 * L2) * (0.72 + 0.28 * Math.sin(t * 2.7)) * bMul, 0, 1);
    var len1 = ts.r * (4.6 + 0.6 * Math.sin(t * 1.9)) * (1 + boost * 0.22);
    var len2 = ts.r * (5.2 + 0.7 * Math.sin(t * 1.6 + 0.8)) * (1 + boost * 0.22);
    ctx.globalAlpha = fa;
    flareRay(ctx, ts.x, ts.y, len1, ts.r * 0.16, 0, 'rgba(255,235,175,0.85)');
    flareRay(ctx, ts.x, ts.y, len2, ts.r * 0.17, Math.PI / 2, 'rgba(255,235,175,0.85)');
    ctx.globalAlpha = fa * 0.62;
    flareRay(ctx, ts.x, ts.y, ts.r * (2.6 + 0.3 * Math.sin(t * 2.2)), ts.r * 0.10, Math.PI / 4, 'rgba(255,214,170,0.8)');
    flareRay(ctx, ts.x, ts.y, ts.r * (2.6 + 0.3 * Math.sin(t * 2.2 + 1)), ts.r * 0.10, -Math.PI / 4, 'rgba(255,214,170,0.8)');
    // 작은 회전 광선
    ctx.globalAlpha = fa * 0.32;
    ctx.fillStyle = 'rgba(255,240,200,1)';
    for (var ri = 0; ri < 4; ri++) {
      var ra = (REDUCED ? 0 : t * 0.22) + ri * Math.PI / 2 + 0.4;
      ctx.save();
      ctx.translate(ts.x, ts.y);
      ctx.rotate(ra);
      var rl = ts.r * (1.9 + 0.25 * Math.sin(t * 3 + ri));
      ctx.beginPath();
      ctx.moveTo(0, -rl); ctx.lineTo(ts.r * 0.07, 0); ctx.lineTo(0, rl); ctx.lineTo(-ts.r * 0.07, 0);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    // 꼭대기 별 잔상 고리
    ctx.globalAlpha = fa * 0.35;
    ctx.strokeStyle = 'rgba(255,236,180,1)';
    ctx.lineWidth = Math.max(1, ts.r * 0.035);
    var pr = (t * 0.45) % 1;
    ctx.beginPath(); ctx.arc(ts.x, ts.y, ts.r * (1.2 + pr * 3.4), 0, 6.283); ctx.stroke();
    ctx.restore();

    // ── 트리 전구: 리듬감 있는 그룹 점멸 ──
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    var bulbs = sceneData.bulbs;
    var bright = (1 - 0.72 * (1 - L2)) * (1 + boost * 0.55);
    for (i = 0; i < bulbs.length; i++) {
      var b = bulbs[i];
      var wave = 0.5 + 0.5 * Math.sin(t * b.sp + b.ph);
      var rhythm = 0.5 + 0.5 * Math.sin(t * 2.35 - b.group * 1.26 + (b.group % 2) * 0.6);
      var fl2 = 0.55 * wave + 0.45 * rhythm;
      fl2 = fl2 * fl2;
      var alpha = b.depthF * bright * (0.14 + 0.80 * fl2);
      if (alpha < 0.025) continue;
      ctx.globalAlpha = Math.min(1, alpha);
      var sp = getHueGlow(b.color);
      var rad = b.r * (5.0 + 3.6 * fl2);
      ctx.drawImage(sp, b.x - rad, b.y - rad, rad * 2, rad * 2);
      // 색깔 있는 코어 (불빛 색이 뚜렷하게)
      ctx.globalAlpha = Math.min(1, alpha * 1.15);
      ctx.fillStyle = b.color;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r * (0.8 + 0.3 * fl2), 0, 6.283); ctx.fill();
      if (fl2 > 0.72) {
        ctx.globalAlpha = Math.min(1, alpha) * (fl2 - 0.72) * 2.4;
        ctx.strokeStyle = b.color;
        ctx.lineWidth = Math.max(0.7, b.r * 0.28);
        ctx.beginPath();
        ctx.moveTo(b.x - b.r * 3.2, b.y); ctx.lineTo(b.x + b.r * 3.2, b.y);
        ctx.moveTo(b.x, b.y - b.r * 3.2); ctx.lineTo(b.x, b.y + b.r * 3.2);
        ctx.stroke();
      }
    }
    // 오너먼트 반짝임
    var orns = sceneData.ornaments;
    for (i = 0; i < orns.length; i++) {
      var o = orns[i];
      var sg = Math.sin(t * 1.5 + o.ph);
      if (sg < 0.45) continue;
      var oa = L2 * (sg - 0.45) * 1.5 * (1 + boost * 0.5);
      if (oa < 0.02) continue;
      ctx.globalAlpha = Math.min(1, oa);
      var osp = getGlow(o.pal.glow);
      var orad = o.r * 2.6;
      ctx.drawImage(osp, o.x - orad, o.y - orad, orad * 2, orad * 2);
      if (o.glint) {
        var gs = o.r * (1.6 + 1.4 * (sg - 0.45));
        ctx.globalAlpha = Math.min(1, oa * 1.1);
        ctx.fillStyle = 'rgba(255,250,235,0.95)';
        starPath(ctx, o.x - o.r * 0.3, o.y - o.r * 0.36, gs, gs * 0.22, 4, 0);
        ctx.fill();
      }
    }
    ctx.restore();
    ctx.globalAlpha = 1;

    // ── 바닥의 따뜻한 빛 웅덩이 / 선물 금빛 반짝임 ──
    if (L2 > 0.02) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = L2 * (0.10 + 0.03 * Math.sin(t * 1.7)) * (1 + boost * 0.4);
      drawSoftEllipse(ctx, L.cx, L.baseY + H * 0.055, H * 0.60, H * 0.13, '255,205,130', 1);
      var glints = [
        { x: L.gift.red.x + L.gift.red.w * 0.05, y: L.gift.red.bottom - L.gift.red.bodyH - L.gift.red.lidH - L.gift.red.depth * 0.4, r: H * 0.030, ph: 0.4 },
        { x: L.gift.red.x - L.gift.red.w * 0.36, y: L.gift.red.bottom - L.gift.red.bodyH * 0.7, r: H * 0.020, ph: 2.1 },
        { x: L.gift.green.x + L.gift.green.w * 0.04, y: L.gift.green.bottom - L.gift.green.bodyH - L.gift.green.lidH, r: H * 0.022, ph: 3.4 },
        { x: L.gift.cream.x + L.gift.cream.w * 0.05, y: L.gift.cream.bottom - L.gift.cream.bodyH - L.gift.cream.lidH * 0.8, r: H * 0.018, ph: 4.8 },
        { x: L.gift.navy.x + L.gift.navy.w * 0.05, y: L.gift.navy.bottom - L.gift.navy.bodyH - L.gift.navy.lidH, r: H * 0.020, ph: 1.4 }
      ];
      for (i = 0; i < glints.length; i++) {
        var gl = glints[i];
        var gtw = Math.sin(t * 1.6 + gl.ph);
        if (gtw < 0.45) continue;
        var ga2 = (gtw - 0.45) * 1.8 * L2 * (1 + boost * 0.5);
        ctx.globalAlpha = Math.min(1, ga2);
        ctx.fillStyle = 'rgba(255,248,220,0.95)';
        starPath(ctx, gl.x, gl.y, gl.r * (0.7 + 0.6 * (gtw - 0.45) * 2), gl.r * 0.18, 4, 0);
        ctx.fill();
        var gg = getGlow('#ffe6a8');
        ctx.globalAlpha = Math.min(1, ga2 * 0.55);
        ctx.drawImage(gg, gl.x - gl.r * 2.2, gl.y - gl.r * 2.2, gl.r * 4.4, gl.r * 4.4);
      }
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  /* 캐시용 장면 프레임: 꺼진 장면 + (켜진 장면) */
  function renderSceneFrame() {
    var c = off.sceneFrame.ctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalAlpha = 1;
    c.globalCompositeOperation = 'source-over';
    c.clearRect(0, 0, off.sceneFrame.canvas.width, off.sceneFrame.canvas.height);
    c.drawImage(off.sceneDark.canvas, 0, 0);
    var L2 = easeOutCubic(clamp(state.light, 0, 1));
    if (L2 > 0.001) {
      c.globalAlpha = L2;
      c.drawImage(off.sceneLit.canvas, 0, 0);
      c.globalAlpha = 1;
    }
    sceneFrameReady = true;
    lastLightDrawn = state.light;
  }

  function drawFrame(t, dt) {
    var L = layout, w = L.w, h = L.h;
    var dpr = L.dpr;
    var L2 = easeOutCubic(clamp(state.light, 0, 1));
    var needsScene = !sceneFrameReady || state.light !== lastLightDrawn;
    if (needsScene) renderSceneFrame();

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(off.sky.canvas, 0, 0, w, h);

    drawAurora(ctx, t);
    drawStars(ctx, t);
    drawConstellations(ctx, t);
    drawMeteors(ctx);

    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(off.sceneFrame.canvas, 0, 0, w, h);

    drawTwinkles(t, L2);
    drawBokeh(t);
    drawSnow();
    drawBurst();
    drawConfetti();

    // 열 때의 환한 섬광
    if (state.flash > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = state.flash * 0.42;
      var fx = L.cx, fy = L.topStar.y + L.H * 0.28, fr = L.H * 0.95;
      var fg = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr);
      fg.addColorStop(0, 'rgba(255,238,196,1)');
      fg.addColorStop(0.35, 'rgba(255,205,130,0.4)');
      fg.addColorStop(1, 'rgba(255,180,90,0)');
      ctx.fillStyle = fg;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      ctx.globalAlpha = 1;
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    if (!lastT) lastT = now;
    var dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    time += dt;

    if (state.light < state.lightTarget) state.light = Math.min(state.lightTarget, state.light + dt * 0.95);
    else if (state.light > state.lightTarget) state.light = Math.max(state.lightTarget, state.light - dt * 0.95);
    if (state.boost > 0) state.boost = Math.max(0, state.boost - dt * 0.55);
    if (state.flash > 0) state.flash = Math.max(0, state.flash - dt * 1.5);

    if (!layout.H) return;
    updateSnow(dt);
    updateBokeh(dt);
    updateMeteors(dt);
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

  /* ───────────────────────────── 열기 / 불꽃놀이 ───────────────────────────── */
  var fwTimers = [];
  function clearFwTimers() {
    for (var i = 0; i < fwTimers.length; i++) clearTimeout(fwTimers[i]);
    fwTimers = [];
  }
  function scheduleFw(fn, delay) {
    fwTimers.push(setTimeout(function () {
      // 이미 지나간 타이머 정리
      for (var i = fwTimers.length - 1; i >= 0; i--) { if (fwTimers[i] === id) fwTimers.splice(i, 1); }
      fn();
    }, delay));
    var id = fwTimers[fwTimers.length - 1];
  }
  function fireworkSpots() {
    var w = layout.w;
    if (w >= 1100) return [[0.70, 0.24], [0.86, 0.30], [0.80, 0.14], [0.30, 0.20], [0.92, 0.48], [0.29, 0.42], [0.72, 0.42]];
    if (w >= 700) return [[0.14, 0.32], [0.86, 0.30], [0.20, 0.54], [0.80, 0.52], [0.50, 0.09], [0.12, 0.60], [0.88, 0.58]];
    return [[0.10, 0.46], [0.90, 0.44], [0.13, 0.60], [0.87, 0.58], [0.08, 0.28], [0.92, 0.26], [0.18, 0.68]];
  }
  function fireworkShow(big) {
    var L = layout;
    if (!L.H) return;
    var hor = L.horizon;
    var spots = fireworkSpots();
    var order = big ? [0, 1, 2, 3, 4, 5, 6] : [1, 0, 2, 3, 4];
    var gap = big ? 215 : 200;
    var maxN = big ? 7 : 5;
    for (var i = 0; i < maxN; i++) {
      (function (n) {
        var sp = spots[order[n]] || spots[0];
        var x = L.w * sp[0] + (Math.random() - 0.5) * L.w * 0.04;
        var y = Math.min(hor * 0.94, hor * sp[1] + (Math.random() - 0.5) * hor * 0.05);
        var mid = (L.w < 700) ? 0.82 : 0.95;
        scheduleFw(function () {
          if (!layout.H) return;
          spawnBurst(x, y, 66 + Math.random() * 36, (0.86 + Math.random() * 0.28) * mid, { pal: FW_PALETTES[(n + (big ? 0 : 2)) % FW_PALETTES.length] });
          if (n === 2 || n === 5) {
            scheduleFw(function () {
              spawnBurst(x + (Math.random() - 0.5) * 60, y - L.H * 0.08, 40, mid * 0.76, { pal: FW_PALETTES[(n + 3) % FW_PALETTES.length] });
            }, 150);
          }
        }, 80 + n * gap + Math.random() * 80);
      })(i);
    }
  }

  function doBurstWaves(small) {
    var L = layout;
    if (!L.H) return;
    var k = REDUCED ? 0.45 : 1;
    if (small) {
      spawnBurst(L.star.x, L.star.y, 46, 0.62, { pal: FW_PALETTES[0] });
      spawnConfetti(34, { area: 120, x: L.cx, y: L.topStar.y + L.H * 0.25 });
      fireworkShow(false);
      return;
    }
    // 별 클릭: 별·트리 꼭대기·양옆 폭발 + 하늘 곳곳 불꽃놀이
    spawnBurst(L.star.x, L.star.y, Math.round(130 * k), 1, { pal: FW_PALETTES[0] });
    spawnBurst(L.star.x, L.star.y, Math.round(40 * k), 0.8, { pal: FW_PALETTES[1] });
    setTimeout(function () {
      if (!layout.H) return;
      spawnBurst(L.cx, L.topStar.y, Math.round(92 * k), 0.92, { pal: FW_PALETTES[4] });
      spawnConfetti(70, { area: Math.min(layout.w * 0.5, 420), x: L.cx, y: L.topStar.y + L.H * 0.22 });
    }, 220);
    setTimeout(function () {
      if (!layout.H) return;
      spawnBurst(L.cx - L.H * 0.36, L.baseY - L.H * 0.32, Math.round(54 * k), 0.75, { pal: FW_PALETTES[2] });
      spawnBurst(L.cx + L.H * 0.38, L.baseY - L.H * 0.36, Math.round(54 * k), 0.75, { pal: FW_PALETTES[3] });
    }, 460);
    spawnConfetti(90, {});
    fireworkShow(true);
  }

  function openCard() {
    if (!state.opened) {
      state.opened = true;
      document.body.classList.add('opened');
      state.lightTarget = 1;
      state.boost = 1;
      state.flash = 1;
      els.message.setAttribute('aria-hidden', 'false');
      els.starBtn.setAttribute('aria-label', '별을 다시 눌러 불꽃놀이 보기');
      doBurstWaves(false);
      if (!startCarol(true)) playJingle();
      playFireworksCrackle();
      setTimeout(function () {
        els.shareCue.classList.add('show');
        syncCue();
      }, 1500);
      try { els.msgTitle.focus({ preventScroll: true }); } catch (e) {}
    } else {
      state.boost = 1;
      els.starBtn.setAttribute('aria-label', '별을 다시 눌러 불꽃놀이 보기');
      doBurstWaves(true);
      playSparkle();
      playFireworksCrackle();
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
    if (state.soundOn) {
      // 꺼져 있던 캐롤을 이어서(처음이면 처음부터) 부드럽게 재생
      if (!startCarol(false)) { ensureAudio(); bell(880, 0, 0.5, 0.07); bell(1174.7, 0.07, 0.5, 0.05); }
    } else {
      stopCarol();
    }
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
    if (layout.H) spawnBurst(layout.cx, layout.topStar.y, 28, 0.55, { pal: FW_PALETTES[0] });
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
      text: '2026년이 이제 7일이 남았네요. 잘 마무리 하시고 뜻깊은 연말 보내세요. 메리 크리스마스~♡ 행복한 성탄절 되세요. from ' + state.name,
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
    initCarol();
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

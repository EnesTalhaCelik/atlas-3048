import {
  TARGET, MAIN_LIMIT, createFlight, advance, press, canBrake, canDrogue, timeScale, score,
} from './sim.js';

const TEXT = {
  tr: {
    alt: 'İrtifa', speed: 'Hız', estimate: 'Tahmini tepe', apogee: 'Tepe', other: 'EN', otherLabel: 'Switch to English',
    brief: 'Hedef tam 3.048 metre. Motor seni biraz fazla yukarı atacak, gerisi sende.',
    step1: 'Ateşle ve motorun susmasını bekle.',
    step2: 'Hava frenini basılı tutup tahmini tepeyi 3.048 metreye indir. Kaybettiğin irtifa geri gelmez.',
    step3: 'Hız sıfıra inince ilk paraşütü, 450 metrede ana paraşütü aç.',
    about: 'Boşluk tuşu, fare veya dokunma ile oynanır. Atlas, Volans Roket Takımı’nın IREC 2027 roketi. Oyundaki fizik basitleştirilmiştir.',
    rowApogee: 'Tepe irtifası', rowDrogue: 'İlk paraşüt', rowMain: 'Ana paraşüt',
    ignite: 'Ateşle', burning: 'Motor yanıyor', brake: 'Hava freni', brakeHint: 'Basılı tut',
    drogue: 'İlk paraşütü aç', drogueHint: 'Hız sıfıra yakınken',
    main: 'Ana paraşütü aç', mainHint: '450 metrede', landing: 'İniyor', falling: 'Paraşüt yırtıldı', again: 'Tekrar uç',
    v: {
      perfect: 'Kusursuz uçuş', great: 'Hakemler not aldı', good: 'Temiz uçuş', ok: 'Roket sağlam, irtifa tartışılır',
      hard: 'Sert iniş', crash: 'Atlas yere çakıldı',
    },
    off: (d) => d === 0 ? 'tam hedefte' : d > 0 ? `hedefin ${n(d)} m üstü` : `hedefin ${n(-d)} m altı`,
    drogueAt: v => `${n(v)} m/s hızda açıldı`, torn: v => `${n(v)} m/s hızda yırtıldı`, never: 'açılmadı',
    mainAt: (h, x) => `${n(h)} metrede açıldı, rampadan ${n(x)} m uzağa indi`,
    best: (b, isNew) => isNew ? `Yeni rekorun: ${b}` : `Rekorun: ${b}`,
  },
  en: {
    alt: 'Altitude', speed: 'Speed', estimate: 'Est. apogee', apogee: 'Apogee', other: 'TR', otherLabel: 'Türkçeye geç',
    brief: 'The target is exactly 3,048 metres. The motor will throw you a little too high. The rest is up to you.',
    step1: 'Ignite and wait for the motor to burn out.',
    step2: 'Hold the air brake to bring the estimated apogee down to 3,048 m. Height you lose does not come back.',
    step3: 'Open the drogue when speed reaches zero, and the main parachute at 450 m.',
    about: 'Play with the space bar, mouse or touch. Atlas is Volans Rocket Team’s rocket for IREC 2027. The physics here is simplified.',
    rowApogee: 'Apogee', rowDrogue: 'Drogue parachute', rowMain: 'Main parachute',
    ignite: 'Ignite', burning: 'Motor burning', brake: 'Air brake', brakeHint: 'Hold',
    drogue: 'Open the drogue', drogueHint: 'When speed is near zero',
    main: 'Open the main', mainHint: 'At 450 m', landing: 'Coming down', falling: 'The drogue tore', again: 'Fly again',
    v: {
      perfect: 'Flawless flight', great: 'The judges took notes', good: 'Clean flight', ok: 'Rocket intact, altitude debatable',
      hard: 'Hard landing', crash: 'Atlas hit the ground',
    },
    off: d => d === 0 ? 'exactly on target' : d > 0 ? `${n(d)} m above target` : `${n(-d)} m below target`,
    drogueAt: v => `opened at ${n(v)} m/s`, torn: v => `tore at ${n(v)} m/s`, never: 'never opened',
    mainAt: (h, x) => `opened at ${n(h)} m, landed ${n(x)} m from the rail`,
    best: (b, isNew) => isNew ? `New personal best: ${b}` : `Personal best: ${b}`,
  },
};

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const store = {
  get: k => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
let lang = params.get('lang') || store.get('atlas-lang') || (navigator.language.startsWith('tr') ? 'tr' : 'en');
if (!TEXT[lang]) lang = 'en';
let L = TEXT[lang];
const n = v => Math.round(v).toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US');

const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const newSeed = () => params.has('seed') ? Number(params.get('seed')) : Math.floor(Math.random() * 2 ** 32);
let flight = createFlight(newSeed());
let holding = false;
let smoke = [];
let shownPhase = '';
let clock = 0;
let readyAgainAt = 0;

// ---------- interface ----------
function applyLanguage() {
  L = TEXT[lang];
  document.documentElement.lang = lang;
  document.querySelectorAll('[data-t]').forEach(el => { el.textContent = L[el.dataset.t]; });
  $('lang').textContent = L.other;
  $('lang').setAttribute('aria-label', L.otherLabel);
  shownPhase = '';
  if (flight.phase === 'done') showResult(false);
}

function actionState() {
  switch (flight.phase) {
    case 'pad': return [L.ignite, '', true];
    case 'boost': return [L.burning, '', false];
    case 'coast': return canDrogue(flight) ? [L.drogue, L.drogueHint, true] : [L.brake, L.brakeHint, true];
    case 'drogue': return [L.main, L.mainHint, true];
    case 'main': return [L.landing, '', false];
    case 'ballistic': return [L.falling, '', false];
    default: return [L.again, '', true];
  }
}

function updateHud() {
  $('alt').textContent = `${n(flight.h)} m`;
  $('speed').textContent = `${n(flight.phase === 'done' ? 0 : Math.abs(flight.v))} m/s`;
  const climbing = flight.phase === 'pad' || flight.phase === 'boost' || (flight.phase === 'coast' && flight.v > 0);
  $('thirdLabel').textContent = climbing ? L.estimate : L.apogee;
  $('third').textContent = !climbing ? `${n(flight.apogee)} m` : flight.estimate ? `${n(flight.estimate)} m` : '–';
  const [label, hint, enabled] = actionState();
  const key = label + hint;
  if (key !== shownPhase) {
    shownPhase = key;
    const b = $('action');
    b.textContent = label;
    if (hint) { const s = document.createElement('small'); s.textContent = hint; b.append(s); }
    b.setAttribute('aria-disabled', String(!enabled));
    $('live').textContent = `${label}. ${hint}`;
  }
  $('action').classList.toggle('held', holding && canBrake(flight));
}

function showResult(fresh) {
  const s = score(flight);
  const old = Number(store.get('atlas-best') || 0);
  const isNew = fresh && s.total > old;
  if (isNew) store.set('atlas-best', String(s.total));
  const verdict = flight.outcome === 'crash' ? 'crash' : flight.outcome === 'hard' ? 'hard'
    : s.total >= 960 ? 'perfect' : s.total >= 880 ? 'great' : s.total >= 700 ? 'good' : 'ok';
  $('verdict').textContent = L.v[verdict];
  $('total').textContent = s.total;
  $('dApogee').textContent = `${n(flight.apogee)} m, ${L.off(Math.round(flight.apogee) - TARGET)}`;
  $('dDrogue').textContent = flight.drogueSpeed === null ? L.never
    : flight.drogueSpeed > 70 ? L.torn(flight.drogueSpeed) : L.drogueAt(flight.drogueSpeed);
  $('dMain').textContent = flight.mainAlt === null ? L.never : L.mainAt(flight.mainAlt, Math.abs(flight.x));
  $('pApogee').textContent = `${s.apogee} / 500`;
  $('pDrogue').textContent = `${s.drogue} / 250`;
  $('pMain').textContent = `${s.main} / 250`;
  $('best').textContent = L.best(Math.max(old, s.total), isNew);
  $('result').hidden = false;
}

function down() {
  if (holding) return;
  holding = true;
  if (flight.phase === 'done') {
    if (performance.now() < readyAgainAt) return;   // ignore a tap meant for the parachute
    flight = createFlight(newSeed());
    smoke = [];
    $('result').hidden = true;
    return;
  }
  if (press(flight) === 'ignite') $('intro').hidden = true;
}
const up = () => { holding = false; };

addEventListener('pointerdown', e => {
  if (e.button || e.target.closest('.card, .lang')) return;
  down();
});
addEventListener('pointerup', up);
addEventListener('pointercancel', up);
addEventListener('blur', up);
addEventListener('contextmenu', e => { if (!e.target.closest('.card')) e.preventDefault(); });
addEventListener('keydown', e => {
  if (e.code !== 'Space' && e.code !== 'Enter') return;
  if (e.target.closest('.lang, a')) return;
  e.preventDefault();
  if (!e.repeat) down();
});
addEventListener('keyup', e => { if (e.code === 'Space' || e.code === 'Enter') up(); });
// Assistive technology activates the button with a click and no pointer event.
$('action').addEventListener('click', e => { if (e.detail === 0 && !holding) { down(); up(); } });
$('lang').addEventListener('click', () => {
  lang = lang === 'tr' ? 'en' : 'tr';
  store.set('atlas-lang', lang);
  applyLanguage();
});

// ---------- drawing ----------
const NAVY = '#191970', BLUE = '#0000b8', PAPER = '#f4f6fd';
const canvas = $('sky');
const c = canvas.getContext('2d');
let W = 0, H = 0;
function resize() {
  const d = Math.min(devicePixelRatio || 1, 2);
  W = innerWidth; H = innerHeight;
  canvas.width = W * d; canvas.height = H * d;
  c.setTransform(d, 0, 0, d, 0, 0);
}
addEventListener('resize', resize);

const PX = 0.62;                       // pixels per metre
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const SKY = [[0, [244, 246, 253]], [900, [203, 213, 247]], [1700, [112, 128, 226]], [2400, [26, 30, 178]], [3100, [14, 14, 92]], [3900, [6, 6, 44]]];
function skyColour(h) {
  if (h <= 0) return SKY[0][1];
  for (let i = 1; i < SKY.length; i++) {
    const [h1, c1] = SKY[i], [h0, c0] = SKY[i - 1];
    if (h < h1) return mix(c0, c1, (h - h0) / (h1 - h0));
  }
  return SKY.at(-1)[1];
}
const ink = h => h > 1450 ? '#ffffff' : NAVY;

function star(x, y, r, fill) {
  c.beginPath();
  c.moveTo(x, y - r);
  for (const [dx, dy] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) c.quadraticCurveTo(x, y, x + dx * r, y + dy * r);
  c.fillStyle = fill; c.fill();
}
const STARS = (() => {
  const r = createFlight(77).rand;
  return Array.from({ length: 70 }, () => ({ x: r(), h: 2150 + r() * 2300, s: 1.5 + r() * r() * 7 }));
})();

function drawSky(yOf, top, bottom) {
  const step = 250;
  c.fillStyle = `rgb(${skyColour(Math.max(0, Math.floor(bottom / step) * step))})`;
  c.fillRect(0, 0, W, H);
  const first = Math.max(0, Math.floor(bottom / step)), last = Math.ceil(top / step) + 1;
  // Each band ends in a shallow arc, like the lines inside the Volans globe.
  for (let k = first; k <= last; k++) {
    const y = yOf(k * step), sag = Math.min(70, W * 0.06);
    c.beginPath(); c.moveTo(0, y + sag); c.quadraticCurveTo(W / 2, y - sag, W, y + sag);
    c.lineTo(W, -10); c.lineTo(0, -10); c.closePath();
    c.fillStyle = `rgb(${skyColour(k * step)})`; c.fill();
    c.beginPath(); c.moveTo(0, y + sag); c.quadraticCurveTo(W / 2, y - sag, W, y + sag);
    c.globalAlpha = 0.28; c.strokeStyle = ink(k * step); c.lineWidth = 1.5; if (k) c.stroke();
    c.globalAlpha = 1;
  }
  for (const s of STARS) {
    const y = yOf(s.h);
    if (y > -10 && y < H + 10) star(s.x * W, y, s.s, s.h > 2500 ? '#fff' : '#cfd6ff');
  }
}

function marker(y, label, colour, strong) {
  c.strokeStyle = colour; c.lineWidth = strong ? 2.5 : 1.5;
  c.setLineDash(strong ? [] : [9, 7]);
  c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
  c.setLineDash([]);
  c.font = '700 16px "Chakra Petch", sans-serif';
  c.textAlign = 'left'; c.fillStyle = colour;
  c.fillText(label, 20, y - 9);
}

function pumpjack(x, y, s, t) {
  c.save(); c.translate(x, y); c.scale(s, s);
  c.strokeStyle = NAVY; c.lineWidth = 2 / s; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(-13, 0); c.lineTo(0, -38); c.lineTo(13, 0); c.moveTo(-7, -17); c.lineTo(7, -17); c.stroke();
  c.translate(0, -38); c.rotate(calm ? 0.1 : Math.sin(t * 1.1 + x) * 0.2);
  c.beginPath(); c.moveTo(-30, 0); c.lineTo(28, 0); c.stroke();
  c.beginPath(); c.arc(16, 0, 14, -0.75, 0.75); c.stroke();
  c.fillStyle = NAVY; c.fillRect(-36, -4, 9, 13);
  c.restore();
}

function drawGround(y, railX) {
  if (y > H + 80) return;
  c.fillStyle = PAPER; c.fillRect(0, y, W, H - y + 10);
  c.strokeStyle = NAVY; c.lineWidth = 2;
  c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke();
  c.globalAlpha = 0.35; c.lineWidth = 1.5;
  for (let i = 1; i < 6; i++) {
    c.beginPath(); c.moveTo(0, y + i * i * 7); c.quadraticCurveTo(W / 2, y + i * i * 7 - 6, W, y + i * i * 7); c.stroke();
  }
  c.globalAlpha = 1;
  pumpjack(railX + W * 0.27, y, 1, clock);
  pumpjack(railX + W * 0.36, y, 0.66, clock);
  pumpjack(railX - W * 0.42, y, 0.8, clock);
  // launch rail
  c.lineWidth = 2.5; c.strokeStyle = NAVY;
  c.beginPath(); c.moveTo(railX + 15, y); c.lineTo(railX + 15, y - 212); c.stroke();
  c.lineWidth = 1.5;
  c.beginPath(); c.moveTo(railX - 24, y); c.lineTo(railX + 15, y - 40); c.lineTo(railX + 50, y); c.stroke();
}

const edge = () => ink(flight.h);
const LEN = 176, R = 7.5;              // rocket body in pixels
function noseAndBody(from, to) {
  c.beginPath(); c.rect(-R, from, R * 2, to - from);
  c.fillStyle = '#fff'; c.fill(); c.stroke();
}
function nose(y) {
  c.beginPath(); c.moveTo(-R, y); c.quadraticCurveTo(-R, y - 24, 0, y - 42); c.quadraticCurveTo(R, y - 24, R, y); c.closePath();
  c.fillStyle = BLUE; c.fill(); c.stroke();
}
function fins(y) {
  for (const s of [-1, 1]) {
    c.beginPath(); c.moveTo(s * R, y - 32); c.lineTo(s * (R + 15), y - 10); c.lineTo(s * (R + 15), y + 3); c.lineTo(s * R, y - 2); c.closePath();
    c.fillStyle = BLUE; c.fill(); c.stroke();
  }
}
function name(y) {
  c.save(); c.translate(0, y); c.rotate(-Math.PI / 2);
  c.font = '700 11px "Chakra Petch", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = NAVY; c.fillText('ATLAS', 0, 0.5); c.restore();
}

// The motor plume is the tail from the Volans logo: a blue fan with fine white rays.
function plume(y, power) {
  const flick = calm ? 1 : 0.93 + 0.07 * Math.sin(clock * 47) + 0.04 * Math.sin(clock * 91);
  const len = 250 * power * flick, w = 50 * power;
  c.save(); c.translate(0, y);
  const g = c.createLinearGradient(0, 0, 0, len);
  g.addColorStop(0, '#05052e'); g.addColorStop(0.75, '#0000c8'); g.addColorStop(1, '#2a3cff');
  c.beginPath(); c.moveTo(-2, 0); c.quadraticCurveTo(-w * 0.22, len * 0.5, -w, len * 0.93);
  c.quadraticCurveTo(0, len * 1.1, w, len * 0.93); c.quadraticCurveTo(w * 0.22, len * 0.5, 2, 0); c.closePath();
  c.fillStyle = g; c.fill(); c.strokeStyle = PAPER; c.lineWidth = 2; c.stroke();
  c.lineWidth = 1.8;
  for (const k of [-0.45, 0, 0.45]) {
    c.beginPath(); c.moveTo(0, 12); c.quadraticCurveTo(w * k * 0.22, len * 0.45, w * k, len * 0.8); c.stroke();
  }
  c.restore();
}

function rocket(x, y, tilt) {
  c.save(); c.translate(x, y); c.rotate(tilt);
  if (flight.phase === 'boost') plume(0, Math.min(1, flight.t * 4 + 0.2) * Math.min(1, (3.3 - flight.t) * 4 + 0.15));
  c.strokeStyle = edge(); c.lineWidth = 1.8; c.lineJoin = 'round';
  if (flight.brake > 0.02) {
    for (const s of [-1, 1]) {
      c.save(); c.translate(s * R, -66); c.rotate(-s * flight.brake * 1.15);
      c.fillStyle = '#ffb000'; c.beginPath(); c.rect(s > 0 ? 0 : -5, 0, 5, 30); c.fill(); c.stroke(); c.restore();
    }
  }
  fins(0);
  noseAndBody(-(LEN - 42), 0);
  nose(-(LEN - 42));
  c.fillStyle = BLUE; c.fillRect(-R, -44, R * 2, 5);
  name(-88);
  c.restore();
}

function canopy(x, y, w) {
  const h = w * 0.52;
  c.save(); c.translate(x, y); c.lineJoin = 'round';
  const dome = () => { c.beginPath(); c.moveTo(-w / 2, 0); c.bezierCurveTo(-w / 2, -h * 1.3, w / 2, -h * 1.3, w / 2, 0); c.quadraticCurveTo(0, w * 0.1, -w / 2, 0); c.closePath(); };
  dome(); c.fillStyle = PAPER; c.fill();
  c.save(); dome(); c.clip();
  c.beginPath(); c.moveTo(0, -h); c.quadraticCurveTo(-w * 0.17, -h * 0.5, -w * 0.18, w * 0.1); c.lineTo(w * 0.18, w * 0.1); c.quadraticCurveTo(w * 0.17, -h * 0.5, 0, -h);
  c.fillStyle = BLUE; c.fill();
  c.strokeStyle = NAVY; c.lineWidth = 1.5;
  for (const k of [-0.36, -0.27, -0.18, 0.18, 0.27, 0.36]) {
    c.beginPath(); c.moveTo(0, -h); c.quadraticCurveTo(w * k, -h * 0.7, w * k, w * 0.1); c.stroke();
  }
  c.restore();
  dome(); c.strokeStyle = NAVY; c.lineWidth = 2; c.stroke();
  c.restore();
}

function descending(x, y) {
  const wide = flight.phase === 'main' || flight.mainAlt !== null;
  const sway = calm ? 0 : Math.sin(clock * 1.7) * 0.07;
  const landed = flight.phase === 'done';
  c.save(); c.translate(x, y);
  if (landed) {
    c.strokeStyle = NAVY; c.lineWidth = 1.8;
    c.save(); c.translate(-30, -9); c.rotate(-Math.PI / 2); fins(0); noseAndBody(-84, 0); name(-52); c.restore();
    c.save(); c.translate(92, -9); c.rotate(Math.PI / 2 - 0.05); noseAndBody(-30, 14); nose(-30); c.restore();
    c.beginPath(); c.moveTo(-114, -9); c.quadraticCurveTo(-128, -2, -142, -3); c.stroke();
    c.beginPath(); c.moveTo(-232, 0); c.quadraticCurveTo(-222, -22, -204, -14); c.quadraticCurveTo(-190, -30, -174, -15); c.quadraticCurveTo(-154, -20, -140, 0); c.closePath();
    c.fillStyle = PAPER; c.fill(); c.stroke();
    c.beginPath(); c.moveTo(-204, -14); c.quadraticCurveTo(-190, -30, -174, -15); c.lineTo(-166, 0); c.lineTo(-208, 0); c.closePath();
    c.fillStyle = BLUE; c.fill(); c.stroke();
    c.restore(); return;
  }
  c.rotate(sway);
  const w = wide ? 176 : 64, topY = -(wide ? 330 : 270);
  const line = flight.h > 1450 ? '#fff' : NAVY;
  c.strokeStyle = line; c.lineWidth = 1.2;
  for (const k of [-0.5, -0.18, 0.18, 0.5]) { c.beginPath(); c.moveTo(w * k, topY); c.lineTo(0, -178); c.stroke(); }
  c.beginPath(); c.moveTo(0, -178); c.quadraticCurveTo(-34, -140, -16, -98); c.moveTo(0, -178); c.quadraticCurveTo(30, -160, 34, -138); c.stroke();
  canopy(0, topY, w);
  c.strokeStyle = edge(); c.lineWidth = 1.8; c.lineJoin = 'round';
  c.save(); c.translate(-16, 0); c.rotate(-sway); fins(0); noseAndBody(-98, 0); name(-58); c.restore();
  c.save(); c.translate(34, -112); c.rotate(Math.PI - 0.3 - sway); noseAndBody(-10, 26); nose(-10); c.restore();
  c.restore();
}

function crashed(x, y) {
  c.save(); c.translate(x, y); c.rotate(0.16); c.strokeStyle = NAVY; c.lineWidth = 1.8; c.lineJoin = 'round';
  c.save(); c.translate(0, -112); c.rotate(Math.PI); fins(0); c.restore();
  noseAndBody(-112, 0);
  c.restore();
  c.strokeStyle = NAVY; c.lineWidth = 2; c.fillStyle = PAPER;
  c.beginPath(); c.moveTo(x - 60, y + 2); c.quadraticCurveTo(x - 26, y - 24, x - 8, y - 9); c.quadraticCurveTo(x + 14, y - 26, x + 62, y + 2); c.closePath(); c.fill(); c.stroke();
}

function drawTape() {
  const x = W - 26, y0 = H - 110, y1 = 110;
  if (y0 - y1 < 120) return;
  const y = h => y0 + (y1 - y0) * Math.min(1, h / 3500);
  c.lineWidth = 9; c.strokeStyle = PAPER; c.lineCap = 'round';
  c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke();
  c.lineWidth = 2; c.strokeStyle = NAVY;
  c.beginPath(); c.moveTo(x, y0); c.lineTo(x, y1); c.stroke(); c.lineCap = 'butt';
  c.font = '700 14px "Chakra Petch", sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle';
  for (const h of [MAIN_LIMIT, TARGET]) {
    const label = n(h), w = c.measureText(label).width;
    c.fillStyle = PAPER; c.fillRect(x - 24 - w, y(h) - 10, w + 10, 20);
    c.fillStyle = NAVY; c.fillText(label, x - 19, y(h) + 1);
    c.fillRect(x - 10, y(h) - 1.5, 20, 3);
  }
  c.textBaseline = 'alphabetic';
  star(x, y(flight.h), 14, PAPER); star(x, y(flight.h), 11, '#e08a00');
}

let camera = 0;
function draw(dt) {
  const goingDown = flight.v < 0 || flight.phase === 'drogue' || flight.phase === 'main' || flight.phase === 'done';
  const groundRoom = Math.min(130, H * 0.2);
  // Rocket tail position on screen: near the ground on the pad, centred in flight.
  const restY = H - groundRoom, flightY = goingDown ? Math.max(H * 0.68, Math.min(H * 0.9, 490)) : H * (flight.phase === 'boost' ? 0.52 : 0.6);
  const want = flight.phase === 'pad' ? restY : Math.max(flightY, Math.min(restY, restY - flight.h * PX));
  camera += (want - camera) * (camera ? Math.min(1, dt * 5) : 1);
  const tailY = flight.h * PX < restY - camera ? restY - flight.h * PX : camera;
  const yOf = h => tailY + (flight.h - h) * PX;
  const wide = W > 760;
  const x = wide ? W * 0.62 : W * 0.5;

  drawSky(yOf, flight.h + tailY / PX, flight.h - (H - tailY) / PX);
  marker(yOf(TARGET), `${n(TARGET)} m`, '#ffb000', true);
  marker(yOf(MAIN_LIMIT), `${n(MAIN_LIMIT)} m`, NAVY, false);

  const windShift = Math.max(-W * 0.3, Math.min(W * 0.3, -flight.x * 0.05));
  drawGround(yOf(0), x + (goingDown ? windShift : 0));

  if (flight.phase === 'boost' || (flight.phase === 'coast' && flight.v > 60)) {
    const last = smoke.at(-1);
    if (!last || flight.h - last.h > 26) smoke.push({ h: flight.h, r: flight.phase === 'boost' ? 13 : 5, k: smoke.length });
  }
  if (!goingDown) for (const p of smoke) {
    const y = Math.min(yOf(0) - p.r, yOf(p.h) + (p.r > 10 ? 60 : 12));   // rests on the ground
    if (y < -40 || y > H + 40 || yOf(p.h) < tailY + 4) continue;
    c.globalAlpha = 0.85; c.strokeStyle = ink(p.h); c.lineWidth = 1.5;
    c.beginPath(); c.arc(x + Math.sin(p.k * 2.4) * p.r * 0.6, y, p.r + Math.sin(p.k) * 3, 0, 7);
    c.fillStyle = `rgb(${mix(skyColour(p.h), [255, 255, 255], 0.55)})`; c.fill(); c.stroke(); c.globalAlpha = 1;
  }

  if (flight.phase === 'done' && flight.outcome === 'crash') crashed(x, tailY);
  else if (['drogue', 'main', 'done'].includes(flight.phase)) descending(x, tailY);
  else {
    const shake = flight.phase === 'boost' && !calm ? Math.sin(clock * 70) * 1.2 : 0;
    // The rocket tips over as it runs out of speed.
    const tip = flight.phase === 'pad' || flight.phase === 'boost' ? 0
      : flight.v > 45 ? 0 : Math.min(Math.PI, ((45 - flight.v) / 75) * Math.PI * 0.8);
    c.save(); c.beginPath(); c.rect(0, 0, W, Math.max(0, yOf(0))); c.clip();
    c.translate(x + shake, tailY - 80); c.rotate(tip); rocket(0, 80, 0); c.restore();
  }
  drawTape();
}

// ---------- loop ----------
let before = 0;
function frame(now) {
  const dt = Math.min(0.05, (now - before) / 1000 || 0);
  before = now;
  step(dt);
  requestAnimationFrame(frame);
}
function step(dt) {
  clock += dt;
  const wasDone = flight.phase === 'done';
  advance(flight, dt * timeScale(flight), holding);
  draw(dt);
  updateHud();
  if (!wasDone && flight.phase === 'done') { readyAgainAt = performance.now() + 700; showResult(true); }
}

applyLanguage();
resize();
// ?manual lets a test or recorder drive the game one frame at a time.
if (params.has('manual')) window.atlas = { step, down, up, get flight() { return flight; }, canBrake, canDrogue };
else requestAnimationFrame(frame);

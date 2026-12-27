// Flight model for Atlas 3048. No DOM access, so it can be tested with Node.
// Simplified 1-D physics. Length, mass and target altitude follow published
// figures for Atlas; thrust, drag and air-brake values are tuned for the game.

export const TARGET = 3048;      // m, 10,000 ft
export const MAIN_LIMIT = 450;   // m, ideal main parachute altitude
export const DROGUE_WINDOW = 40; // m/s, below this the button arms the drogue
const G = 9.81;
const DT = 1 / 120;
const DRY = 20.5, PROP = 4.5, BURN = 3.3;
const AREA = Math.PI * 0.075 ** 2;
const CD = 0.46, CD_BRAKE = 0.42;
const TEAR_SPEED = 70;           // m/s, drogue fails above this
const HARD_ALT = 120;            // m, main cannot fill below this
const V_DROGUE = 28, V_MAIN = 6;

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rho = h => 1.19 * Math.exp(-h / 8500);

export function createFlight(seed = 1) {
  const rand = rng(seed);
  return {
    rand,
    thrust: 2460 + rand() * 140,            // every motor is a little different
    wind: (3 + rand() * 6) * (rand() < 0.5 ? -1 : 1),
    phase: 'pad',                           // pad boost coast drogue main ballistic done
    t: 0, h: 0, v: 0, x: 0, brake: 0, apogee: 0,
    estimate: null, estimateIn: 0,
    drogueSpeed: null, mainAlt: null, outcome: null,
  };
}

function ascend(s, dt, brakeCommand) {
  const burning = s.t < BURN;
  const m = DRY + (burning ? PROP * (1 - s.t / BURN) : 0);
  const want = !burning && brakeCommand ? 1 : 0;
  s.brake += Math.max(-dt * 5, Math.min(dt * 5, want - s.brake)); // 0.2 s actuator
  const drag = 0.5 * rho(s.h) * (CD + CD_BRAKE * s.brake) * AREA * s.v * Math.abs(s.v);
  s.v += (((burning ? s.thrust : 0) - drag) / m - G) * dt;
  s.h += s.v * dt;
  s.t += dt;
}

export function predictApogee(s) {
  const p = { t: s.t, h: s.h, v: s.v, brake: s.brake, thrust: s.thrust };
  while (p.v > 0 || p.t < BURN) ascend(p, 0.02, false);
  return p.h;
}

export const canBrake = s => s.phase === 'coast' && s.v >= DROGUE_WINDOW;
export const canDrogue = s => s.phase === 'coast' && s.v < DROGUE_WINDOW;

// One press of the only control. Returns what it did, or null.
export function press(s) {
  if (s.phase === 'pad') { s.phase = 'boost'; return 'ignite'; }
  if (canDrogue(s)) {
    s.drogueSpeed = Math.abs(s.v);
    if (s.v < -TEAR_SPEED) { s.phase = 'ballistic'; return 'torn'; }
    s.phase = 'drogue';
    return 'drogue';
  }
  if (s.phase === 'drogue') { s.mainAlt = s.h; s.phase = 'main'; return 'main'; }
  return null;
}

function tick(s, holding) {
  if (s.phase === 'pad' || s.phase === 'done') return;
  if (s.phase === 'boost' || s.phase === 'coast' || s.phase === 'ballistic') {
    ascend(s, DT, holding && canBrake(s));
    s.x += s.wind * 0.15 * DT;
    if (s.phase === 'boost' && s.t >= BURN) s.phase = 'coast';
    if (s.phase === 'coast' && s.v > 0) {
      s.estimateIn -= DT;
      if (s.estimateIn <= 0) {
        // Telemetry is noisy at burnout and sharpens towards apogee.
        const sigma = 4 + 60 * Math.min(1, s.v / 300);
        s.estimate = predictApogee(s) + (s.rand() + s.rand() - 1) * sigma;
        s.estimateIn = 0.7;
      }
    }
  } else {
    const terminal = s.phase === 'main' ? V_MAIN : V_DROGUE;
    const rate = s.phase === 'main' ? 1.6 : 1.2;
    s.v += (-terminal - s.v) * Math.min(1, rate * DT);
    s.h += s.v * DT;
    s.x += s.wind * DT;
    s.t += DT;
  }
  s.apogee = Math.max(s.apogee, s.h);
  if (s.h <= 0) {
    s.h = 0;
    s.outcome = s.phase === 'main' && s.mainAlt >= HARD_ALT ? 'safe'
      : s.phase === 'main' ? 'hard' : 'crash';
    s.phase = 'done';
  }
}

export function advance(s, seconds, holding) {
  s.carry = (s.carry || 0) + seconds;
  while (s.carry >= DT) { tick(s, holding); s.carry -= DT; }
}

// Playback speed, so a flight of several minutes takes well under one.
export const timeScale = s =>
  s.phase === 'drogue' ? 9 : s.phase === 'main' ? 14 : s.phase === 'ballistic' ? 4 : 1.7;

export function score(s) {
  const clamp = v => Math.max(0, Math.min(1, v));
  const apogee = 500 * clamp(1 - Math.abs(s.apogee - TARGET) / 250);
  const drogue = s.drogueSpeed === null || s.drogueSpeed > TEAR_SPEED ? 0
    : 250 * clamp(1 - Math.max(0, s.drogueSpeed - 2) / 50);
  let main = 0;
  if (s.outcome === 'safe') {
    const off = s.mainAlt - MAIN_LIMIT;
    main = 250 * clamp(off > 0 ? 1 - off / 1000 : 1 + off / 600);
  }
  const parts = { apogee: Math.round(apogee), drogue: Math.round(drogue), main: Math.round(main) };
  return { ...parts, total: parts.apogee + parts.drogue + parts.main };
}

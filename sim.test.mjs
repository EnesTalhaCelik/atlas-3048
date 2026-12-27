import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlight, advance, press, predictApogee, canBrake, canDrogue, score, TARGET } from './sim.js';

const DT = 1 / 60;
// Flies a whole mission. The pilot only sees what the player sees.
function fly(seed, { brake = s => s.estimate > TARGET, drogueAt = 1, mainAt = 450 } = {}) {
  const s = createFlight(seed);
  press(s);
  for (let i = 0; i < 60 * 900 && s.phase !== 'done'; i++) {
    if (canDrogue(s) && s.v <= drogueAt) press(s);
    else if (s.phase === 'drogue' && s.h <= mainAt) press(s);
    advance(s, DT, canBrake(s) && brake(s));
  }
  return s;
}
const seeds = Array.from({ length: 200 }, (_, i) => i + 1);

test('without air brakes every motor overshoots, but not absurdly', () => {
  for (const seed of seeds) {
    const a = fly(seed, { brake: () => false }).apogee;
    assert.ok(a > TARGET + 40 && a < TARGET + 450, `seed ${seed}: ${a}`);
  }
});
test('holding the brake all the way always undershoots', () => {
  for (const seed of seeds) assert.ok(fly(seed, { brake: () => true }).apogee < TARGET - 150);
});
// Early telemetry is noisy, so a careful player leaves a margin until speed drops.
const careful = s => s.estimate > TARGET + s.v * 0.4;
test('a careful player scores high on every seed', () => {
  for (const seed of seeds) {
    const s = fly(seed, { brake: careful });
    assert.equal(s.outcome, 'safe');
    assert.ok(score(s).total > 900, `seed ${seed}: ${JSON.stringify(score(s))} ${s.apogee}`);
  }
});
test('a hasty player still gets a decent score', () => {
  for (const seed of seeds) assert.ok(score(fly(seed)).total > 700, `seed ${seed}`);
});
test('prediction matches the coast that follows', () => {
  const s = createFlight(5); press(s);
  while (s.phase === 'boost') advance(s, DT, false);
  const p = predictApogee(s);
  while (s.v > 0) advance(s, DT, false);
  assert.ok(Math.abs(p - s.apogee) < 6);
});
test('no drogue means a crash with no recovery points', () => {
  const s = fly(3, { drogueAt: -1e9 });
  assert.equal(s.outcome, 'crash');
  assert.equal(score(s).drogue + score(s).main, 0);
});
test('a very late drogue tears', () => {
  const s = fly(3, { drogueAt: -75 });
  assert.equal(s.outcome, 'crash');
  assert.equal(score(s).drogue, 0);
});
test('main too low is a hard landing, main too high loses points', () => {
  assert.equal(fly(3, { mainAt: 60 }).outcome, 'hard');
  assert.equal(score(fly(3, { mainAt: 60 })).main, 0);
  assert.ok(score(fly(3, { mainAt: 1200 })).main < 80);
});
test('pressing during boost does nothing', () => {
  const s = createFlight(1); press(s); advance(s, 1, true);
  assert.equal(press(s), null);
  assert.equal(s.brake, 0);
});
test('same seed gives the same flight', () => assert.equal(fly(9).apogee, fly(9).apogee));

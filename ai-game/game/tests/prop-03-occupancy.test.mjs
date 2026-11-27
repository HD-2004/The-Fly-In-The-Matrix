// Feature: night-shift-horror, Property 3: Bất biến chiếm dụng camera
// **Validates: Requirements 6.2, 6.4, 6.8, 6.9, 6.10, 15.4, 15.10, 15.18**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Game, CAM4_DEADLINE, MAX_CONCURRENT } from '../src/game.js';
import { mulberry32, opArb, applyOp } from './helpers.mjs';

// Tick dài hơn để chạm tới Roaming_Scare (CAM 4 bị phá sau ~16,5 s, Roaming_Scare đầu sau 10–20 s nữa).
const longTickArb = fc.record({ op: fc.constant('tick'), dt: fc.double({ min: 0.1, max: 2, noNaN: true }) });
const stepsArb = fc.array(fc.oneof({ arbitrary: opArb, weight: 4 }, { arbitrary: longTickArb, weight: 1 }),
  { minLength: 1, maxLength: 400, size: 'max' });

const scenarioArb = fc.oneof(
  fc.record({ night: fc.integer({ min: 1, max: 3 }), inject: fc.constant(false) }),
  fc.record({ night: fc.constant(3), inject: fc.constant(true) }),
);

function checkInvariants(g, i, op) {
  const where = `bước ${i} (${JSON.stringify(op)})`;
  assert.ok(g.anomalies.size <= MAX_CONCURRENT, `${where}: ${g.anomalies.size} Anomaly`);
  for (const cam of g.anomalies.keys()) {
    assert.ok(g.cfg.cams.includes(cam), `${where}: Anomaly trên CAM ${cam} ngoài cfg.cams`);
  }
  if (g.cam4.destroyed) assert.equal(g.anomalies.has(4), false, `${where}: Anomaly trên CAM 4 đã bị phá`);
  const active = g.roam?.active;
  if (active) {
    assert.equal(typeof active.cam, 'number', `${where}: roam.active không hợp lệ`);
    assert.equal(g.anomalies.has(active.cam), false, `${where}: CAM ${active.cam} vừa có Roaming_Scare vừa có Anomaly`);
  }
  // Tối đa 1 Roaming_Scare hiển thị: roam.active là một slot đơn (không phải mảng/tập hợp).
  assert.ok(active == null || !Array.isArray(active), `${where}: nhiều Roaming_Scare cùng lúc`);
}

test('Property 3: bất biến chiếm dụng camera sau mỗi thao tác', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 0xffffffff }), scenarioArb, stepsArb, (seed, sc, steps) => {
      const g = new Game(mulberry32(seed));
      g.startNight(sc.night);
      if (sc.inject) {
        g.anomalies.set(4, { age: CAM4_DEADLINE, caught: false, seenAt: null, variant: g.pickVariant(4), stage: null });
      }
      checkInvariants(g, 0, { op: 'start', ...sc });
      steps.forEach((op, i) => {
        applyOp(g, op);
        checkInvariants(g, i + 1, op);
      });
    }),
    { numRuns: 300 },
  );
});

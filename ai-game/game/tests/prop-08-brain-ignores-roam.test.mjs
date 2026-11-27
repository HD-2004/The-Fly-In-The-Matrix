// Feature: night-shift-horror, Property 8: Fly_Brain bỏ qua Roaming_Scare
// **Validates: Requirements 8.7**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Game, CAM4_DEADLINE, CAM4_TURN, ROAM_CAMS } from '../src/game.js';
import { mulberry32, collectEvents } from './helpers.mjs';

const STEP = 0.1;

// Đêm 3, không sinh Anomaly tự động, Night_Timer rất dài, CAM 4 đã bị phá.
function setupRoaming(seed) {
  const g = new Game(mulberry32(seed));
  g.startNight(3);
  g.timeLeft = 1e6;
  g.spawnTimer = 1e9;
  g.anomalies.set(4, {
    age: CAM4_DEADLINE, caught: false, seenAt: null,
    variant: g.pickVariant(4), stage: null,
  });
  const maxFrames = Math.ceil((CAM4_TURN + 1) / STEP);
  for (let i = 0; i < maxFrames && !g.cam4.destroyed; i++) g.update(STEP);
  assert.ok(g.cam4.destroyed, 'CAM 4 phải bị phá để có Roaming_Scare');
  assert.ok(g.roam, 'roam phải được khởi tạo');
  return g;
}

const stepArb = fc.record({
  dt: fc.double({ min: 0.001, max: 0.5, noNaN: true }),
  watch: fc.option(fc.constantFrom(1, 2, 3, 5), { nil: null }),
});

test('Property 8: Fly_Brain gắn trên camera có Roaming_Scare không bắt và không bị gỡ', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 0xffffffff }),
      fc.constantFrom(...ROAM_CAMS),
      fc.constantFrom('main', 'extra'),
      fc.array(stepArb, { minLength: 1, maxLength: 80 }),
      (seed, c, kind, steps) => {
        const g = setupRoaming(seed);
        assert.equal(g.anomalies.has(c), false);
        g.show(c, kind);
        const armedRes = g.toggleBrain(c);
        assert.equal(armedRes.ok, true, `toggleBrain(${c}) phải thành công`);
        assert.ok(g.armed.has(c));
        const events = collectEvents(g);

        for (const { dt, watch } of steps) {
          g.setWatching(watch);
          g.update(dt);
          // Chỉ kiểm khi Roaming_Scare còn hiển thị trên c và c không có Anomaly.
          if (g.roam?.active?.cam !== c || g.anomalies.has(c)) break;
          assert.equal(g.status, 'playing');
          assert.ok(g.armed.has(c), `armed phải còn chứa ${c}`);
          assert.equal(g.alerts.has(c), false);
          assert.equal(
            events.some((e) => e.type === 'brain' && e.data?.cam === c), false,
            `không được có sự kiện brain cho ${c}`,
          );
        }
      },
    ),
    { numRuns: 200 },
  );
});

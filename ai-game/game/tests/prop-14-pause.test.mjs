// Feature: night-shift-horror, Property 14: Tạm dừng giữ nguyên trạng thái
// **Validates: Requirements 15.5, 20.1, 20.2, 20.3**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Game, CAM3_DEADLINES } from '../src/game.js';
import { mulberry32, opsArb, applyOp } from './helpers.mjs';

// Ảnh chụp trạng thái theo design (Property 14), cộng các trường mà report/toggleBrain có thể đổi.
function snapshot(g) {
  return JSON.parse(JSON.stringify({
    status: g.status,
    timeLeft: g.timeLeft,
    anomalies: [...g.anomalies].map(([cam, a]) => [cam, { age: a.age, caught: a.caught, seenAt: a.seenAt, stage: a.stage }]),
    paralysis: g.paralysis,
    spawnTimer: g.spawnTimer,
    cam4: g.cam4,
    turnT: g.turnT,
    roam: g.roam,
    passer: g.passer,
    ghost: g.ghost,
    pending: g.pending,
    // JSON không giữ Infinity; đổi sang chuỗi để so sánh được.
    cooldown: String(g.cooldown),
    facingRear: g.facingRear,
    reported: g.reported,
    brainLeft: g.brainLeft,
    armed: [...g.armed].sort(),
    alerts: [...g.alerts].sort(),
  }));
}

const camArb = fc.integer({ min: 1, max: 5 });
const pausedOpArb = fc.oneof(
  fc.record({ op: fc.constant('tick'), dt: fc.double({ min: 0, max: 5, minExcluded: true, noNaN: true }) }),
  fc.record({ op: fc.constant('report'), cam: camArb }),
  fc.record({ op: fc.constant('brain'), cam: camArb }),
);

test('Property 14: trong lúc tạm dừng update/report/toggleBrain không đổi trạng thái; tiếp tục thì trạng thái bằng ảnh chụp', () => {
  const stats = { playing: 0, roam: 0, ghost: 0 };
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 0xffffffff }),
      fc.integer({ min: 1, max: 3 }),
      fc.boolean(), // Đêm 3: phá CAM 4 để có Roaming_Scare
      fc.boolean(), // mọi Night: đặt Anomaly CAM 3 sát CAM3_DEADLINES[night] để có Ghost_Visit
      opsArb({ minLength: 0, maxLength: 200 }),
      fc.array(pausedOpArb, { minLength: 1, maxLength: 50 }),
      (seed, night, destroy, paint, prelude, pausedOps) => {
        const g = new Game(mulberry32(seed));
        g.startNight(night);
        g.timeLeft = 1e4; // tránh hết giờ trong prelude
        if (night === 3 && destroy) g.destroyCam4();
        if (paint) {
          g.anomalies.set(3, { age: CAM3_DEADLINES[night] - 0.05, caught: false, seenAt: null, variant: g.pickVariant(3), stage: null });
        }
        for (const op of prelude) {
          if (g.status !== 'playing') break;
          applyOp(g, op);
        }
        if (g.status !== 'playing') return;
        stats.playing++;
        if (g.roam) stats.roam++;
        if (g.ghost) stats.ghost++;

        g.paused = true;
        const snap = snapshot(g);
        for (const op of pausedOps) {
          const res = applyOp(g, op);
          if (op.op !== 'tick') assert.deepEqual(res, { ok: false, reason: 'paused' }, `${op.op}(${op.cam}) phải bị chặn khi tạm dừng`);
          assert.deepEqual(snapshot(g), snap, `trạng thái đổi sau ${JSON.stringify(op)} khi tạm dừng`);
        }
        g.paused = false;
        assert.deepEqual(snapshot(g), snap, 'trạng thái sau khi tiếp tục phải bằng ảnh chụp lúc dừng');
      },
    ),
    { numRuns: 300 },
  );
  assert.ok(stats.playing > 0, 'không có lần chạy nào đang chơi');
  assert.ok(stats.roam > 0, 'không có lần chạy nào có Roaming_Scare/CAM4_Destroyed');
});

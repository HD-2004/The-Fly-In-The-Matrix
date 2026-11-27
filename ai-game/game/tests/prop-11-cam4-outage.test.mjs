// Feature: night-shift-horror, Property 11: Vòng đời CAM4_Destroyed
// **Validates: Requirements 15.2, 15.3, 15.5, 15.6, 15.7**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Game, CAM4_DEADLINE, CAM4_TURN, CAM4_OUTAGE } from '../src/game.js';
import { mulberry32 } from './helpers.mjs';

const EPS = 1e-6;
const STEP = 0.1;

// Ép Đêm 3, không sinh Anomaly tự động, Night_Timer rất dài.
function setup(seed) {
  const g = new Game(mulberry32(seed));
  g.startNight(3);
  g.timeLeft = 1e6;
  g.spawnTimer = 1e9;
  return g;
}

// Đặt Anomaly CAM 4 tuổi 15 (bị bỏ sót đủ hạn chót).
function injectCam4(g) {
  g.anomalies.set(4, {
    age: CAM4_DEADLINE, caught: false, seenAt: null,
    variant: g.pickVariant(4), stage: null,
  });
}

// Chạy bước STEP cho tới khi CAM 4 bị phá. Trả số khung đã chạy.
function runUntilDestroyed(g) {
  const maxFrames = Math.ceil((CAM4_TURN + 1) / STEP);
  for (let i = 1; i <= maxFrames; i++) {
    g.update(STEP);
    if (g.cam4.destroyed) return i;
  }
  assert.fail('CAM 4 không bị phá sau khi Anomaly CAM 4 quá 15 giây');
}

const dtsArb = fc.array(fc.double({ min: 0.001, max: 3, noNaN: true }), { minLength: 1, maxLength: 80 });

test('Property 11: CAM 4 mất đúng 60 giây, khôi phục sạch và lại bị phá bởi Anomaly mới', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 0xffffffff }), dtsArb, (seed, dts) => {
      const g = setup(seed);
      injectCam4(g);
      const frames = runUntilDestroyed(g);
      // Wax_Figure quay đầu trong CAM4_TURN giây (khung đầu chỉ đặt stage).
      assert.ok((frames - 1) * STEP >= CAM4_TURN - EPS, `phá quá sớm: ${frames} khung`);
      assert.equal(g.isActive(4), false);
      assert.equal(g.anomalies.has(4), false);

      // Khung phá CAM 4 không trừ dt vào outage: đủ 60 giây kể từ lúc phá.
      assert.equal(g.cam4.outage, CAM4_OUTAGE);
      let s = 0;
      const check = () => {
        if (Math.abs(s - CAM4_OUTAGE) < EPS) return; // biên dấu phẩy động
        if (s < CAM4_OUTAGE) {
          assert.equal(g.isActive(4), false, `s=${s}: CAM 4 phải tắt`);
          assert.ok(Math.abs(g.cam4.outage - (CAM4_OUTAGE - s)) < EPS,
            `s=${s}: outage=${g.cam4.outage}, mong ${CAM4_OUTAGE - s}`);
        } else {
          assert.equal(g.isActive(4), true, `s=${s}: CAM 4 phải hoạt động lại`);
          assert.equal(g.roam, null, `s=${s}: roam phải null`);
        }
      };
      check();
      for (const dt of dts) {
        g.update(dt);
        s += dt;
        assert.equal(g.status, 'playing');
        check();
      }

      if (s > CAM4_OUTAGE + EPS) {
        // Luật 15 giây áp dụng lại cho Anomaly CAM 4 mới (Req 15.7).
        injectCam4(g);
        runUntilDestroyed(g);
        assert.equal(g.isActive(4), false);
        assert.equal(g.cam4.outage, CAM4_OUTAGE);
      }
    }),
    { numRuns: 200 },
  );
});

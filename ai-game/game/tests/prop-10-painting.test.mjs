// Feature: night-shift-horror, Property 10: Khoản trừ Painting_Woman và Bad_Ending_3
// **Validates: Requirements 14.4, 14.6, 14.7, 17.7**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Game, NIGHTS, CAM3_DEADLINE, PAINTING_EVENT, PAINTING_PENALTY, PARALYSIS } from '../src/game.js';
import { mulberry32, collectEvents } from './helpers.mjs';

const DT = 0.125; // số nhị phân chính xác: age, painting.t và timeLeft không lệch do làm tròn
const PAINT_STEPS = PAINTING_EVENT / DT; // số khung từ painting_start tới painting_end
const DURATION = NIGHTS[2].duration;
const NEED = NIGHTS[2].need;

// T = timeLeft ngay trước khoản trừ. Bội của 1/8 (có biên 15, 15.125, 0.125) cộng số thực bất kỳ.
const maxT = DURATION - PAINTING_EVENT - DT;
const tArb = fc.oneof(
  fc.constantFrom(PAINTING_PENALTY, PAINTING_PENALTY + DT, DT, PAINTING_PENALTY - DT),
  fc.integer({ min: 1, max: Math.floor(maxT / DT) }).map((k) => k * DT),
  fc.double({ min: 0.01, max: maxT, noNaN: true }),
);

test('Property 10: khoản trừ Painting_Woman 15 giây và Bad_Ending_3', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 0xffffffff }),
      tArb,
      fc.integer({ min: 0, max: NEED - 1 }),
      (seed, T, reported) => {
        const g = new Game(mulberry32(seed));
        const events = collectEvents(g);
        g.startNight(3);
        g.spawnTimer = 1e9; // không sinh Anomaly khác
        g.reported = reported;
        // Anomaly CAM 3 sẽ chạm hạn 20 giây ở khung đầu tiên.
        g.anomalies.set(3, { age: CAM3_DEADLINE - DT, caught: false, seenAt: null, variant: g.pickVariant(3), stage: null });
        // Khung đầu + PAINT_STEPS khung của sự kiện, Night_Timer vẫn chạy.
        g.timeLeft = T + DT + PAINTING_EVENT;

        g.update(DT);
        assert.equal(g.anomalies.get(3)?.stage, 'painting', 'Painting_Woman phải bắt đầu');
        assert.ok(events.some((e) => e.type === 'painting_start'));

        let before = null;
        for (let i = 0; i < PAINT_STEPS && before == null; i++) {
          const expected = g.timeLeft - DT; // đúng phép trừ update thực hiện
          g.update(DT);
          if (events.some((e) => e.type === 'painting_end')) before = expected;
        }
        assert.ok(before != null, 'Painting_Woman phải kết thúc sau 3 giây');
        assert.ok(before > 0);

        assert.equal(g.paralysis, PARALYSIS, 'Paralysis = 5');
        assert.equal(g.anomalies.has(3), false, 'Anomaly CAM 3 bị xóa');
        assert.equal(g.reported, reported, 'reported không đổi');
        assert.equal(g.painting, null);

        const lost = () => events.filter((e) => e.type === 'lost');
        if (before <= PAINTING_PENALTY) {
          assert.equal(g.status, 'lost');
          assert.equal(g.timeLeft, 0);
          assert.equal(g.endReason, 'painting');
          assert.equal(lost().length, 1);
          assert.deepEqual(lost()[0].data, { night: 3, reason: 'painting' });
        } else {
          assert.equal(g.status, 'playing', 'Night tiếp tục');
          assert.equal(g.timeLeft, before - PAINTING_PENALTY);
          assert.equal(lost().length, 0);
          // Hết giờ thông thường sau đó → reason null.
          for (let i = 0; i < Math.ceil(DURATION / DT) + 8 && g.status === 'playing'; i++) g.update(DT);
          assert.equal(g.status, 'lost');
          assert.equal(g.timeLeft, 0);
          assert.equal(lost().length, 1);
          assert.deepEqual(lost()[0].data, { night: 3, reason: null });
        }
      },
    ),
    { numRuns: 200 },
  );
});

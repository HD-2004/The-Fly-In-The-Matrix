// Feature: night-shift-horror, Property 13: Lunge_Delay
// **Validates: Requirements 15.12, 15.13, 15.14**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Game, CAM4_DEADLINE, CAM4_TURN, ROAM_CAMS, ROAM_DURATION, LUNGE_DELAY, LUNGE_HIT } from '../src/game.js';
import { mulberry32, collectEvents } from './helpers.mjs';

const STEP = 0.1;

// Đêm 3, CAM 4 bị phá (Anomaly CAM 4 tuổi 15), không sinh Anomaly thật.
// Ép đúng một Roaming_Scare xuất hiện, trả về camera c của nó.
function setup(seed) {
  const g = new Game(mulberry32(seed));
  g.startNight(3);
  g.timeLeft = 1e6;
  g.spawnTimer = 1e9;
  g.anomalies.set(4, { age: CAM4_DEADLINE, caught: false, seenAt: null, variant: g.pickVariant(4), stage: null });
  const maxFrames = Math.ceil((CAM4_TURN + 1) / STEP);
  for (let i = 0; i < maxFrames && !g.cam4.destroyed; i++) g.update(STEP);
  assert.ok(g.cam4.destroyed, 'CAM 4 phải bị phá');
  assert.ok(g.roam, 'roam phải được khởi tạo');
  g.setWatching(null);
  // Một lượt hoãn được đặt ngay ở khung kế; không có lượt theo lịch nào khác.
  g.roam.nextAt = 1e9;
  g.roam.deferred = 1;
  g.update(0.01);
  assert.ok(g.roam.active, 'Roaming_Scare phải xuất hiện');
  const c = g.roam.active.cam;
  assert.ok(ROAM_CAMS.includes(c));
  return { g, c };
}

// Mỗi đoạn: setWatching(đích) rồi một loạt bước update nhỏ (tổng có thể dưới hoặc trên 1 giây).
const segArb = fc.record({
  target: fc.oneof({ weight: 3, arbitrary: fc.constant('c') }, { weight: 1, arbitrary: fc.constant('other') }, { weight: 1, arbitrary: fc.constant(null) }),
  dts: fc.array(fc.double({ min: 0.001, max: 0.15, noNaN: true }), { minLength: 0, maxLength: 20 }),
});
const opsArb = fc.array(segArb, { minLength: 1, maxLength: 20 }).map((segs) =>
  segs.flatMap((s) => [{ op: 'watch', target: s.target }, ...s.dts.map((dt) => ({ op: 'tick', dt }))]));

test('Property 13: roam_lunge phát khi và chỉ khi xem liên tục camera c đủ 1 giây trước khi hết 5 giây; kết thúc trong 0,2 giây sau khi lao', () => {
  const stats = { lunge: 0 };
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 0xffffffff }), opsArb, fc.integer({ min: 0, max: 3 }), (seed, ops, otherIdx) => {
      const { g, c } = setup(seed);
      const others = [1, 2, 3, 4, 5].filter((x) => x !== c);
      const other = others[otherIdx % others.length];
      const events = collectEvents(g);

      // Mô hình độc lập của lần xuất hiện.
      let watching = null;
      let t = 0;            // thời gian hiển thị
      let watched = 0;      // thời gian xem liên tục camera c
      let lungeAt = null;   // thời gian đã trôi kể từ roam_lunge
      let ended = false;

      for (const op of ops) {
        if (ended) break;
        if (op.op === 'watch') {
          watching = op.target === 'c' ? c : op.target === 'other' ? other : null;
          g.setWatching(watching);
          if (lungeAt == null && watching !== c) watched = 0; // Req 15.14
          continue;
        }

        const dt = op.dt;
        const from = events.length;
        g.update(dt);
        const evs = events.slice(from);
        const lunges = evs.filter((e) => e.type === 'roam_lunge');
        const ends = evs.filter((e) => e.type === 'roam_end');

        t += dt;
        let expectLunge = false;
        let expectEnd = null;
        if (lungeAt != null) {
          lungeAt += dt;
          if (lungeAt >= LUNGE_HIT) expectEnd = 'lunge';
        } else {
          if (watching === c) {
            watched += dt;
            if (watched >= LUNGE_DELAY) { expectLunge = true; lungeAt = 0; }
          } else {
            watched = 0;
          }
          if (!expectLunge && t >= ROAM_DURATION) expectEnd = 'timeout';
        }

        assert.equal(lunges.length, expectLunge ? 1 : 0,
          `t=${t}, watched=${watched}: roam_lunge ${expectLunge ? 'phải' : 'không được'} phát`);
        if (expectLunge) {
          stats.lunge++;
          assert.equal(lunges[0].data.cam, c);
          assert.ok(t < ROAM_DURATION + dt, 'lao phải xảy ra trước khi hết 5 giây');
        }
        if (expectEnd) {
          assert.equal(ends.length, 1, `t=${t}: lần xuất hiện phải kết thúc (${expectEnd})`);
          assert.equal(ends[0].data.cam, c);
          assert.equal(ends[0].data.reason, expectEnd);
          assert.equal(g.roam.active, null);
          ended = true;
        } else {
          assert.equal(ends.length, 0, `t=${t}: lần xuất hiện chưa được kết thúc`);
          assert.equal(g.roam.active?.cam, c);
          // Đang lao: còn hiển thị nhưng chưa quá 0,2 giây.
          if (lungeAt != null) assert.ok(lungeAt < LUNGE_HIT);
        }
      }
    }),
    { numRuns: 200 },
  );
  // Chuỗi sinh ra phải thật sự chạm tới nhánh lao.
  assert.ok(stats.lunge > 0, 'không có lần chạy nào phát roam_lunge');
});

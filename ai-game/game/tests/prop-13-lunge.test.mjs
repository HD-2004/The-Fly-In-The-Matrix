// Feature: night-shift-horror, Property 13: Approach_Phase và Lunge
// **Validates: Requirements 15.12, 15.13, 15.14, 15.15, 15.25, 15.26**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  Game, CAM4_DEADLINE, CAM4_TURN, ROAM_CAMS, ROAM_DURATION, ROAM_APPROACH, LUNGE_HIT, LUNGE_HOLD,
} from '../src/game.js';
import { mulberry32, collectEvents } from './helpers.mjs';

const STEP = 0.1;
const LUNGE_TOTAL = LUNGE_HIT + LUNGE_HOLD;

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

// Mỗi đoạn: setWatching(đích), có thể report(c), rồi một loạt bước update nhỏ.
const segArb = fc.record({
  target: fc.oneof({ weight: 4, arbitrary: fc.constant('c') }, { weight: 1, arbitrary: fc.constant('other') }, { weight: 1, arbitrary: fc.constant(null) }),
  report: fc.boolean(),
  dts: fc.array(fc.double({ min: 0.001, max: 0.15, noNaN: true }), { minLength: 0, maxLength: 40, size: 'max' }),
});
// Khoảng chờ đầu (không xem camera nào) để chạm nhánh bắt đầu xem muộn, gần mốc 5 giây.
const leadArb = fc.oneof(
  { weight: 2, arbitrary: fc.constant(0) },
  { weight: 1, arbitrary: fc.integer({ min: 30, max: 52 }) },
).map((n) => [
  { op: 'watch', target: null }, ...Array.from({ length: n }, () => ({ op: 'tick', dt: STEP })),
]);
const opsArb = fc.tuple(leadArb, fc.array(segArb, { minLength: 1, maxLength: 20 })).map(([lead, segs]) => [...lead,
  ...segs.flatMap((s) => [
    { op: 'watch', target: s.target },
    ...s.dts.map((dt) => ({ op: 'tick', dt })),
    ...(s.report ? [{ op: 'report' }] : []),
  ])]);

test('Property 13: Approach_Phase 2 giây rồi Lunge 1,0 giây; không cắt bởi 5 giây khi đang tiến/lao; rời camera khi t ≥ 5 → timeout', () => {
  const stats = { lunge: 0, longApproach: 0, busy: 0 };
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
          if (lungeAt == null && watching !== c) {
            watched = 0; // Req 15.14
            assert.equal(g.roam.active.approach, null, 'rời camera trước khi lao thì approach === null');
          }
          continue;
        }
        if (op.op === 'report') {
          // Chỉ kiểm tra báo cáo trong Lunge (báo cáo ngoài Lunge là False_Report, xem Property 12).
          if (lungeAt == null) continue;
          const before = { paralysis: g.paralysis, reported: g.reported, lunging: g.roam.active.lunging, n: events.length };
          assert.deepEqual(g.report(c), { ok: false, reason: 'busy' }, 'báo cáo trong Lunge phải trả busy');
          assert.equal(g.paralysis, before.paralysis);
          assert.equal(g.reported, before.reported);
          assert.equal(g.roam.active?.lunging, before.lunging);
          assert.equal(events.length, before.n);
          stats.busy++;
          continue;
        }

        const dt = op.dt;
        const from = events.length;
        g.update(dt);
        const evs = events.slice(from);
        const lunges = evs.filter((e) => e.type === 'roam_lunge');
        const ends = evs.filter((e) => e.type === 'roam_end');
        const shows = evs.filter((e) => e.type === 'roam_show');

        let expectLunge = false;
        let expectEnd = null;
        if (lungeAt != null) {
          lungeAt += dt;
          if (lungeAt >= LUNGE_TOTAL) expectEnd = 'lunge';
        } else if (watching === c) {
          watched += dt;
          if (watched >= ROAM_APPROACH) { expectLunge = true; lungeAt = 0; watched = 0; }
        } else {
          watched = 0;
        }
        t += dt;
        const approaching = lungeAt == null && watching === c;
        if (!expectEnd && lungeAt == null && !approaching && t >= ROAM_DURATION) expectEnd = 'timeout';
        if (approaching && t >= ROAM_DURATION) stats.longApproach++;

        assert.equal(lunges.length, expectLunge ? 1 : 0,
          `t=${t}, watched=${watched}: roam_lunge ${expectLunge ? 'phải' : 'không được'} phát`);
        if (expectLunge) {
          stats.lunge++;
          assert.equal(lunges[0].data.cam, c);
        }
        assert.equal(shows.length, 0, 'không tạo Extra');
        if (expectEnd) {
          assert.equal(ends.length, 1, `t=${t}: lần xuất hiện phải kết thúc (${expectEnd})`);
          assert.equal(ends[0].data.cam, c);
          assert.equal(ends[0].data.reason, expectEnd);
          assert.equal(g.roam.active, null);
          assert.equal(g.roam.pending, null);
          ended = true;
        } else {
          assert.equal(ends.length, 0, `t=${t}: lần xuất hiện chưa được kết thúc`);
          assert.equal(g.roam.active?.cam, c);
          if (lungeAt != null) assert.ok(lungeAt < LUNGE_TOTAL);
        }
      }
    }),
    { numRuns: 200 },
  );
  // Chuỗi sinh ra phải thật sự chạm tới các nhánh quan trọng.
  assert.ok(stats.lunge > 0, 'không có lần chạy nào phát roam_lunge');
  assert.ok(stats.longApproach > 0, 'không có lần chạy nào Approach_Phase kéo quá 5 giây');
  assert.ok(stats.busy > 0, 'không có lần chạy nào báo cáo trong Lunge');
});

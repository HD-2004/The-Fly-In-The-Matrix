// Feature: night-shift-horror, Property 12: Lịch Roaming_Scare
// **Validates: Requirements 15.8, 15.9, 15.10, 15.15, 15.16, 15.17, 15.23, 15.24**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  Game, CAM4_DEADLINE, CAM4_TURN, ROAM_MIN, ROAM_MAX, ROAM_DURATION, ROAM_APPROACH, LUNGE_HIT, LUNGE_HOLD, ROAM_CAMS,
} from '../src/game.js';
import { mulberry32, collectEvents } from './helpers.mjs';

const EPS = 1e-6;
const STEP = 0.1; // dt tối đa của một khung

// Đêm 3, Night_Timer rất dài, không sinh Anomaly tự động; phá CAM 4 bằng Anomaly tuổi 15.
function setup(seed) {
  const g = new Game(mulberry32(seed));
  g.startNight(3);
  g.timeLeft = 1e6;
  g.spawnTimer = 1e9;
  g.anomalies.set(4, { age: CAM4_DEADLINE, caught: false, seenAt: null, variant: g.pickVariant(4), stage: null });
  const maxFrames = Math.ceil((CAM4_TURN + 1) / STEP);
  for (let i = 0; i < maxFrames && !g.cam4.destroyed; i++) g.update(STEP);
  assert.ok(g.cam4.destroyed, 'CAM 4 phải bị phá');
  return g;
}

const camArb = fc.integer({ min: 1, max: 5 });
const opArb = fc.oneof(
  { weight: 4, arbitrary: fc.record({ op: fc.constant('tick'), dt: fc.double({ min: 0.001, max: STEP, noNaN: true }) }) },
  { weight: 4, arbitrary: fc.record({ op: fc.constant('wait'), n: fc.integer({ min: 1, max: 40 }) }) },
  { weight: 2, arbitrary: fc.record({ op: fc.constant('report'), cam: camArb }) },
  { weight: 3, arbitrary: fc.record({ op: fc.constant('reportRoam') }) },
  { weight: 2, arbitrary: fc.record({ op: fc.constant('watch'), cam: fc.option(camArb, { nil: null }) }) },
  // Anomaly đã bị bắt: chiếm camera (không còn Free_Camera) nhưng không chịu hạn chót Đêm 3.
  { weight: 1, arbitrary: fc.record({ op: fc.constant('inject'), cam: fc.constantFrom(...ROAM_CAMS) }) },
);

test('Property 12: lịch Roaming_Scare trong lúc CAM4_Destroyed', () => {
  fc.assert(
    fc.property(fc.integer({ min: 0, max: 0xffffffff }), fc.array(opArb, { minLength: 40, maxLength: 200, size: 'max' }), (seed, ops) => {
      const g = setup(seed);
      assert.ok(g.roam.nextAt >= ROAM_MIN - EPS && g.roam.nextAt <= ROAM_MAX + EPS, `nextAt đầu = ${g.roam.nextAt}`);

      // Ảnh chụp trạng thái đúng lúc roam_show phát (trước khi collectEvents ghi lại).
      const snaps = [];
      const baseEmit = g.emit;
      g.emit = (type, data) => {
        if (type === 'roam_show') snaps.push({ active: g.isActive(data.cam), anomaly: g.anomalies.has(data.cam) });
        if (typeof baseEmit === 'function') baseEmit(type, data);
      };
      const events = collectEvents(g);

      let elapsed = 0;
      let seen = 0;
      let scheduled = 1; // số lượt đã lên lịch (lượt đầu khi phá CAM 4)
      let mainShows = 0;
      let cur = null; // lần xuất hiện đang hiển thị {cam, kind, at, lunged}
      let last = null; // lần xuất hiện vừa kết thúc {cam, kind, reason}
      let extraForLast = false;
      let snapIdx = 0;

      const drain = () => {
        for (; seen < events.length; seen++) {
          const { type, data } = events[seen];
          if (type === 'roam_show') {
            const s = snaps[snapIdx++];
            assert.ok(ROAM_CAMS.includes(data.cam), `xuất hiện ở CAM ${data.cam}`);
            assert.ok(s.active && !s.anomaly, `CAM ${data.cam} không phải Free_Camera lúc xuất hiện`);
            assert.equal(cur, null, 'xuất hiện chồng lên lần đang hiển thị');
            if (data.kind === 'main') {
              mainShows++;
              assert.ok(mainShows <= scheduled, `main thứ ${mainShows} > ${scheduled} lượt lên lịch`);
              extraForLast = false;
            } else {
              assert.equal(data.kind, 'extra');
              assert.ok(last && last.kind === 'main' && last.reason === 'reported',
                `Extra không đi sau lần chính bị báo cáo: ${JSON.stringify(last)}`);
              assert.equal(extraForLast, false, 'quá 2 lần xuất hiện cho một lượt theo lịch');
              assert.notEqual(data.cam, last.cam, 'Extra ở đúng Extra_Excluded_Camera');
              extraForLast = true;
            }
            cur = { cam: data.cam, kind: data.kind, at: elapsed, lunged: false };
          } else if (type === 'roam_lunge') {
            assert.ok(cur && cur.cam === data.cam);
            cur.lunged = true;
          } else if (type === 'roam_end') {
            assert.ok(cur && cur.cam === data.cam, `roam_end lạ: ${JSON.stringify(data)}`);
            const dur = elapsed - cur.at;
            // Quá 5 giây chỉ khi Approach_Phase (tối đa 2 giây) hoặc Lunge (1,0 giây) đang chạy: < 8 giây.
            const max = cur.lunged
              ? ROAM_DURATION + ROAM_APPROACH + LUNGE_HIT + LUNGE_HOLD + 2 * STEP
              : ROAM_DURATION + ROAM_APPROACH + STEP;
            assert.ok(dur <= max + EPS, `lần xuất hiện ở CAM ${cur.cam} kéo dài ${dur}s (lunged=${cur.lunged})`);
            last = { cam: cur.cam, kind: cur.kind, reason: data.reason };
            cur = null;
          }
        }
      };

      const tick = (dt) => {
        const before = g.roam?.nextAt;
        g.update(dt);
        elapsed += dt;
        if (before != null && g.roam) {
          const draw = g.roam.nextAt - (before - dt);
          if (draw > EPS) {
            scheduled++;
            assert.ok(draw >= ROAM_MIN - EPS && draw <= ROAM_MAX + EPS, `khoảng lên lịch ${draw}`);
          }
        }
        drain();
      };

      for (const op of ops) {
        if (!g.roam || g.status !== 'playing') break;
        switch (op.op) {
          case 'tick': tick(op.dt); break;
          case 'wait': for (let i = 0; i < op.n && g.roam; i++) tick(STEP); break;
          case 'report': g.report(op.cam); drain(); break;
          case 'reportRoam': {
            const c = g.roam.active?.cam;
            if (c != null) { g.report(c); drain(); }
            break;
          }
          case 'watch': g.setWatching(op.cam); break;
          case 'inject':
            if (!g.anomalies.has(op.cam) && g.roam.active?.cam !== op.cam) {
              g.anomalies.set(op.cam, { age: 0, caught: true, seenAt: null, variant: g.pickVariant(op.cam), stage: null });
            }
            break;
          default: throw new Error(op.op);
        }
      }
      assert.equal(g.status, 'playing');
    }),
    { numRuns: 200 },
  );
});

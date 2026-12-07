// Feature: night-shift-horror, Property 6: Reported_Count khớp nguồn báo cáo
// **Validates: Requirements 7.5, 15.19, 15.21**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Game, CAM5_DEADLINE } from '../src/game.js';
import { mulberry32, collectEvents, applyOp } from './helpers.mjs';

const camArb = fc.integer({ min: 1, max: 5 });
const seedArb = fc.integer({ min: 0, max: 0xffffffff });

// Thao tác; tick có trọng số cao và dt tới 0,5 s để chuỗi đủ dài cho CAM 4 bị phá và Roaming_Scare xuất hiện.
// 'reportRoam'/'watchRoam' nhắm vào camera đang có Roaming_Scare (nếu có) để kiểm tra báo cáo và lao vào.
const opArb = fc.oneof(
  { weight: 6, arbitrary: fc.record({ op: fc.constant('tick'), dt: fc.double({ min: 0.001, max: 0.5, noNaN: true }) }) },
  { weight: 2, arbitrary: fc.record({ op: fc.constant('report'), cam: camArb }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('brain'), cam: camArb }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('view'), cam: camArb }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('watch'), cam: fc.option(camArb, { nil: null }) }) },
  { weight: 2, arbitrary: fc.constant({ op: 'reportRoam' }) },
  { weight: 2, arbitrary: fc.constant({ op: 'watchRoam' }) },
);

// Kịch bản: Đêm 1–3 thường, hoặc Đêm 3 với Anomaly CAM 4 tuổi 15 để CAM 4 bị phá và Roaming_Scare chạy.
const scenarioArb = fc.oneof(
  fc.record({ night: fc.constantFrom(1, 2, 3), roam: fc.constant(false) }),
  fc.record({ night: fc.constant(3), roam: fc.constant(true) }),
);

test('Property 6: reported = số report ok:true + số sự kiện brain; Roaming_Scare không đổi reported, không gây thua', () => {
  let roamSeen = 0;
  fc.assert(
    fc.property(seedArb, scenarioArb, fc.array(opArb, { minLength: 1, maxLength: 400, size: 'max' }), (seed, sc, ops) => {
      const g = new Game(mulberry32(seed));
      const events = collectEvents(g);
      g.startNight(sc.night);
      if (sc.roam) {
        g.anomalies.set(4, { age: 15, caught: false, seenAt: null, variant: g.pickVariant(4), stage: null });
        // Cho Wax_Figure quay đầu và phá CAM 4 (1,5 s) trước khi chạy chuỗi ngẫu nhiên.
        while (g.status === 'playing' && !g.cam4.destroyed) g.update(0.1);
        assert.ok(g.cam4.destroyed, 'CAM 4 phải bị phá trong kịch bản roam');
        assert.equal(g.reported, 0, 'phá CAM 4 không được tăng reported');
      }
      let okReports = 0;
      for (const op of ops) {
        if (g.status !== 'playing') break;
        const before = events.length;
        const reportedBefore = g.reported;
        let res;
        if (op.op === 'reportRoam') {
          const cam = g.roam?.active?.cam;
          res = cam != null ? g.report(cam) : undefined;
        } else if (op.op === 'watchRoam') {
          g.setWatching(g.roam?.active?.cam ?? null);
        } else {
          res = applyOp(g, op);
        }
        if ((op.op === 'report' || op.op === 'reportRoam') && res?.ok === true) okReports++;

        const fresh = events.slice(before);
        const brainNow = fresh.filter((e) => e.type === 'brain').length;
        const okNow = res?.ok === true && (op.op === 'report' || op.op === 'reportRoam') ? 1 : 0;
        const brainTotal = events.filter((e) => e.type === 'brain').length;

        // Mô hình: reported chỉ đến từ report ok:true và sự kiện brain.
        assert.equal(g.reported, okReports + brainTotal, `reported ${g.reported} ≠ ${okReports} + ${brainTotal}`);
        assert.equal(g.reported - reportedBefore, okNow + brainNow, `op ${JSON.stringify(op)} đổi reported sai`);

        // Báo cáo camera có Roaming_Scare luôn là False_Report.
        if (op.op === 'reportRoam' && res) {
          assert.equal(res.ok, false, 'Báo cáo Roaming_Scare không được trả ok:true');
        }
        if (fresh.some((e) => e.type.startsWith('roam_'))) roamSeen++;

        // Night chỉ thua do hết giờ, luật CAM 5 hoặc Bad_Ending_3 của Ghost_Jumpscare (khoản trừ 15 giây đưa
        // timeLeft về 0), không bao giờ do Roaming_Scare.
        if (fresh.some((e) => e.type === 'lost')) {
          const a5 = g.anomalies.get(5);
          const cam5Rule = g.night === 3 && a5 && !a5.caught && a5.age >= CAM5_DEADLINE;
          assert.ok(g.timeLeft <= 0 || cam5Rule, `thua không rõ lý do (timeLeft ${g.timeLeft}) sau ${JSON.stringify(op)}`);
        }
      }
    }),
    { numRuns: 300 },
  );
  // Đảm bảo bộ sinh thực sự chạm tới Roaming_Scare.
  assert.ok(roamSeen > 0, 'không có lần chạy nào sinh sự kiện roam_*');
});

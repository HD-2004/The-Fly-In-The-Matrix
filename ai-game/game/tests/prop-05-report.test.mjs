// Feature: night-shift-horror, Property 5: Báo cáo và tê liệt
// **Validates: Requirements 7.1, 7.2, 7.3, 7.6**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Game, PARALYSIS, REPORT_MIN_AGE, GHOST_TAIL } from '../src/game.js';
import { mulberry32 } from './helpers.mjs';

const camArb = fc.integer({ min: 1, max: 5 });

// Thao tác đưa Game tới trạng thái đạt được: bước dài để Anomaly sinh ra và Roaming_Scare xuất hiện.
const opArb = fc.oneof(
  { weight: 5, arbitrary: fc.record({ op: fc.constant('tick'), dt: fc.double({ min: 0.01, max: 2, noNaN: true }) }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('report'), cam: camArb }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('brain'), cam: camArb }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('view'), cam: camArb }) },
  { weight: 1, arbitrary: fc.record({ op: fc.constant('watch'), cam: fc.option(camArb, { nil: null }) }) },
);

function apply(g, op) {
  switch (op.op) {
    case 'tick': return g.update(op.dt);
    case 'report': return g.report(op.cam);
    case 'brain': return g.toggleBrain(op.cam);
    case 'view': return g.viewCam(op.cam);
    case 'watch': return g.setWatching(op.cam);
  }
}

// Đêm 3 có thể bắt đầu với CAM 4 đã bị phá (đường đi thật qua destroyCam4) để có Roaming_Scare.
const setupArb = fc.record({
  seed: fc.integer({ min: 0, max: 0xffffffff }),
  night: fc.integer({ min: 1, max: 3 }),
  destroy: fc.boolean(),
  ops: fc.array(opArb, { maxLength: 80 }),
  cam: camArb,
});

function build({ seed, night, destroy, ops }) {
  const g = new Game(mulberry32(seed));
  g.startNight(night);
  if (night === 3 && destroy) g.destroyCam4();
  for (const op of ops) {
    if (g.status !== 'playing') break;
    apply(g, op);
  }
  return g;
}

const snapshot = (g) => ({
  reported: g.reported,
  paralysis: g.paralysis,
  status: g.status,
  anomalies: [...g.anomalies.entries()].map(([c, a]) => [c, a.age, a.caught, a.stage]),
  roam: g.roam?.active ? { cam: g.roam.active.cam, kind: g.roam.active.kind } : null,
  pending: g.roam?.pending ?? null,
});

test('Property 5: báo cáo và tê liệt', () => {
  fc.assert(
    fc.property(setupArb, (s) => {
      const g = build(s);
      // Trạng thái đang chơi, không có Ghost_Jumpscare, không có cú lao đang diễn ra (các nhánh 'busy').
      fc.pre(g.status === 'playing' && g.ghost?.phase !== 'scare' && g.roam?.active?.lunging == null);
      // Chỉ báo cáo trên camera đang hoạt động. Req 7.4 (camera không hoạt động) được
      // thực thi ở UI: main.js onReport chặn báo cáo trước khi gọi Game.report().
      const activeCams = [1, 2, 3, 4, 5].filter((c) => g.isActive(c));
      fc.pre(activeCams.length > 0);
      const cam = activeCams[(s.cam - 1) % activeCams.length];
      // CAM 3 stage 'painting' trả 'busy' (Req 14.10), ngoài phạm vi Property 5.
      fc.pre(!(cam === 3 && g.anomalies.get(3)?.stage === 'painting'));
      const before = snapshot(g);
      const hadGhost = g.ghost != null;
      const hadPending = g.pending != null;
      const a = g.anomalies.get(cam);
      const roamHere = g.roam?.active?.cam === cam;

      const res = g.report(cam);

      if (before.paralysis > 0) {
        // Req 7.3: đang tê liệt thì mọi báo cáo bị bỏ qua.
        assert.equal(res.ok, false);
        assert.deepEqual(snapshot(g), before, 'paralysis > 0: report không đổi trạng thái');
        return;
      }
      // 2026-12-02: hợp lệ khi Anomaly đã hiện rõ một lần (tuổi ≥ REPORT_MIN_AGE), không phụ thuộc lúc đang mờ trong chu kỳ.
      const valid = !roamHere && a && !a.caught && a.age >= REPORT_MIN_AGE;
      if (valid) {
        // Req 7.1
        assert.equal(res.ok, true);
        assert.equal(g.reported, before.reported + 1);
        assert.equal(g.anomalies.has(cam), false, 'Anomaly bị xóa');
        assert.equal(g.paralysis, 0);
      } else {
        // Req 7.2, 7.6 (kể cả Roaming_Scare trên cam)
        assert.equal(res.ok, false);
        assert.equal(g.reported, before.reported);
        assert.equal(g.paralysis, PARALYSIS);
        assert.equal(g.status, 'playing');
        // Req 7.9: False_Report trên CAM 3 còn tạo Ghost_Trigger 'false' (bắt đầu ngay hoặc vào Pending_Ghost).
        if (cam === 3 && !hadPending && g.timeLeft >= GHOST_TAIL) {
          assert.ok(
            g.pending?.source === 'false' || (!hadGhost && g.ghost?.source === 'false'),
            'False_Report CAM 3 phải tạo Ghost_Trigger false',
          );
        }
      }
    }),
    { numRuns: 300 },
  );
});

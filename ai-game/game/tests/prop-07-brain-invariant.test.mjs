// Feature: night-shift-horror, Property 7: Bất biến Brain_Charges
// **Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.10, 8.12, 8.13, 8.15**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Game, BRAIN_TOTAL, CAM4_DEADLINE, CAM4_TURN } from '../src/game.js';
import { mulberry32, opArb, applyOp } from './helpers.mjs';

const STEP = 0.1;
// Đếm độ phủ khi đặt PROP7_COV=1 (chỉ để kiểm tra generator, không ảnh hưởng kết quả).
const cov = { caught: 0, lostCam4: 0, lostCam1: 0, lostNight: 0 };

const snap = (g) => ({
  status: g.status,
  brainLeft: g.brainLeft,
  armed: g.armed ? g.armed.size : 0,
  caught: g.brainCaught,
  lostCam4: g.brainLostCam4,
  lostCam1: g.brainLostCam1,
  lostNight: g.brainLostNight,
});

function checkInvariant(g, ctx) {
  const s = snap(g);
  const total = s.brainLeft + s.armed + s.caught + s.lostCam4 + s.lostCam1 + s.lostNight;
  assert.equal(total, BRAIN_TOTAL, `${ctx}: tổng Brain_Charges = ${total} (${JSON.stringify(s)})`);
  assert.ok(s.brainLeft >= 0 && s.brainLeft <= BRAIN_TOTAL, `${ctx}: brainLeft=${s.brainLeft}`);
}

// Night kết thúc / thử lại / bị bỏ: armed rỗng, brainLostNight tăng đúng số đang gắn ngay trước đó.
// Trong cùng một update, Fly_Brain có thể bắt Anomaly (hoặc mất do CAM 4 / CAM 1) trước khi Night kết thúc,
// nên số "đang gắn ngay trước đó" = armed trước bước − số bắt được − số mất do CAM 4, CAM 1 trong bước.
function checkEnding(g, before, ctx) {
  const after = snap(g);
  assert.equal(after.armed, 0, `${ctx}: armed.size phải 0, là ${after.armed}`);
  const armedJustBefore = before.armed - (after.caught - before.caught)
    - (after.lostCam4 - before.lostCam4) - (after.lostCam1 - before.lostCam1);
  assert.equal(after.lostNight - before.lostNight, armedJustBefore,
    `${ctx}: brainLostNight tăng ${after.lostNight - before.lostNight}, mong ${armedJustBefore}`);
  assert.ok(after.brainLeft <= before.brainLeft, `${ctx}: brainLeft tăng ${before.brainLeft} → ${after.brainLeft}`);
}

// Một bước "trong Night": brainLostNight không được đổi trừ khi Night vừa kết thúc.
function checkStep(g, before, ctx) {
  checkInvariant(g, ctx);
  const ended = before.status === 'playing' && g.status !== 'playing';
  if (ended) checkEnding(g, before, `${ctx} (${g.status})`);
  else assert.equal(g.brainLostNight, before.lostNight, `${ctx}: brainLostNight đổi khi Night chưa kết thúc`);
}

const extraOpArb = fc.oneof(
  { weight: 2, arbitrary: fc.record({ op: fc.constant('startNight'), n: fc.integer({ min: 1, max: 3 }) }) },
  { weight: 1, arbitrary: fc.constant({ op: 'abandon' }) },
  { weight: 1, arbitrary: fc.constant({ op: 'forceWin' }) },
  { weight: 2, arbitrary: fc.record({ op: fc.constant('forceCam4Destroy'), armAfterTurn: fc.boolean() }) },
  // Cho thời gian trôi để Anomaly kịp sinh và Fly_Brain kịp bắt (tick của helpers ≤ 0,1 giây).
  { weight: 4, arbitrary: fc.record({ op: fc.constant('wait'), secs: fc.integer({ min: 1, max: 40 }) }) },
);

const stepArb = fc.oneof(
  { weight: 6, arbitrary: opArb },
  { weight: 2, arbitrary: extraOpArb },
);

function applyStep(g, op, ctx) {
  const before = snap(g);
  switch (op.op) {
    case 'startNight':
    case 'abandon': {
      if (op.op === 'startNight') g.startNight(op.n);
      else g.abandonNight();
      checkInvariant(g, ctx);
      checkEnding(g, before, ctx);
      return;
    }
    case 'forceWin': {
      if (g.status !== 'playing') return;
      g.reported = g.cfg.need;
      g.update(0.01);
      checkStep(g, before, ctx);
      assert.notEqual(g.status, 'playing', `${ctx}: forceWin không kết thúc Night`);
      return;
    }
    case 'forceCam4Destroy': {
      if (g.status !== 'playing' || g.night !== 3 || g.cam4.destroyed) return;
      g.anomalies.set(4, { age: CAM4_DEADLINE, caught: false, seenAt: null, variant: g.pickVariant(4), stage: null });
      const maxFrames = Math.ceil((CAM4_TURN + 1) / STEP);
      for (let i = 0; i < maxFrames && g.status === 'playing' && !g.cam4.destroyed; i++) {
        const b = snap(g);
        g.update(STEP);
        checkStep(g, b, `${ctx} frame ${i}`);
        // Gắn Fly_Brain vào CAM 4 khi Wax_Figure đang quay đầu để nó bị mất do CAM4_Destroyed.
        if (op.armAfterTurn && g.status === 'playing' && !g.armed.has(4)
            && g.anomalies.get(4)?.stage === 'cam4turn') {
          const b2 = snap(g);
          g.toggleBrain(4);
          checkStep(g, b2, `${ctx} arm cam4`);
        }
      }
      return;
    }
    case 'wait': {
      for (let i = 0; i < op.secs / STEP && g.status === 'playing'; i++) {
        const b = snap(g);
        g.update(STEP);
        checkStep(g, b, `${ctx} frame ${i}`);
      }
      return;
    }
    default: {
      applyOp(g, op);
      checkStep(g, before, ctx);
    }
  }
}

test('Property 7: bất biến Brain_Charges qua nhiều Night', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 0, max: 0xffffffff }),
      fc.integer({ min: 1, max: 3 }),
      fc.array(stepArb, { minLength: 1, maxLength: 300 }),
      (seed, firstNight, ops) => {
        const g = new Game(mulberry32(seed));
        checkInvariant(g, 'newGame');
        g.startNight(firstNight);
        checkInvariant(g, 'startNight đầu');
        ops.forEach((op, i) => applyStep(g, op, `bước ${i} ${JSON.stringify(op)}`));
        if (process.env.PROP7_COV) {
          cov.caught += g.brainCaught; cov.lostCam4 += g.brainLostCam4; cov.lostCam1 += g.brainLostCam1; cov.lostNight += g.brainLostNight;
        }
      },
    ),
    { numRuns: 200 },
  );
  if (process.env.PROP7_COV) console.log(cov);
});

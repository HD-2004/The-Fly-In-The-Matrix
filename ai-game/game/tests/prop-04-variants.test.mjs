// Feature: night-shift-horror, Property 4: Biến thể hợp lệ và ổn định
// **Validates: Requirements 9.2, 9.4, 10.3, 10.4, 11.3, 11.4, 12.2**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  Game,
  CAM1_BUSHES, CAM2_AGES, CAM2_SEXES, CAM2_FORMS, CAM2_POSITIONS,
  CAM3_TYPES, CAM3_PORTRAITS, CAM3_KINDS, CAM3_INTRUDER_SRC, CAM4_TYPES, CAM4_SPOTS,
} from '../src/game.js';
import { mulberry32, seq, opsArb, applyOp, collectEvents } from './helpers.mjs';

const isIdx = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;

// Kiểm tra variant nằm trong miền của camera (bảng "Chọn biến thể" trong design).
function assertVariantValid(cam, v) {
  assert.ok(v && typeof v === 'object', `CAM ${cam}: variant không phải object`);
  switch (cam) {
    case 1:
      assert.ok(isIdx(v.bush, 0, CAM1_BUSHES - 1), `CAM 1: bush=${v.bush}`);
      break;
    case 2:
      assert.ok(CAM2_AGES.includes(v.age), `CAM 2: age=${v.age}`);
      assert.ok(CAM2_SEXES.includes(v.sex), `CAM 2: sex=${v.sex}`);
      assert.ok(CAM2_FORMS.includes(v.form), `CAM 2: form=${v.form}`);
      assert.ok(isIdx(v.pos, 0, CAM2_POSITIONS.length - 1), `CAM 2: pos=${v.pos}`);
      break;
    case 3:
      assert.ok(CAM3_TYPES.includes(v.type), `CAM 3: type=${v.type}`);
      assert.ok(isIdx(v.a, 0, CAM3_PORTRAITS - 1), `CAM 3: a=${v.a}`);
      assert.ok(isIdx(v.b, 0, CAM3_PORTRAITS - 1), `CAM 3: b=${v.b}`);
      if (v.type === 'swap') assert.notEqual(v.a, v.b, 'CAM 3 swap: b phải khác a');
      else if (v.type === 'intrude') {
        assert.equal(CAM3_KINDS[v.a], 'scene', `CAM 3 intrude: a=${v.a} không phải scene`);
        assert.equal(v.b, CAM3_INTRUDER_SRC[v.a], `CAM 3 intrude: b=${v.b}`);
      } else {
        assert.equal(CAM3_KINDS[v.a], 'figure', `CAM 3 ${v.type}: a=${v.a} không phải figure`);
        assert.equal(v.b, v.a, `CAM 3 ${v.type}: b phải bằng a`);
      }
      break;
    case 4:
      assert.ok(CAM4_TYPES.includes(v.type), `CAM 4: type=${v.type}`);
      assert.ok(isIdx(v.a, 1, 7), `CAM 4: a=${v.a}`);
      assert.ok(isIdx(v.b, 1, 7), `CAM 4: b=${v.b}`);
      assert.notEqual(v.a, v.b, 'CAM 4: b phải khác a');
      assert.ok(isIdx(v.spot, 0, CAM4_SPOTS.length - 1), `CAM 4: spot=${v.spot}`);
      break;
    case 5:
      assert.deepEqual(v, {}, 'CAM 5: variant phải rỗng');
      break;
    default:
      assert.fail(`camera không hợp lệ: ${cam}`);
  }
}

// RNG: seed mulberry32, hoặc dãy cố định có cả giá trị biên 0 và sát 1 (kiểm tra kẹp chỉ số).
const rngArb = fc.oneof(
  fc.integer({ min: 0, max: 0xffffffff }).map((s) => ({ kind: 'seed', s })),
  fc.array(
    fc.oneof(fc.constantFrom(0, 0.999999999, 1 - Number.EPSILON), fc.double({ min: 0, max: 1, maxExcluded: true, noNaN: true })),
    { minLength: 1, maxLength: 20 },
  ).map((vals) => ({ kind: 'seq', vals })),
);
const makeRng = (r) => (r.kind === 'seed' ? mulberry32(r.s) : seq(r.vals));

// Xen nhiều tick dài để chắc chắn có Anomaly được sinh và bị xóa.
const ticksArb = fc.array(fc.constant({ op: 'tick', dt: 0.1 }), { minLength: 70, maxLength: 400 }); // ≥ 7 s > FIRST_SPAWN
const scenarioArb = fc.tuple(ticksArb, fc.array(fc.oneof(opsArb({ minLength: 1, maxLength: 30 }), ticksArb), { minLength: 1, maxLength: 12 }))
  .map(([first, chunks]) => [...first, ...chunks.flat()]);

test('Property 4: variant hợp lệ theo camera và không đổi từ lúc sinh tới lúc bị xóa', () => {
  fc.assert(
    fc.property(rngArb, fc.integer({ min: 1, max: 3 }), scenarioArb, fc.integer({ min: 0, max: 0xffffffff }), (r, night, ops, covSeed) => {
      // Qua 2000 lần sinh CAM 3 (rng mulberry32), mỗi loại trong CAM3_TYPES xuất hiện ít nhất một lần.
      const gc = new Game(mulberry32(covSeed));
      const typesSeen = new Set();
      for (let i = 0; i < 2000; i++) {
        const v = gc.pickVariant(3);
        assertVariantValid(3, v);
        typesSeen.add(v.type);
      }
      for (const t of CAM3_TYPES) assert.ok(typesSeen.has(t), `CAM 3: loại ${t} không xuất hiện trong 2000 lần sinh (seed ${covSeed})`);

      const g = new Game(makeRng(r));
      const events = collectEvents(g);
      g.startNight(night);

      // cam -> { ref: object variant lúc sinh, snap: bản sao sâu }
      const tracked = new Map();
      let seen = 0;

      const check = () => {
        for (; seen < events.length; seen++) {
          const { type, data } = events[seen];
          if (type !== 'spawn') continue;
          const a = g.anomalies.get(data.cam);
          // Sự kiện spawn mang đúng variant đã lưu trên Anomaly.
          if (a) assert.deepEqual(data.variant, a.variant, `CAM ${data.cam}: variant trong sự kiện spawn khác variant lưu`);
          assertVariantValid(data.cam, data.variant);
          tracked.set(data.cam, { ref: data.variant, snap: structuredClone(data.variant) });
        }
        for (const [cam, a] of g.anomalies) {
          const t = tracked.get(cam);
          assert.ok(t, `CAM ${cam}: Anomaly tồn tại mà không có sự kiện spawn`);
          assertVariantValid(cam, a.variant);
          assert.equal(a.variant, t.ref, `CAM ${cam}: object variant bị thay`);
          assert.deepEqual(a.variant, t.snap, `CAM ${cam}: variant bị đổi sau khi sinh`);
        }
      };

      for (const op of ops) {
        if (g.status !== 'playing') break;
        applyOp(g, op);
        check();
      }
    }),
    { numRuns: 150 },
  );
});

// Feature: night-shift-horror, Property 2: Công thức Visibility
// **Validates: Requirements 6.5**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { anomalyVisibility } from '../src/game.js';

// Hàm mảnh theo Req 6.5, tính trên c = age mod 6.
function expectedVisibility(age) {
  const c = age % 6;
  if (c < 1) return c;
  if (c < 4.5) return 1;
  if (c < 5.5) return 5.5 - c;
  return 0;
}

// Tuổi bất kỳ ≥ 0, cộng thêm các điểm gần ranh giới đoạn (k*6 + {0, 1, 4.5, 5.5} ± ε).
const ageArb = fc.oneof(
  fc.double({ min: 0, max: 10000, noNaN: true, noDefaultInfinity: true }),
  fc.tuple(
    fc.integer({ min: 0, max: 1000 }),
    fc.constantFrom(0, 1, 4.5, 5.5),
    fc.constantFrom(-1e-9, 0, 1e-9),
  ).map(([k, b, e]) => Math.max(0, k * 6 + b + e)),
);

test('Property 2: anomalyVisibility khớp hàm mảnh Req 6.5 và nằm trong [0, 1]', () => {
  fc.assert(
    fc.property(ageArb, (age) => {
      const v = anomalyVisibility(age);
      assert.ok(Number.isFinite(v), `v không hữu hạn tại age=${age}`);
      assert.ok(v >= 0 && v <= 1, `v=${v} ngoài [0,1] tại age=${age}`);
      assert.equal(v, expectedVisibility(age), `sai công thức tại age=${age}`);
    }),
    { numRuns: 200 },
  );
});

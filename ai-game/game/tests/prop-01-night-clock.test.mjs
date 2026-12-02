import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Game, gameClockSecs, CLOCK_SPAN } from '../src/game.js';
import { mulberry32 } from './helpers.mjs';

const DURATIONS = [300, 270, 300];
const NEEDS = [2, 4, 6];

// Feature: night-shift-horror, Property 1: Thời lượng, Quota và đồng hồ theo từng đêm
// **Validates: Requirements 5.1, 5.2, 5.7**
test('Property 1: thời lượng, Quota và đồng hồ theo từng đêm', () => {
  fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 3 }),
      fc.integer(),
      fc.double({ min: 0, max: 1, noNaN: true }),
      fc.double({ min: 0, max: 1, noNaN: true }),
      fc.array(fc.double({ min: 0, max: 0.1, minExcluded: true, noNaN: true }), { maxLength: 200 }),
      (n, seed, u1, u2, dts) => {
        const g = new Game(mulberry32(seed));
        g.startNight(n);
        const duration = DURATIONS[n - 1];

        // Req 5.1, 5.2: thời lượng và Quota.
        assert.equal(g.timeLeft, duration);
        assert.equal(g.cfg.duration, duration);
        assert.equal(g.cfg.need, NEEDS[n - 1]);

        // Req 5.7: biên đồng hồ.
        assert.equal(gameClockSecs(duration, duration), 0);
        assert.equal(gameClockSecs(duration, 0), CLOCK_SPAN);

        // Với hai thời điểm bất kỳ trong [0, duration]: đồng hồ nằm trong [0, 21600] và không giảm khi timeLeft giảm.
        const hi = Math.max(u1, u2) * duration;
        const lo = Math.min(u1, u2) * duration;
        const cHi = gameClockSecs(duration, hi);
        const cLo = gameClockSecs(duration, lo);
        for (const c of [cHi, cLo]) assert.ok(c >= 0 && c <= CLOCK_SPAN, `clock ${c} ngoài [0, ${CLOCK_SPAN}]`);
        assert.ok(cLo >= cHi, `clock(${lo})=${cLo} < clock(${hi})=${cHi}`);

        // Theo thời gian chơi thật: đồng hồ không giảm qua các bước update.
        let prev = gameClockSecs(duration, g.timeLeft);
        for (const dt of dts) {
          g.update(dt);
          const c = gameClockSecs(duration, g.timeLeft);
          assert.ok(c >= 0 && c <= CLOCK_SPAN, `clock ${c} ngoài [0, ${CLOCK_SPAN}]`);
          assert.ok(c >= prev, `clock giảm: ${prev} -> ${c}`);
          prev = c;
        }
      },
    ),
    { numRuns: 200 },
  );
});

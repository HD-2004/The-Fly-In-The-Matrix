// Feature: night-shift-horror, Property 9: Luật hạn chót Đêm 3
// **Validates: Requirements 13.4, 14.1, 14.8, 15.1, 15.22**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Game, LIFETIME, CAM5_DEADLINE, CAM3_DEADLINE, CAM4_DEADLINE } from '../src/game.js';
import { mulberry32, collectEvents } from './helpers.mjs';

const DEADLINES = { 5: CAM5_DEADLINE, 3: CAM3_DEADLINE, 4: CAM4_DEADLINE };
// Chặn dưới 0,001 để vòng lặp có số bước hữu hạn (fast-check có thể sinh 5e-324).
const dtArb = fc.double({ min: 0.001, max: 0.1, noNaN: true });
const seedArb = fc.integer({ min: 0, max: 0xffffffff });

// Tạo Game ở `night`, đặt một Anomaly duy nhất lên `cam` và tắt bộ sinh.
function setup(seed, night, cam) {
  const g = new Game(mulberry32(seed));
  const events = collectEvents(g);
  g.startNight(night);
  g.spawnTimer = 1e9;
  g.anomalies.set(cam, { age: 0, caught: false, seenAt: null, variant: g.pickVariant(cam), stage: null });
  return { g, events };
}

const triggered = (g, events, cam) => {
  if (cam === 5) return g.status === 'lost';
  if (cam === 3) return events.some((e) => e.type === 'painting_start');
  return events.some((e) => e.type === 'cam4_turn');
};

test('Property 9a: Đêm 3, luật hạn chót kích hoạt đúng mốc tuổi, không sớm hơn', () => {
  fc.assert(
    fc.property(seedArb, fc.constantFrom(3, 4, 5), fc.array(dtArb, { minLength: 1, maxLength: 50 }), (seed, cam, dts) => {
      const { g, events } = setup(seed, 3, cam);
      const deadline = DEADLINES[cam];
      let i = 0;
      for (;;) {
        const a = g.anomalies.get(cam);
        assert.ok(a, `CAM ${cam}: Anomaly biến mất trước hạn chót`);
        const prev = a.age;
        assert.ok(prev < deadline, `CAM ${cam}: tuổi ${prev} ≥ ${deadline} mà luật chưa kích hoạt`);
        g.update(dts[i++ % dts.length]);
        const age = g.anomalies.get(cam)?.age;
        if (age < deadline) {
          assert.equal(triggered(g, events, cam), false, `CAM ${cam}: luật kích hoạt sớm ở tuổi ${age}`);
          assert.equal(g.status, 'playing');
          assert.equal(g.anomalies.get(cam).stage, null);
          continue;
        }
        // Khung tuổi vượt mốc: luật phải kích hoạt ngay.
        assert.ok(triggered(g, events, cam), `CAM ${cam}: tuổi ${age} ≥ ${deadline} mà luật không kích hoạt`);
        if (cam === 5) {
          assert.equal(g.endReason, null, 'CAM 5: endReason phải null (Bad_Ending_2)');
        } else {
          assert.equal(g.status, 'playing');
          assert.equal(g.anomalies.get(cam).stage, cam === 3 ? 'painting' : 'cam4turn');
          if (cam === 3) assert.ok(g.painting, 'CAM 3: painting phải đang chạy');
        }
        break;
      }
    }),
    { numRuns: 200 },
  );
});

test('Property 9b: Đêm 1–2, không luật nào kích hoạt; Anomaly hết hạn theo Lifetime 30 s', () => {
  fc.assert(
    fc.property(seedArb, fc.constantFrom(1, 2), fc.constantFrom(3, 4, 5), fc.array(dtArb, { minLength: 1, maxLength: 50 }), (seed, night, cam, dts) => {
      const { g, events } = setup(seed, night, cam);
      assert.equal(g.isActive(5), false, `Đêm ${night}: CAM 5 không được hoạt động`);
      let i = 0;
      for (;;) {
        const prev = g.anomalies.get(cam).age;
        const dt = dts[i++ % dts.length];
        g.update(dt);
        assert.equal(g.status, 'playing', `Đêm ${night} CAM ${cam}: Night kết thúc ở tuổi ${prev + dt}`);
        assert.ok(!events.some((e) => e.type === 'painting_start' || e.type === 'cam4_turn'), `Đêm ${night}: luật Đêm 3 kích hoạt`);
        assert.equal(g.painting, null);
        const a = g.anomalies.get(cam);
        if (prev + dt > LIFETIME) {
          assert.equal(a, undefined, `CAM ${cam}: không hết hạn ở tuổi ${prev + dt}`);
          assert.ok(events.some((e) => e.type === 'missed' && e.data.cam === cam));
          break;
        }
        assert.ok(a, `CAM ${cam}: bị xóa sớm ở tuổi ${prev + dt}`);
        assert.equal(a.stage, null);
      }
    }),
    { numRuns: 200 },
  );
});

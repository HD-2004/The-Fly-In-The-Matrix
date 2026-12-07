// Feature: night-shift-horror, Property 9: Luật hạn chót Đêm 3
// **Validates: Requirements 13.4, 14.1, 14.8, 15.1, 15.22, 26.2, 6.7**
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { LIFETIME, CAM5_DEADLINE, CAM3_DEADLINES, CAM4_DEADLINE, CAM1_DEADLINE } from '../src/game.js';
import { mulberry32, collectEvents, newGame } from './helpers.mjs';

// Hạn chót theo (cam, night): CAM 3 theo CAM3_DEADLINES ở mọi Night (design 21.1), CAM 5 và CAM 4 chỉ Đêm 3.
const deadlineOf = (cam, night) => (cam === 3 ? CAM3_DEADLINES[night] : cam === 5 ? CAM5_DEADLINE : CAM4_DEADLINE);
// Chặn dưới 0,001 để vòng lặp có số bước hữu hạn (fast-check có thể sinh 5e-324).
const dtArb = fc.double({ min: 0.001, max: 0.1, noNaN: true });
const seedArb = fc.integer({ min: 0, max: 0xffffffff });
// (cam, night): CAM 3 ở Đêm 1–3, CAM 4/5 ở Đêm 3.
const camNightArb = fc.oneof(
  fc.record({ cam: fc.constant(3), night: fc.constantFrom(1, 2, 3) }),
  fc.record({ cam: fc.constantFrom(4, 5), night: fc.constant(3) }),
);

// Tạo Game ở `night`, đặt một Anomaly duy nhất lên `cam` và tắt bộ sinh.
function setup(seed, night, cam) {
  const g = newGame(mulberry32(seed));
  const events = collectEvents(g);
  g.startNight(night);
  g.spawnTimer = 1e9;
  g.anomalies.set(cam, { age: 0, caught: false, seenAt: null, variant: g.pickVariant(cam), stage: null });
  return { g, events };
}

const lateGhost = (g, events) =>
  events.some((e) => e.type === 'ghost_warning' && e.data.source === 'late') || g.pending?.source === 'late';

const triggered = (g, events, cam) => {
  if (cam === 5) return g.status === 'lost';
  if (cam === 3) return lateGhost(g, events);
  return events.some((e) => e.type === 'cam4_turn');
};

test('Property 9a: CAM 3 (mọi Night, 25/22/20 s) và CAM 4/5 (Đêm 3) kích hoạt đúng mốc tuổi, không sớm hơn', () => {
  fc.assert(
    fc.property(seedArb, camNightArb, fc.array(dtArb, { minLength: 1, maxLength: 50 }), (seed, { cam, night }, dts) => {
      const { g, events } = setup(seed, night, cam);
      const deadline = deadlineOf(cam, night);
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
          if (cam === 3) {
            const warns = events.filter((e) => e.type === 'ghost_warning');
            assert.equal(warns.length, 1, 'CAM 3: đúng 1 Ghost_Warning');
            assert.equal(warns[0].data.source, 'late');
            assert.equal(g.ghost?.phase, 'warning');
            assert.equal(g.ghost.cam3, true);
          }
        }
        break;
      }
    }),
    { numRuns: 200 },
  );
});

// Req 26.2: Đêm 1–2 (CAM 1 original), Anomaly CAM 1 không bị báo/bắt vào `cam1smash` đúng khi tuổi đạt 15 s.
// Không xem camera nào (watching null) nên chỉ mốc tuổi kích hoạt, Watch_Time không góp phần.
test('Property 9c: Đêm 1–2, CAM 1 original vào cam1smash lúc 15 s, không sớm hơn', () => {
  fc.assert(
    fc.property(seedArb, fc.constantFrom(1, 2), fc.array(dtArb, { minLength: 1, maxLength: 50 }), (seed, night, dts) => {
      const { g, events } = setup(seed, night, 1);
      assert.equal(g.cam1Mode, 'original');
      let i = 0;
      for (;;) {
        const a = g.anomalies.get(1);
        assert.ok(a, 'CAM 1: Anomaly biến mất trước hạn chót');
        assert.ok(a.age < CAM1_DEADLINE, `CAM 1: tuổi ${a.age} ≥ ${CAM1_DEADLINE} mà chưa vào cam1smash`);
        g.update(dts[i++ % dts.length]);
        const b = g.anomalies.get(1);
        assert.ok(b, 'CAM 1: Anomaly biến mất trước hạn chót');
        assert.equal(g.status, 'playing');
        if (b.age < CAM1_DEADLINE) {
          assert.equal(b.stage, null, `CAM 1: vào stage sớm ở tuổi ${b.age}`);
          assert.equal(events.some((e) => e.type === 'cam1_smash'), false);
          continue;
        }
        // Khung tuổi vượt mốc: luật phải kích hoạt ngay.
        assert.equal(b.stage, 'cam1smash', `CAM 1: tuổi ${b.age} ≥ ${CAM1_DEADLINE} mà không vào cam1smash`);
        assert.equal(events.filter((e) => e.type === 'cam1_smash').length, 1);
        assert.equal(g.cam1.destroyed, false);
        assert.ok(!events.some((e) => e.type === 'ghost_warning' || e.type === 'cam4_turn'));
        break;
      }
    }),
    { numRuns: 200 },
  );
});

// CAM 3 được miễn Lifetime ở mọi Night tới CAM3_DEADLINES (Req 6.7) nên không nằm trong tập camera ở đây.
test('Property 9b: Đêm 1–2, CAM 2/4/5 không vào stage; Anomaly hết hạn theo Lifetime 30 s', () => {
  fc.assert(
    fc.property(seedArb, fc.constantFrom(1, 2), fc.constantFrom(2, 4, 5), fc.array(dtArb, { minLength: 1, maxLength: 50 }), (seed, night, cam, dts) => {
      const { g, events } = setup(seed, night, cam);
      assert.equal(g.isActive(5), false, `Đêm ${night}: CAM 5 không được hoạt động`);
      let i = 0;
      for (;;) {
        const prev = g.anomalies.get(cam).age;
        const dt = dts[i++ % dts.length];
        g.update(dt);
        assert.equal(g.status, 'playing', `Đêm ${night} CAM ${cam}: Night kết thúc ở tuổi ${prev + dt}`);
        assert.ok(!events.some((e) => e.type === 'ghost_warning' || e.type === 'cam4_turn'), `Đêm ${night}: luật Đêm 3 hoặc Ghost_Trigger kích hoạt`);
        assert.equal(g.ghost, null);
        assert.equal(g.pending, null);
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

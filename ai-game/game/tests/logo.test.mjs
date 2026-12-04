import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LOGO_W, LOGO_H, LOGO_GEOM, LOGO_INTRO_DURATION, FINGER_AMP, FINGER_PERIOD,
  logoState, ledLevel, logoSoundSchedule,
} from '../src/logo_anim.js';

// Tolerance px của Requirement tính trên ảnh rộng 1024.
const to1024 = (px) => px * 1024 / LOGO_W;

test('phase của Logo_Intro tại các mốc', () => {
  const want = [[0, 'fade'], [0.7, 'eye'], [1.85, 'led'], [2.4, 'rise'], [2.9, 'settle'],
    [3.1, 'idle'], [4.6, 'out'], [5.0, 'done']];
  for (const [t, p] of want) assert.equal(logoState(t, { intro: true }).phase, p, `t = ${t}`);
  assert.equal(logoState(4.6).phase, 'idle');
  assert.equal(logoState(5.0).phase, 'idle');
});

test('logoState(-1) bằng logoState(0)', () => {
  assert.deepEqual(logoState(-1), logoState(0));
  assert.deepEqual(logoState(-1, { intro: true }), logoState(0, { intro: true }));
});

test('alpha, rise, finger, led tại các mốc', () => {
  assert.equal(logoState(0).alpha, 0);
  assert.equal(logoState(0.6).alpha, 1);
  assert.equal(logoState(LOGO_INTRO_DURATION, { intro: true }).alpha, 0);
  assert.equal(logoState(1.89).led, 0);
  assert.ok(logoState(1.95).led > 0);
  assert.equal(logoState(2.0).hands[0].rise, 0);
  assert.equal(logoState(2.8).hands[0].rise, 1);
  assert.equal(logoState(2.8).hands.every((h) => h.finger === 0), true);
  assert.equal(logoState(1.0).eyeX !== 0, true);
  assert.equal(logoState(2.0).eyeX, 0);
});

test('eyeX: liếc trái, dừng, liếc phải, dừng, về giữa; liên tục trong [−1, 1]', () => {
  const at = (u) => logoState(0.6 + u * 1.2).eyeX;
  assert.equal(logoState(0.6).eyeX, 0);
  assert.equal(logoState(1.8).eyeX, 0);
  assert.equal(at(0.29), -1);
  assert.equal(at(0.73), 1);
  let prev = logoState(0.6).eyeX, maxD = 0;
  for (let i = 1; i <= 1200; i++) {
    const x = logoState(0.6 + i * 0.001).eyeX;
    assert.ok(x >= -1 && x <= 1, `t = ${0.6 + i * 0.001}`);
    maxD = Math.max(maxD, Math.abs(x - prev)); prev = x;
  }
  assert.ok(maxD < 0.01, `max |Δ| = ${maxD}`);
});

test('ledLevel: bình thường 0 ↔ 1, giới hạn 0,25 ↔ 0,75', () => {
  assert.equal(ledLevel(0.2, false), 1);
  assert.equal(ledLevel(0.7, false), 0);
  assert.equal(ledLevel(0.6, true), 0.75);
  assert.equal(ledLevel(2.0, true), 0.25);
});

test('kích thước ảnh và hình học ước lượng (quy đổi về ảnh 1024)', () => {
  assert.equal(LOGO_W, 1344); assert.equal(LOGO_H, 756);
  assert.equal(LOGO_GEOM.calibrated, false);
  const amp = to1024(FINGER_AMP);
  assert.ok(amp >= 2 && amp <= 8);
  assert.ok(FINGER_PERIOD >= 0.6 && FINGER_PERIOD <= 2);
  const { iris, range, face } = LOGO_GEOM.eye;
  assert.ok(iris + range <= face - 2);
});

test('logoSoundSchedule(Infinity): 7 tick, 1 impact, 1 buzz', () => {
  const s = logoSoundSchedule(Infinity);
  const n = (id) => s.filter((e) => e.id === id).length;
  assert.equal(n('logoTick'), 7);
  assert.equal(n('logoImpact'), 1);
  assert.equal(n('logoBuzz'), 1);
  assert.ok(s.filter((e) => e.id === 'logoTick').every((e) => e.t < 4.5));
});

test('logoSoundSchedule(0.3): không có impact và buzz', () => {
  const s = logoSoundSchedule(0.3);
  assert.equal(s.some((e) => e.id === 'logoImpact' || e.id === 'logoBuzz'), false);
  assert.ok(s.every((e) => e.t < 0.3));
});

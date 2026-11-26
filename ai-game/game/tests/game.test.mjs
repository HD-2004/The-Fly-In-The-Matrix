import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, anomalyVisibility, NIGHT_TIME, PARALYSIS, BRAIN_TOTAL } from '../src/game.js';

const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };
const run = (g, secs, step = 0.1) => { for (let t = 0; t < secs; t += step) g.update(step); };

test('đêm 1 cần 2, đêm 2 cần 4, đêm 3 cần 6; CAM 5 chỉ có ở đêm 3', () => {
  const g = new Game();
  g.startNight(1); assert.equal(g.cfg.need, 2); assert.equal(g.isActive(5), false);
  g.startNight(2); assert.equal(g.cfg.need, 4); assert.equal(g.isActive(5), false);
  g.startNight(3); assert.equal(g.cfg.need, 6); assert.equal(g.isActive(5), true);
});

test('hết 5 phút mà chưa đủ số báo cáo thì thua', () => {
  const g = new Game(seq([0.99])); // luôn chọn camera cuối, không ai báo
  let lost = false; g.emit = (t) => { if (t === 'lost') lost = true; };
  g.startNight(1);
  run(g, NIGHT_TIME + 1);
  assert.equal(g.status, 'lost'); assert.equal(lost, true);
});

test('báo cáo đúng khi hiện tượng lạ đang hiện rõ', () => {
  const g = new Game(seq([0]));
  g.startNight(1);
  run(g, 6.5); // spawn lúc 6s
  assert.ok(g.anomalies.has(1));
  run(g, 1.5); // age ~1.5 => hiện rõ
  const r = g.report(1);
  assert.equal(r.ok, true); assert.equal(g.reported, 1);
  assert.equal(g.anomalies.has(1), false);
});

test('báo cáo khi chưa có gì: tê liệt 5 giây, không báo được', () => {
  const g = new Game(seq([0]));
  g.startNight(1);
  const r = g.report(2);
  assert.equal(r.ok, false); assert.equal(g.paralysis, PARALYSIS);
  assert.equal(g.report(2).reason, 'paralysed');
  run(g, PARALYSIS + 0.1);
  assert.equal(g.paralysis, 0);
});

test('não ruồi: tối đa 5 lần cho cả game, tắt sớm thì hoàn lại', () => {
  const g = new Game();
  g.startNight(1);
  for (let c = 1; c <= 4; c++) assert.equal(g.toggleBrain(c).ok, true);
  assert.equal(g.brainLeft, BRAIN_TOTAL - 4);
  assert.equal(g.toggleBrain(1).armed, false); // tắt => hoàn lại
  assert.equal(g.brainLeft, BRAIN_TOTAL - 3);
  assert.equal(g.toggleBrain(5).ok, false); // CAM 5 chưa hoạt động đêm 1
  g.startNight(3);
  assert.equal(g.brainLeft, BRAIN_TOTAL - 3); // không hồi đầy khi sang đêm
});

test('não ruồi tự báo cáo, chính xác 100%, rồi đèn báo nháy đến khi xem camera', () => {
  const g = new Game(seq([0]));
  g.startNight(1);
  g.toggleBrain(1);
  run(g, 8);
  assert.equal(g.reported, 1);
  assert.equal(g.alerts.has(1), true);
  assert.equal(g.armed.has(1), false);
  g.viewCam(1);
  assert.equal(g.alerts.has(1), false);
});

test('đủ số báo cáo thì thắng đêm', () => {
  const g = new Game(seq([0]));
  g.startNight(1);
  g.toggleBrain(1);
  g.toggleBrain(2);
  g.toggleBrain(3);
  g.toggleBrain(4);
  g.reported = 1;
  run(g, 200);
  assert.ok(['won', 'playing'].includes(g.status));
  g.reported = 2; g.update(0.1);
  assert.equal(g.status, 'won');
});

test('độ hiện rõ: ẩn, tăng dần, giữ, giảm', () => {
  assert.equal(anomalyVisibility(0), 0);
  assert.equal(anomalyVisibility(2), 1);
  assert.ok(anomalyVisibility(5) > 0 && anomalyVisibility(5) < 1);
  assert.equal(anomalyVisibility(5.9), 0);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { Game, anomalyVisibility, gameClockSecs, CLOCK_SPAN, PARALYSIS, BRAIN_TOTAL, CAM3_FIGURES, CAM3_SCENES, CAM3_INTRUDER_SRC, PAINTING_EVENT } from '../src/game.js';
import { seq, run, newGame } from './helpers.mjs';

test('đêm 1 cần 2, đêm 2 cần 4, đêm 3 cần 6; CAM 5 chỉ có ở đêm 3', () => {
  const g = new Game();
  g.startNight(1); assert.equal(g.cfg.need, 2); assert.equal(g.isActive(5), false);
  g.startNight(2); assert.equal(g.cfg.need, 4); assert.equal(g.isActive(5), false);
  g.startNight(3); assert.equal(g.cfg.need, 6); assert.equal(g.isActive(5), true);
});

test('hết thời lượng đêm (300/270/300 giây) mà chưa đủ số báo cáo thì thua', () => {
  [300, 270, 300].forEach((dur, i) => {
    // Đêm 1–2: chọn camera cuối nên không bao giờ sinh ở CAM 1 (tối đa 2 Anomaly cùng lúc), tránh luật
    // hạn chót 15 giây của CAM 1 gốc (Req 26.2). Đêm 3: seq([0]) luôn chọn Free_Camera đầu tiên nên không
    // bao giờ sinh ở CAM 5, tránh luật hạn chót 10 giây của CAM 5 (Req 13.4).
    const g = newGame(seq([i === 2 ? 0 : 0.99]));
    let lost = false; g.emit = (t) => {
      if (t === 'lost') lost = true;
      assert.notEqual(t, 'cam1_smash', 'hết giờ không được đi qua Cam1_Smash');
    };
    g.startNight(i + 1);
    assert.equal(g.cfg.duration, dur); assert.equal(g.timeLeft, dur);
    run(g, g.cfg.duration - 1);
    assert.equal(g.status, 'playing');
    run(g, 2);
    assert.equal(g.status, 'lost'); assert.equal(lost, true); assert.equal(g.timeLeft, 0);
  });
});

// Req 13.4, 13.5: Đêm 3, Anomaly CAM 5 không được báo sau 10 giây thì thua (reason null).
const cam5Night = () => {
  const g = newGame(seq([0.99])); // chọn camera cuối trong [1..5] → CAM 5
  const ev = [];
  g.emit = (type, data) => ev.push({ type, data });
  g.startNight(3);
  return { g, ev };
};

test('Đêm 3: Anomaly CAM 5 không được báo thì thua lúc 10 giây, reason null', () => {
  const { g, ev } = cam5Night();
  g.update(6); // FIRST_SPAWN
  assert.ok(g.anomalies.has(5));
  g.update(9.9);
  assert.equal(g.status, 'playing');
  g.update(0.2);
  assert.equal(g.status, 'lost');
  const lost = ev.filter((e) => e.type === 'lost');
  assert.equal(lost.length, 1);
  assert.equal(lost[0].data.reason, null);
});

test('Đêm 3: Fly_Brain gắn trên CAM 5 bắt được Anomaly thì không thua', () => {
  const { g, ev } = cam5Night();
  assert.equal(g.toggleBrain(5).ok, true);
  g.update(6);
  assert.ok(g.anomalies.has(5));
  g.update(1); // Fly_Brain bắt khi age ≥ 1
  assert.equal(g.reported, 1);
  g.update(10);
  assert.equal(g.status, 'playing');
  assert.equal(ev.some((e) => e.type === 'lost'), false);
});

test('Game_Clock chạy từ 00:00:00 đến 06:00:00 theo thời lượng đêm', () => {
  for (const dur of [300, 270, 300]) {
    assert.equal(gameClockSecs(dur, dur), 0);
    assert.equal(gameClockSecs(dur, dur / 2), CLOCK_SPAN / 2);
    assert.equal(gameClockSecs(dur, 0), CLOCK_SPAN);
    assert.equal(gameClockSecs(dur, -5), CLOCK_SPAN); // kẹp biên
  }
});

test('báo cáo đúng khi hiện tượng lạ đang hiện rõ', () => {
  const g = newGame(seq([0]));
  g.startNight(1);
  run(g, 6.5); // spawn lúc 6s
  assert.ok(g.anomalies.has(1));
  run(g, 1.5); // age ~1.5 => hiện rõ
  const r = g.report(1);
  assert.equal(r.ok, true); assert.equal(g.reported, 1);
  assert.equal(g.anomalies.has(1), false);
});

test('báo cáo khi chưa có gì: tê liệt 5 giây, không báo được', () => {
  const g = newGame(seq([0]));
  g.startNight(1);
  const r = g.report(2);
  assert.equal(r.ok, false); assert.equal(g.paralysis, PARALYSIS);
  assert.equal(g.report(2).reason, 'paralysed');
  run(g, PARALYSIS + 0.1);
  assert.equal(g.paralysis, 0);
});

test('não ruồi: tối đa 5 lần cho cả game, đã bật thì không tắt được', () => {
  const g = new Game();
  g.startNight(1);
  for (let c = 1; c <= 4; c++) assert.equal(g.toggleBrain(c).ok, true);
  assert.equal(g.brainLeft, BRAIN_TOTAL - 4);
  assert.deepEqual(g.toggleBrain(1), { ok: false, reason: 'locked' }); // Req 8.3
  assert.equal(g.brainLeft, BRAIN_TOTAL - 4); // không hoàn lượt
  assert.ok(g.armed.has(1));
  assert.equal(g.toggleBrain(5).ok, false); // CAM 5 chưa hoạt động đêm 1
  g.startNight(3);
  assert.equal(g.brainLeft, BRAIN_TOTAL - 4); // không hồi lượt khi sang đêm
});

// Req 8.3, 8.14, 22.2: bấm lại camera đang gắn Fly_Brain → 'locked', không đổi trạng thái.
test('não ruồi locked: hết lượt vẫn trả locked (không phải empty) cho camera đang gắn', () => {
  const g = new Game();
  g.startNight(1);
  assert.equal(g.toggleBrain(1).ok, true);
  g.brainLeft = 0;
  assert.deepEqual(g.toggleBrain(1), { ok: false, reason: 'locked' });
  assert.deepEqual(g.toggleBrain(2), { ok: false, reason: 'empty' });
  assert.equal(g.brainLeft, 0);
  assert.deepEqual([...g.armed], [1]);
});

test('não ruồi locked: camera đang gắn có Brain_Alert, bấm lại thì alerts giữ nguyên', () => {
  const g = newGame(seq([0]));
  g.startNight(1);
  g.toggleBrain(1);
  run(g, 8); // Fly_Brain bắt Anomaly CAM 1 → Brain_Alert, rời armed
  assert.equal(g.alerts.has(1), true);
  assert.equal(g.toggleBrain(1).ok, true); // gắn lại khi đèn báo còn nháy
  const alerts = [...g.alerts].sort();
  const left = g.brainLeft;
  assert.deepEqual(g.toggleBrain(1), { ok: false, reason: 'locked' });
  assert.deepEqual([...g.alerts].sort(), alerts);
  assert.equal(g.brainLeft, left);
  assert.ok(g.armed.has(1));
});

test('não ruồi locked: tạm dừng thì bấm lại camera đang gắn trả paused', () => {
  const g = new Game();
  g.startNight(1);
  g.toggleBrain(1);
  g.paused = true;
  assert.deepEqual(g.toggleBrain(1), { ok: false, reason: 'paused' });
  assert.equal(g.brainLeft, BRAIN_TOTAL - 1);
  assert.ok(g.armed.has(1));
});

test('não ruồi tự báo cáo, chính xác 100%, rồi đèn báo nháy đến khi xem camera', () => {
  const g = newGame(seq([0]));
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
  const g = newGame(seq([0]));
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

// Req 8.10, 8.13: Fly_Brain đang gắn bị mất khi Night kết thúc, thử lại hoặc bị bỏ.
const brainSum = (g) => g.brainLeft + g.armed.size + g.brainCaught + g.brainLostCam4 + g.brainLostCam1 + g.brainLostNight;
const armTwo = () => {
  const g = newGame(seq([0.99]));
  g.startNight(1);
  assert.equal(g.toggleBrain(1).ok, true);
  assert.equal(g.toggleBrain(2).ok, true);
  assert.equal(brainSum(g), BRAIN_TOTAL);
  return g;
};
const assertLostTwo = (g) => {
  assert.equal(g.armed.size, 0);
  assert.equal(g.brainLostNight, 2);
  assert.equal(g.brainLeft, 3);
  assert.equal(g.brainCaught, 0);
  assert.equal(brainSum(g), BRAIN_TOTAL);
};

test('Fly_Brain đang gắn mất khi thắng Night', () => {
  const g = armTwo();
  g.reported = 2; g.update(0.1); // trước FIRST_SPAWN nên não ruồi chưa bắt gì
  assert.equal(g.status, 'won');
  assertLostTwo(g);
  g.startNight(2); // không tính trùng
  assertLostTwo(g);
});

test('Fly_Brain đang gắn mất khi thua Night', () => {
  const g = armTwo();
  g.timeLeft = 0.05; g.update(0.1);
  assert.equal(g.status, 'lost');
  assertLostTwo(g);
  g.startNight(1); // thử lại sau thua không tính trùng
  assertLostTwo(g);
});

test('Fly_Brain đang gắn mất khi thử lại cùng Night bằng startNight', () => {
  const g = armTwo();
  g.update(0.1);
  g.startNight(1);
  assert.equal(g.status, 'playing');
  assertLostTwo(g);
});

test('Fly_Brain đang gắn mất khi abandonNight()', () => {
  const g = armTwo();
  g.abandonNight();
  assert.equal(g.status, 'idle');
  assertLostTwo(g);
  g.abandonNight(); // idempotent
  assertLostTwo(g);
});

// Req 14, 15: luật Painting_Woman (CAM 3) và Wax_Figure phá CAM 4 ở Đêm 3.
// Anomaly được gắn trực tiếp, spawnTimer rất lớn để không sinh ngẫu nhiên. dt là số nhị phân chính xác.
const night3 = () => {
  const g = newGame(seq([0]));
  const ev = [];
  g.emit = (type, data) => ev.push({ type, data });
  g.startNight(3);
  g.spawnTimer = 1e9;
  return { g, ev };
};
const inject = (g, cam, age) =>
  g.anomalies.set(cam, { age, caught: false, seenAt: null, variant: g.pickVariant(cam), stage: null });
const types = (ev) => ev.map((e) => e.type);
const lostReason = (ev) => ev.find((e) => e.type === 'lost')?.data.reason;

// CAM 3 quá CAM3_DEADLINES[3] = 20 ở frame đầu tiên (age 19,5 + 0,5) → Ghost_Trigger 'late' → Ghost_Warning;
// quay ra Rear_View → Ghost_Jumpscare ở lần update kế tiếp (Req 29.10).
const startScare = (g, ev) => {
  inject(g, 3, 19.5);
  g.update(0.5);
  assert.equal(g.anomalies.get(3).stage, 'painting');
  assert.deepEqual(ev.find((e) => e.type === 'ghost_warning').data, { sign: 'knock', source: 'late' }); // ghostRng 0,5 → knock
  assert.equal(g.ghost.phase, 'warning');
  g.setFacingRear(true);
  g.update(0.5);
  assert.equal(g.ghost.phase, 'scare');
  assert.equal(g.ghost.t, 0);
  assert.ok(types(ev).includes('ghost_scare_start'));
};

test('Đêm 3: Ghost_Jumpscare kết thúc khi timeLeft đúng 15 lúc trừ → thua, reason painting', () => {
  const { g, ev } = night3();
  startScare(g, ev);
  assert.equal(PAINTING_EVENT, 4);
  g.timeLeft = 15 + PAINTING_EVENT; // 19: sau 4 giây Ghost_Jumpscare còn đúng 15
  for (let i = 0; i < PAINTING_EVENT / 0.5; i++) g.update(0.5); // 8 lần
  assert.equal(g.status, 'lost');
  assert.equal(g.timeLeft, 0);
  assert.equal(g.ghost, null);
  assert.equal(lostReason(ev), 'painting');
  const t = types(ev);
  assert.ok(t.indexOf('lost') < t.indexOf('ghost_scare_end'), 'lost phát trước ghost_scare_end');
  assert.deepEqual(ev.find((e) => e.type === 'ghost_scare_end').data, { lost: true });
});

test('Đêm 3: Ghost_Jumpscare kết thúc khi timeLeft 15,01 lúc trừ → tiếp tục chơi', () => {
  const { g, ev } = night3();
  startScare(g, ev);
  g.timeLeft = 15.01 + PAINTING_EVENT; // 19,01
  for (let i = 0; i < PAINTING_EVENT / 0.5; i++) g.update(0.5); // 8 lần
  assert.equal(g.status, 'playing');
  assert.ok(g.timeLeft > 0 && g.timeLeft < 0.02);
  assert.equal(g.ghost, null);
  assert.equal(g.anomalies.has(3), false);
  assert.equal(g.paralysis, PARALYSIS);
  assert.equal(g.reported, 0);
  assert.equal(types(ev).includes('lost'), false);
  assert.deepEqual(ev.find((e) => e.type === 'ghost_scare_end').data, { lost: false });
});

test('Đêm 3: hết giờ thông thường → lost với reason null', () => {
  const { g, ev } = night3();
  for (let i = 0; i < 599; i++) g.update(0.5);
  assert.equal(g.status, 'playing');
  g.update(0.5);
  assert.equal(g.status, 'lost');
  assert.equal(lostReason(ev), null);
});

test('Đêm 3: Ghost_Jumpscare kết thúc đúng sau 4 giây, Night_Timer vẫn chạy, report trả busy, rồi trừ 15 giây', () => {
  const { g, ev } = night3();
  startScare(g, ev); // 300 - 0.5 - 0.5
  g.update(PAINTING_EVENT - 0.5); // 3,5
  assert.equal(g.ghost?.phase, 'scare');
  assert.equal(types(ev).includes('ghost_scare_end'), false);
  assert.deepEqual(g.report(1), { ok: false, reason: 'busy' });
  assert.equal(g.paralysis, 0);
  assert.equal(g.timeLeft, 300 - 0.5 - 0.5 - 3.5); // 295,5
  g.update(0.5);
  assert.equal(g.ghost, null);
  assert.ok(types(ev).includes('ghost_scare_end'));
  assert.equal(g.paralysis, PARALYSIS);
  assert.equal(g.timeLeft, 300 - 0.5 - 0.5 - PAINTING_EVENT - 15);
});

// Đưa Anomaly CAM 4 tới lúc quay đầu (age 14,5 + 0,5 = 15).
const startTurn = (g, ev) => {
  inject(g, 4, 14.5);
  g.update(0.5);
  assert.equal(g.anomalies.get(4).stage, 'cam4turn');
  assert.ok(types(ev).includes('cam4_turn'));
};

test('Đêm 3: CAM 4 bị phá đúng 1,5 giây sau khi quay đầu, Night_Timer vẫn chạy', () => {
  const { g, ev } = night3();
  startTurn(g, ev);
  g.update(1);
  assert.equal(g.cam4.destroyed, false);
  assert.equal(g.timeLeft, 298.5);
  g.update(0.5);
  assert.equal(g.cam4.destroyed, true);
  assert.equal(g.cam4.outage, 60);
  assert.equal(g.anomalies.has(4), false);
  assert.equal(g.reported, 0);
  assert.equal(g.isActive(4), false);
  assert.equal(g.timeLeft, 298);
  assert.ok(types(ev).includes('cam4_destroyed'));
});

test('Đêm 3: phá CAM 4 khi đang gắn Fly_Brain → brain_lost, brainLeft không tăng', () => {
  const { g, ev } = night3();
  startTurn(g, ev);
  assert.equal(g.toggleBrain(4).ok, true); // Anomaly đang quay đầu nên Fly_Brain không bắt được
  assert.equal(g.brainLeft, BRAIN_TOTAL - 1);
  g.update(1.5);
  assert.equal(g.cam4.destroyed, true);
  assert.deepEqual(ev.find((e) => e.type === 'brain_lost').data, { cam: 4 });
  assert.equal(g.brainLostCam4, 1);
  assert.equal(g.armed.has(4), false);
  assert.equal(g.brainLeft, BRAIN_TOTAL - 1);
  assert.equal(g.brainCaught, 0);
  assert.equal(g.reported, 0);
});

test('Đêm 3: CAM 4 khôi phục sau 60 giây chơi (tạm dừng không tính) rồi có thể bị phá lại', () => {
  const { g, ev } = night3();
  startTurn(g, ev);
  g.update(1.5);
  assert.equal(g.cam4.destroyed, true);
  for (let i = 0; i < 60; i++) g.update(0.5); // 30 giây
  assert.equal(g.cam4.destroyed, true);
  // Tạm dừng 30 giây: không gọi update → bộ đếm không giảm.
  assert.equal(g.cam4.outage, 30);
  for (let i = 0; i < 59; i++) g.update(0.5); // thêm 29,5 giây
  assert.equal(g.cam4.destroyed, true);
  assert.equal(types(ev).includes('cam4_restored'), false);
  g.update(0.5);
  assert.equal(g.cam4.destroyed, false);
  assert.equal(g.isActive(4), true);
  assert.ok(types(ev).includes('cam4_restored'));
  // Luật 15 giây áp dụng lại cho Anomaly CAM 4 mới.
  ev.length = 0;
  startTurn(g, ev);
  g.update(1.5);
  assert.equal(g.cam4.destroyed, true);
  assert.equal(g.cam4.outage, 60);
  assert.equal(types(ev).filter((t) => t === 'cam4_destroyed').length, 1);
  assert.equal(g.status, 'playing');
});

// Req 15.9, 15.14, 15.16, 15.17, 15.23, 15.25, 15.26: ví dụ Roaming_Scare, Approach_Phase và Lunge (Đêm 3, CAM4_Destroyed).
// rng seq([0]) nên pickFreeRoam luôn chọn Free_Camera đầu tiên trong ROAM_CAMS còn lại.
const roamNight = () => {
  const { g, ev } = night3();
  g.timeLeft = 1e6;
  inject(g, 4, 15);
  while (!g.cam4.destroyed) g.update(0.5);
  assert.ok(g.roam);
  ev.length = 0;
  return { g, ev };
};
// Đưa lượt theo lịch đến hạn, rồi đẩy lượt kế tiếp ra xa để không xen vào ví dụ.
const dueRoam = (g) => { g.roam.nextAt = 0.25; g.update(0.5); g.roam.nextAt = 1e9; };
// Chiếm camera bằng Anomaly đã bị bắt: không chịu hạn chót Đêm 3, tồn tại đến age 30.
const block = (g, cam) => g.anomalies.set(cam, { age: 0, caught: true, seenAt: null, variant: {}, stage: null });
const shows = (ev, kind) => ev.filter((e) => e.type === 'roam_show' && (kind == null || e.data.kind === kind));
const steps = (g, n, dt = 0.5) => { for (let i = 0; i < n; i++) g.update(dt); };

test('Roaming_Scare: báo cáo lần chính → đúng một Extra ở camera khác; báo cáo Extra → không còn lần nào', () => {
  const { g, ev } = roamNight();
  dueRoam(g);
  assert.deepEqual(g.roam.active && { cam: g.roam.active.cam, kind: g.roam.active.kind }, { cam: 1, kind: 'main' });
  assert.deepEqual(g.report(1), { ok: false, reason: 'none' });
  assert.equal(g.paralysis, PARALYSIS);
  assert.equal(g.reported, 0);
  assert.equal(g.roam.pending, null);
  assert.equal(g.roam.active.kind, 'extra');
  assert.notEqual(g.roam.active.cam, 1);
  assert.equal(shows(ev, 'extra').length, 1);
  g.paralysis = 0; // bỏ qua tê liệt để báo cáo Extra ngay
  const extraCam = g.roam.active.cam;
  assert.deepEqual(g.report(extraCam), { ok: false, reason: 'none' });
  assert.equal(g.roam.active, null);
  assert.equal(g.roam.pending, null);
  assert.equal(g.roam.deferred, 0);
  steps(g, 20); // 10 giây
  assert.equal(shows(ev).length, 2);
  assert.equal(g.reported, 0);
  assert.equal(g.status, 'playing');
});

test('Roaming_Scare: Extra chuyển Pending khi mọi camera hợp lệ có Anomaly, thử lại mỗi 3 giây, 5 giây tính từ lúc xuất hiện', () => {
  const { g, ev } = roamNight();
  dueRoam(g);
  assert.equal(g.roam.active.cam, 1);
  [2, 3, 5].forEach((c) => block(g, c));
  g.report(1);
  assert.equal(g.roam.active, null);
  assert.deepEqual(g.roam.pending, { excluded: 1, retry: 3 });
  steps(g, 6); // lần thử lại thứ nhất lúc 3 giây: vẫn không có camera
  assert.equal(g.roam.active, null);
  assert.ok(g.roam.pending);
  assert.equal(shows(ev, 'extra').length, 0);
  g.anomalies.delete(2);
  steps(g, 5); // 2,5 giây: chưa tới lần thử lại
  assert.equal(g.roam.active, null);
  g.update(0.5); // lần thử lại thứ hai lúc 6 giây
  assert.equal(g.roam.pending, null);
  assert.deepEqual({ cam: g.roam.active.cam, kind: g.roam.active.kind }, { cam: 2, kind: 'extra' });
  assert.equal(g.roam.active.t, 0);
  steps(g, 9); // 4,5 giây kể từ lúc xuất hiện
  assert.ok(g.roam.active);
  g.update(0.5);
  assert.equal(g.roam.active, null);
  assert.deepEqual(ev.find((e) => e.type === 'roam_end' && e.data.kind === 'extra').data, { cam: 2, reason: 'timeout', kind: 'extra' });
});

test('Roaming_Scare: Pending_Extra bị hủy khi CAM 4 khôi phục', () => {
  const { g, ev } = roamNight();
  dueRoam(g);
  [2, 3, 5].forEach((c) => block(g, c));
  g.report(1);
  assert.ok(g.roam.pending);
  g.cam4.outage = 0.25;
  g.update(0.5);
  assert.equal(g.cam4.destroyed, false);
  assert.equal(g.roam, null);
  assert.ok(types(ev).includes('cam4_restored'));
  [2, 3, 5].forEach((c) => g.anomalies.delete(c));
  steps(g, 10);
  assert.equal(shows(ev, 'extra').length, 0);
});

test('Roaming_Scare: lượt theo lịch hoãn và thử lại mỗi 3 giây khi CAM 1, 2, 3, 5 đều có Anomaly', () => {
  const { g, ev } = roamNight();
  [1, 2, 3, 5].forEach((c) => block(g, c));
  dueRoam(g);
  assert.equal(g.roam.active, null);
  assert.equal(g.roam.deferred, 1);
  assert.equal(g.roam.retry, 3);
  steps(g, 6); // thử lại lúc 3 giây, vẫn bị chặn
  assert.equal(g.roam.active, null);
  assert.equal(g.roam.deferred, 1);
  g.anomalies.delete(2);
  steps(g, 5);
  assert.equal(g.roam.active, null);
  g.update(0.5); // thử lại lúc 6 giây
  assert.deepEqual({ cam: g.roam.active.cam, kind: g.roam.active.kind }, { cam: 2, kind: 'main' });
  assert.equal(g.roam.deferred, 0);
  assert.equal(shows(ev).length, 1);
});

test('Approach_Phase: xem 1,9 giây, rời, xem lại 1,9 giây → chưa lao; xem 2 giây liên tục → lao; Lunge kéo dài đúng 1,0 giây và báo cáo trả busy', () => {
  const { g, ev } = roamNight();
  dueRoam(g);
  const a = g.roam.active;
  assert.equal(a.cam, 1);
  g.setWatching(1);
  steps(g, 3); g.update(0.4);
  assert.equal(a.lunging, null);
  g.setWatching(null);
  assert.equal(a.approach, null);
  g.setWatching(1);
  steps(g, 3); g.update(0.4);
  assert.equal(a.lunging, null);
  assert.equal(types(ev).includes('roam_lunge'), false);
  g.setWatching(2); g.setWatching(1);
  steps(g, 4); // đủ 2 giây liên tục
  assert.equal(a.lunging, 0);
  assert.equal(a.approach, null);
  assert.equal(ev.filter((e) => e.type === 'roam_lunge').length, 1);
  assert.deepEqual(ev.find((e) => e.type === 'roam_lunge').data, { cam: 1 });
  assert.deepEqual(g.report(1), { ok: false, reason: 'busy' });
  assert.equal(g.paralysis, 0);
  assert.equal(a.lunging, 0);
  g.update(0.5);
  assert.equal(g.roam.active, a); // còn Lunge_Hold
  assert.deepEqual(g.report(1), { ok: false, reason: 'busy' });
  g.update(0.5); // tổng 1,0 giây
  assert.equal(g.roam.active, null);
  assert.equal(ev.find((e) => e.type === 'roam_end').data.reason, 'lunge');
  assert.equal(shows(ev, 'extra').length, 0);
  assert.equal(g.reported, 0);
  assert.equal(g.paralysis, 0);
  assert.equal(g.status, 'playing');
});

test('Approach_Phase: bắt đầu xem ở t = 4 vẫn lao dù quá 5 giây', () => {
  const { g, ev } = roamNight();
  dueRoam(g);
  const a = g.roam.active;
  steps(g, 8); // t = 4
  g.setWatching(1);
  steps(g, 3); // t = 5,5, approach 1,5
  assert.equal(g.roam.active, a);
  g.update(0.5); // approach 2 → lao
  assert.equal(types(ev).includes('roam_lunge'), true);
  steps(g, 2);
  assert.equal(ev.find((e) => e.type === 'roam_end').data.reason, 'lunge');
});

test('Approach_Phase: rời camera ở t = 5,5 → kết thúc timeout, không lao', () => {
  const { g, ev } = roamNight();
  dueRoam(g);
  steps(g, 8); // t = 4
  g.setWatching(1);
  steps(g, 3); // t = 5,5
  g.setWatching(null);
  g.update(0.1);
  assert.equal(g.roam.active, null);
  assert.equal(ev.find((e) => e.type === 'roam_end').data.reason, 'timeout');
  assert.equal(types(ev).includes('roam_lunge'), false);
});

test('Approach_Phase: tạm dừng giữa chừng (không gọi update) giữ nguyên bộ đếm', () => {
  const { g, ev } = roamNight();
  dueRoam(g);
  const a = g.roam.active;
  g.setWatching(1);
  g.update(0.5); g.update(0.5);
  const before = { t: a.t, approach: a.approach };
  g.paused = true;
  g.update(5);
  assert.deepEqual({ t: a.t, approach: a.approach }, before);
  g.paused = false;
  g.update(0.5);
  assert.equal(a.lunging, null);
  g.update(0.5); // đủ 2 giây xem thực
  assert.equal(a.lunging, 0);
  assert.equal(ev.filter((e) => e.type === 'roam_lunge').length, 1);
});

test('paused: report và toggleBrain trả reason paused, không đổi trạng thái; update không chạy', () => {
  const g = newGame(seq([0]));
  g.startNight(1);
  run(g, 7.5); // Anomaly CAM 1 hiện rõ
  g.paused = true;
  const before = JSON.stringify({ t: g.timeLeft, age: g.anomalies.get(1).age, p: g.paralysis, b: g.brainLeft });
  assert.deepEqual(g.report(1), { ok: false, reason: 'paused' });
  assert.deepEqual(g.toggleBrain(2), { ok: false, reason: 'paused' });
  g.update(1);
  assert.equal(JSON.stringify({ t: g.timeLeft, age: g.anomalies.get(1).age, p: g.paralysis, b: g.brainLeft }), before);
  g.startNight(1);
  assert.equal(g.paused, false);
});

test('feedState: v, variant, stage, roam, paintingGone; CAM 1 thêm mode, smashT, destroyed', () => {
  const g = newGame(seq([0]));
  g.startNight(1);
  assert.deepEqual(g.feedState(1), {
    mode: 'original', smashT: 0, destroyed: false,
    v: 0, variant: null, stage: null, stageT: 0, roam: null, paintingGone: null,
  });
  // Trường CAM 1 chỉ có trên feed CAM 1.
  assert.deepEqual(g.feedState(2), { passer: null, v: 0, variant: null, stage: null, stageT: 0, roam: null, paintingGone: null });
  run(g, 7.5); // Anomaly CAM 1 tuổi ~1,5, chưa tới hạn chót 15 giây
  const s = g.feedState(1);
  assert.equal(s.v, 1); assert.deepEqual(s.variant, g.anomalies.get(1).variant);
  g.anomalies.set(3, { age: 0, caught: false, seenAt: null, variant: { type: 'eyes', a: 4, b: 5 }, stage: 'painting' });
  g.ghost = { phase: 'scare', t: 1.2, sign: 'laugh', source: 'late', cam3: true };
  const p = g.feedState(3);
  assert.equal(p.v, 1); assert.equal(p.stage, 'painting'); assert.equal(p.stageT, 1.2); assert.equal(p.paintingGone, 4);
  assert.equal(g.feedState(1).paintingGone, null);
  g.roam = { active: { cam: 2, kind: 'main', t: 0.5, approach: 0.3, lunging: null } };
  assert.deepEqual(g.feedState(2).roam, { kind: 'main', t: 0.5, approach: 0.3, lunging: null });
  assert.equal(g.feedState(1).roam, null);
});

// pickVariant(3): rng thứ nhất chọn loại floor(r·5) trong CAM3_TYPES = [eyes, body, swap, pose, intrude].
test('pickVariant(3) với rng ép cho từng loại: a thuộc đúng nhóm, b đúng quy tắc', () => {
  const pv = (vals) => newGame(seq(vals)).pickVariant(3);

  // eyes | body | pose: a = CAM3_FIGURES[floor(r·8)], b = a.
  assert.deepEqual(pv([0.1, 0.5]), { type: 'eyes', a: 6, b: 6 });   // floor(0.5·8)=4 → 6
  assert.deepEqual(pv([0.3, 0]), { type: 'body', a: 0, b: 0 });     // 0 → 0
  assert.deepEqual(pv([0.7, 0.99]), { type: 'pose', a: 10, b: 10 }); // 7 → 10
  for (const v of [pv([0.1, 0.5]), pv([0.3, 0]), pv([0.7, 0.99])]) assert.ok(CAM3_FIGURES.includes(v.a));

  // swap: pickPair(0, 12): a = floor(r·12), b = (a + 1 + floor(r'·11)) % 12, a ≠ b.
  assert.deepEqual(pv([0.5, 0.5, 0]), { type: 'swap', a: 6, b: 7 });
  assert.deepEqual(pv([0.5, 0.99, 0.99]), { type: 'swap', a: 11, b: 10 });

  // intrude: a = CAM3_SCENES[floor(r·4)], b = CAM3_INTRUDER_SRC[a].
  const iv = pv([0.9, 0.6]); // floor(2.4)=2 → 9
  assert.deepEqual(iv, { type: 'intrude', a: 9, b: 8 });
  assert.ok(CAM3_SCENES.includes(iv.a));
  assert.equal(iv.b, CAM3_INTRUDER_SRC[iv.a]);
  assert.deepEqual(pv([0.9, 0]), { type: 'intrude', a: 3, b: 0 });
});

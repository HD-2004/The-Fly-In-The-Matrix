import test from 'node:test';
import assert from 'node:assert/strict';
import { zoomFov, clampPan, PAN_STEP, PAN_MAX } from '../src/view.js';

// Unit test cho zoom và xoay camera ở Monitor_View. Requirements: 4.11, 4.13, 4.14
const DEG = Math.PI / 180;

test('zoomFov(60, 2) ≈ 32.2 độ', () => {
  assert.ok(Math.abs(zoomFov(60, 2) - 32.2) < 0.05, `nhận ${zoomFov(60, 2)}`);
});

test('zoom 2 giảm tan(fov/2) đúng một nửa', () => {
  for (const f of [30, 45, 60, 75, 90]) {
    const got = Math.tan((zoomFov(f, 2) * DEG) / 2);
    const want = Math.tan((f * DEG) / 2) / 2;
    assert.ok(Math.abs(got - want) < 1e-9, `f=${f}: ${got} != ${want}`);
  }
});

test('zoom 1 giữ nguyên fov', () => {
  for (const f of [30, 45, 60, 75, 90]) assert.equal(zoomFov(f, 1), f);
});

test('clampPan bước 5 độ, kẹp trong ±25 và quay về được từ biên', () => {
  assert.equal(PAN_STEP, 5);
  assert.equal(PAN_MAX, 25);
  assert.equal(clampPan(0, PAN_STEP), 5);
  assert.equal(clampPan(0, -PAN_STEP), -5);

  // Nhấn liên tục sang phải: tăng từng bước 5 rồi dừng ở 25
  let a = 0;
  for (let i = 1; i <= 10; i++) {
    a = clampPan(a, PAN_STEP);
    assert.equal(a, Math.min(i * PAN_STEP, PAN_MAX));
  }
  assert.equal(a, PAN_MAX);
  assert.equal(clampPan(a, -PAN_STEP), 20); // quay về từ biên phải

  // Nhấn liên tục sang trái: dừng ở -25
  let b = 0;
  for (let i = 1; i <= 10; i++) {
    b = clampPan(b, -PAN_STEP);
    assert.equal(b, -Math.min(i * PAN_STEP, PAN_MAX));
  }
  assert.equal(b, -PAN_MAX);
  assert.equal(clampPan(b, PAN_STEP), -20); // quay về từ biên trái
});

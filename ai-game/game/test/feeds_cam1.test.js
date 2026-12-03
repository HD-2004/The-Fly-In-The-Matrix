import test from 'node:test';
import assert from 'node:assert/strict';
import { camName, noSignalLabel } from '../src/feeds.js';

// Req 4.6, 4.7, 24.3, 26: nhãn ô CAM 1 theo Cam1_Mode.
test('camName: mặc định giữ tên cũ, CAM 1 hidden đổi nhãn', () => {
  assert.equal(camName(1), 'CAM 01 - OUTDOOR');
  assert.equal(camName(1, 'original'), 'CAM 01 - OUTDOOR');
  assert.equal(camName(1, 'hidden'), 'CAM 1.1 - HIDDEN');
  assert.equal(camName(4), 'CAM 4 - WAX ROOM');
  assert.equal(camName(4, 'hidden'), 'CAM 4 - WAX ROOM');
});

test('noSignalLabel: "CAM N  NO SIGNAL" với hai dấu cách', () => {
  assert.equal(noSignalLabel(1), 'CAM 1  NO SIGNAL');
  assert.equal(noSignalLabel(1, 'hidden'), 'CAM 1.1  NO SIGNAL');
  for (const c of [2, 3, 4, 5]) assert.equal(noSignalLabel(c, 'hidden'), `CAM ${c}  NO SIGNAL`);
});

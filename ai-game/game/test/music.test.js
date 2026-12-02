import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { baseState, STATE_LEVELS, NIGHT_BED, CAM_LAYER, ENDING_TRACK } from '../src/music.js';
import { TRACKS } from '../src/audio_tracks.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');

test('mọi track được ánh xạ đều có file ogg + m4a trong public/', () => {
  const ids = [...Object.values(NIGHT_BED), ...Object.values(CAM_LAYER), ...Object.values(ENDING_TRACK), 'tension_01', 'menu_sleep', 'drone_near'];
  for (const id of ids) {
    assert.ok(TRACKS[id], `thiếu TRACKS.${id}`);
    for (const ext of ['ogg', 'm4a']) assert.ok(fs.existsSync(path.join(root, 'public', TRACKS[id][ext])), `${id}.${ext}`);
  }
});

test('ngân sách dung lượng: tổng OGG runtime ≤ 20 MB', () => {
  let sum = 0;
  for (const t of Object.values(TRACKS)) sum += fs.statSync(path.join(root, 'public', t.ogg)).size;
  assert.ok(sum <= 20 * 1024 * 1024, `${(sum / 1048576).toFixed(1)} MB`);
});

test('trạng thái nền chỉ phụ thuộc đêm, tiến độ và đồng hồ (không dò Anomaly)', () => {
  assert.equal(baseState.length, 3);
  assert.equal(baseState(1, 0, false), 'CALM');
  assert.equal(baseState(1, 0.5, false), 'UNEASE');
  assert.equal(baseState(2, 0.5, false), 'DREAD');
  assert.equal(baseState(3, 0.1, false), 'DREAD');
  assert.equal(baseState(3, 0.9, true), 'CRITICAL');
});

test('mức lớp của mọi trạng thái nằm trong [0, 1]; IMPACT dìm nhạc nền', () => {
  for (const [k, L] of Object.entries(STATE_LEVELS)) for (const v of Object.values(L)) assert.ok(v >= 0 && v <= 1, k);
  assert.ok(STATE_LEVELS.IMPACT.bed < STATE_LEVELS.CALM.bed);
  assert.ok(STATE_LEVELS.PRE_SCARE.bed < STATE_LEVELS.DREAD.bed);
});

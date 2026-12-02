import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { baseState, STATE_LEVELS, NIGHT_BED, NIGHT_TEXTURE, CAM_LAYER, CAM_LAYER_B, ENDING_BED, MICRO_EVENTS } from '../src/music.js';
import { TRACKS } from '../src/audio_tracks.js';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..');

test('mọi track được ánh xạ đều có file ogg + m4a trong public/', () => {
  const ids = [...Object.values(NIGHT_BED), ...Object.values(NIGHT_TEXTURE), ...Object.values(CAM_LAYER), ...Object.values(CAM_LAYER_B), ...Object.values(ENDING_BED),
    ...MICRO_EVENTS.flatMap((e) => e.ids), 'menu_sleep', 'tone_office', 'hum_fluor', 'static_loop', 'heavy_step', 'wax_joint_a', 'wax_joint_b', 'step_wood_1', 'rumble_far'].filter(Boolean);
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

test('soundscape trong lúc chơi không dùng track nhạc (bed/texture/camera đều là drone/ambience)', () => {
  const musical = ['n1_waiting', 'n2_pressure', 'n3_something', 'cam2_nameless', 'end_be2', 'end_be3', 'end_good', 'end_be1', 'tension_01'];
  const used = [...Object.values(NIGHT_BED), ...Object.values(NIGHT_TEXTURE), ...Object.values(CAM_LAYER), ...Object.values(CAM_LAYER_B), ...Object.values(ENDING_BED)];
  for (const id of used) assert.ok(!musical.includes(id), id);
});

test('sự kiện vi mô: id duy nhất, cooldown ≥ 30 s, gain ≤ 0,8, mỗi đêm có trọng số, sự kiện sát người chỉ từ đêm 2', () => {
  const seen = new Set();
  for (const e of MICRO_EVENTS) {
    assert.ok(!seen.has(e.id), e.id); seen.add(e.id);
    assert.ok(e.cd >= 30, e.id);
    assert.ok(e.gain[1] <= 0.8 && e.gain[0] >= 0, e.id);
    assert.equal(e.w.length, 3, e.id);
    if (e.tier === 'close') assert.equal(e.w[0], 0, e.id);
    if (e.scene === 'office') assert.ok(Array.isArray(e.pos) && e.pos.length > 0, e.id);
  }
});

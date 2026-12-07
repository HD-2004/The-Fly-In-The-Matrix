// Helper dùng chung cho unit test và property test của Game_Logic.
import fc from 'fast-check';
import { Game } from '../src/game.js';

// Game với ghostRng cố định (design 21.2, 21.8): Ghost_Warning không tiêu thụ giá trị của chuỗi `seq()` cố định.
export const newGame = (rng, opts = {}) => new Game(rng, { ghostRng: () => 0.5, ...opts });

// PRNG có seed, trả về số trong [0, 1).
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// RNG lặp lại dãy giá trị cố định.
export const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };

// Chạy `g.update(step)` cho đủ `secs` giây.
export const run = (g, secs, step = 0.1) => { for (let t = 0; t < secs; t += step) g.update(step); };

// Gắn vào `g.emit`, ghi lại mọi sự kiện {type, data} và vẫn gọi emit cũ.
export function collectEvents(g) {
  const events = [];
  const prev = g.emit;
  g.emit = (type, data) => {
    events.push({ type, data });
    if (typeof prev === 'function') prev(type, data);
  };
  return events;
}

const camArb = fc.integer({ min: 1, max: 5 });

// Một thao tác trên Game.
export const opArb = fc.oneof(
  fc.record({ op: fc.constant('tick'), dt: fc.double({ min: 0, max: 0.1, minExcluded: true, noNaN: true }) }),
  fc.record({ op: fc.constant('report'), cam: camArb }),
  fc.record({ op: fc.constant('brain'), cam: camArb }),
  fc.record({ op: fc.constant('view'), cam: camArb }),
  fc.record({ op: fc.constant('watch'), cam: fc.option(camArb, { nil: null }) }),
  fc.record({ op: fc.constant('rear'), v: fc.boolean() }),
);

// Chuỗi thao tác.
export const opsArb = (opts = { minLength: 1, maxLength: 300 }) => fc.array(opArb, opts);

// Áp một thao tác lên Game. Bỏ qua thao tác nếu Game chưa có phương thức tương ứng.
export function applyOp(g, op) {
  const call = (name, ...args) => (typeof g[name] === 'function' ? g[name](...args) : undefined);
  switch (op.op) {
    case 'tick': return call('update', op.dt);
    case 'report': return call('report', op.cam);
    case 'brain': return call('toggleBrain', op.cam);
    case 'view': return call('viewCam', op.cam);
    case 'watch': return call('setWatching', op.cam);
    case 'rear': return call('setFacingRear', op.v);
    default: throw new Error(`unknown op: ${op.op}`);
  }
}

// Logic thời gian thuần của logo OVERTIME (design mục 20.1, 20.8).
// Không DOM, WebAudio, Three.js, Math.random: kiểm bằng node:test và fast-check.

export const LOGO_W = 1344, LOGO_H = 756;

// Ước lượng của design trên ảnh 1024×576, nhân 1344/1024 = 1,3125.
// Hiệu chỉnh lại bằng tools/tmp_logo_calib.mjs (design 20.7) rồi đặt calibrated: true.
const S = LOGO_W / 1024;
const sc = (v) => v * S;
const box = (b) => b.map(sc);

export const LOGO_GEOM = {
  calibrated: false,
  // range ≈ 0,35·iris: vị trí mắt chỉ là ước lượng (chưa đo được trên ảnh sepia), biên độ nhỏ
  // để miếng tròng không kéo lệch kim đồng hồ quanh mắt thấy rõ.
  eye: { cx: sc(183), cy: sc(268), iris: sc(22), face: sc(92), range: sc(22 * 0.35) },
  led: { cx: sc(900), cy: sc(233), r: sc(4) },
  hands: [                                   // box x0,y0,x1,y1; clipY = mép trên chữ
    { box: box([372, 140, 472, 232]), clipY: sc(198), phase: 0.00 },   // trên "V"
    { box: box([562, 132, 662, 218]), clipY: sc(196), phase: 0.37 },   // trên "R/T"
    { box: box([752, 160, 872, 236]), clipY: sc(205), phase: 0.71 },   // trên "M"
  ],
  fingerFrac: 0.45,                          // phần trên 45% hộp là dải ngón tay
};

export const LOGO_T = {
  fadeEnd: 0.6,
  eyeStart: 0.6, eyeEnd: 1.8,
  ledOn: 1.9,
  riseStart: 2.0, riseEnd: 2.8,
  idle: 3.0,
  introFadeOut: 4.5,
};
export const LOGO_INTRO_DURATION = 5.0;
export const FINGER_AMP = 5 * S;             // 5 px trên ảnh 1024 ≈ 6,56 px trên ảnh 1344
export const FINGER_PERIOD = 1.2;            // s
export const LOGO_TICK_INTERVAL = 0.7;       // s, 7 tiếng trong [0; 4,5)

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (a, b, x) => { const u = clamp01((x - a) / (b - a)); return u * u * (3 - 2 * u); };
const easeOutCubic = (u) => 1 - (1 - u) ** 3;

// Con mắt liếc trái → dừng → liếc phải → dừng → về giữa. Mỗi đoạn [u0, u1, v0, v1];
// mỗi lần di chuyển dùng easeInOutSine nên vận tốc = 0 ở đầu và cuối đoạn (dừng mượt khi đổi chiều).
const easeInOutSine = (u) => 0.5 - 0.5 * Math.cos(Math.PI * u);
const EYE_SEGS = [
  [0.00, 0.22, 0, -1],
  [0.22, 0.36, -1, -1],                      // giữ bên trái
  [0.36, 0.66, -1, 1],
  [0.66, 0.80, 1, 1],                        // giữ bên phải
  [0.80, 1.00, 1, 0],
];
function eyeAt(t) {
  if (!(t > LOGO_T.eyeStart && t < LOGO_T.eyeEnd)) return 0;
  const u = (t - LOGO_T.eyeStart) / (LOGO_T.eyeEnd - LOGO_T.eyeStart);
  for (const [u0, u1, v0, v1] of EYE_SEGS) {
    if (u <= u1) return v0 === v1 ? v0 : v0 + (v1 - v0) * easeInOutSine(clamp01((u - u0) / (u1 - u0)));
  }
  return 0;
}

// s = giây kể từ lúc LED bật lần đầu (≥ 0); lim = giới hạn Reduced_Flash_Mode.
export function ledLevel(s, lim) {
  if (!(s >= 0)) return 0;
  if (!lim) {                                // chu kỳ 1,0 s, ramp 0,04 s, mức 0 ↔ 1
    const p = s % 1.0;
    if (p < 0.04) return p / 0.04;
    if (p < 0.5) return 1;
    if (p < 0.54) return 1 - (p - 0.5) / 0.04;
    return 0;
  }
  const p = s % 2.4;                         // ramp 0,3 – giữ 0,9 – ramp 0,3 – giữ 0,9; 0,25 ↔ 0,75
  if (p < 0.3) return 0.25 + 0.5 * (p / 0.3);
  if (p < 1.2) return 0.75;
  if (p < 1.5) return 0.75 - 0.5 * ((p - 1.2) / 0.3);
  return 0.25;
}

export function logoState(t, { reduced = false, intro = false } = {}) {
  t = t > 0 ? t : 0;
  let phase;
  if (intro && t >= LOGO_INTRO_DURATION) phase = 'done';
  else if (intro && t >= LOGO_T.introFadeOut) phase = 'out';
  else if (t < LOGO_T.fadeEnd) phase = 'fade';
  else if (t < LOGO_T.eyeEnd) phase = 'eye';
  else if (t < LOGO_T.riseStart) phase = 'led';
  else if (t < LOGO_T.riseEnd) phase = 'rise';
  else if (t < LOGO_T.idle) phase = 'settle';
  else phase = 'idle';

  let alpha = smoothstep(0, LOGO_T.fadeEnd, t);
  if (intro) alpha *= 1 - smoothstep(LOGO_T.introFadeOut, LOGO_INTRO_DURATION, t);

  const lim = intro || reduced;
  const led = t < LOGO_T.ledOn ? 0 : ledLevel(t - LOGO_T.ledOn, lim);

  const rise = easeOutCubic(clamp01((t - LOGO_T.riseStart) / (LOGO_T.riseEnd - LOGO_T.riseStart)));
  const w = smoothstep(LOGO_T.riseEnd, LOGO_T.idle, t);
  const hands = LOGO_GEOM.hands.map((h) => ({
    rise,
    finger: t <= LOGO_T.riseEnd ? 0
      : w * (0.5 - 0.5 * Math.cos(2 * Math.PI * ((t - LOGO_T.riseEnd) / FINGER_PERIOD + h.phase))),
  }));

  return { alpha, eyeX: eyeAt(t), led, hands, phase };
}

// Lịch âm Logo_Intro (giây kể từ lúc mount); bỏ mọi mục có t ≥ skipAt.
export function logoSoundSchedule(skipAt = Infinity) {
  const out = [];
  const tickEnd = Math.min(skipAt, LOGO_T.introFadeOut);
  for (let k = 0; k * LOGO_TICK_INTERVAL < tickEnd; k++) out.push({ id: 'logoTick', t: k * LOGO_TICK_INTERVAL });
  if (LOGO_T.fadeEnd < skipAt) out.push({ id: 'logoImpact', t: LOGO_T.fadeEnd });
  if (LOGO_T.ledOn < skipAt) out.push({ id: 'logoBuzz', t: LOGO_T.ledOn });
  return out.sort((a, b) => a.t - b.t);
}

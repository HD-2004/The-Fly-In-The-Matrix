// Bảng đo hiệu năng cho dev: bật bằng ?perf=1. Tắt hẳn (không tốn gì) khi không có tham số.
// - FPS, trung bình trượt, thời gian khung (P50/P95/P99), thời gian CPU theo từng đoạn của khung.
// - renderer.info: draw call, tam giác, geometry, texture, shader program. info.autoReset = false vì mỗi khung có
//   nhiều lần renderer.render (ô camera nhỏ, Main_Feed, hậu kỳ), nên reset ở đầu khung.
// - Thời gian GPU chỉ có khi trình duyệt hỗ trợ EXT_disjoint_timer_query_webgl2; đọc bất đồng bộ, bỏ kết quả disjoint.
// - Tham số cô lập chẩn đoán: ?iso=nothumbs,nomain,nopost (chỉ để tìm nút cổ chai, không phải bản sửa).
const params = new URLSearchParams(location.search);
export const PERF_ON = params.has('perf');
export const ISO = new Set((params.get('iso') || '').split(',').filter(Boolean));

const N = 600; // số khung giữ lại để tính percentile
export function createPerf(renderer) {
  if (!PERF_ON) return { on: false, frameStart() {}, mark() {}, frameEnd() {}, gpuBegin() {}, gpuEnd() {}, stats: null };
  const times = new Float32Array(N); let n = 0, head = 0;
  const sect = {}; let curMark = 0, curName = 'start';
  const sectAvg = {};
  let last = performance.now(), lastShow = 0;
  renderer.info.autoReset = false;
  const el = document.createElement('pre');
  el.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:99999;margin:0;padding:6px 8px;background:rgba(0,0,0,.72);color:#9f9;font:11px/1.35 monospace;pointer-events:none;white-space:pre';
  document.body.appendChild(el);

  // GPU timer
  const gl = renderer.getContext();
  const ext = gl.getExtension && gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const pending = []; let gpuMs = null, activeQ = null;
  function gpuBegin() {
    if (!ext || activeQ) return;
    activeQ = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, activeQ);
  }
  function gpuEnd() {
    if (!ext || !activeQ) return;
    gl.endQuery(ext.TIME_ELAPSED_EXT); pending.push(activeQ); activeQ = null;
  }
  function pollGpu() {
    if (!ext) return;
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);
    while (pending.length) {
      const q = pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      if (!disjoint) gpuMs = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      gl.deleteQuery(q); pending.shift();
    }
    if (disjoint) { for (const q of pending) gl.deleteQuery(q); pending.length = 0; }
  }

  const pct = (arr, p) => arr[Math.min(arr.length - 1, Math.floor(arr.length * p))];
  const stats = { fps: 0, avgFps: 0, p50: 0, p95: 0, p99: 0, calls: 0, tris: 0, geoms: 0, tex: 0, progs: 0, gpuMs: null, sect: sectAvg };

  function frameStart(now) {
    const dt = now - last; last = now;
    if (dt > 0 && dt < 1000) { times[head] = dt; head = (head + 1) % N; n = Math.min(N, n + 1); }
    renderer.info.reset(); curMark = performance.now(); curName = 'start';
    pollGpu();
  }
  function mark(name) { // kết thúc đoạn đang chạy, bắt đầu đoạn `name`
    const t = performance.now();
    sect[curName] = (sect[curName] || 0) + (t - curMark);
    curMark = t; curName = name;
  }
  function frameEnd() {
    mark('end');
    for (const k in sect) { sectAvg[k] = sectAvg[k] === undefined ? sect[k] : sectAvg[k] * 0.9 + sect[k] * 0.1; sect[k] = 0; }
    const i = renderer.info;
    stats.calls = i.render.calls; stats.tris = i.render.triangles; stats.geoms = i.memory.geometries; stats.tex = i.memory.textures;
    stats.progs = i.programs ? i.programs.length : 0;
    const now = performance.now();
    if (now - lastShow < 300) return;
    lastShow = now;
    const a = Array.from(times.subarray(0, n)).sort((x, y) => x - y);
    if (!a.length) return;
    const mean = a.reduce((s, v) => s + v, 0) / a.length;
    stats.avgFps = 1000 / mean; stats.fps = 1000 / (times[(head - 1 + N) % N] || mean);
    stats.p50 = pct(a, 0.5); stats.p95 = pct(a, 0.95); stats.p99 = pct(a, 0.99); stats.gpuMs = gpuMs;
    el.textContent =
      `FPS ${stats.fps.toFixed(0)} (tb ${stats.avgFps.toFixed(1)})  frame ms p50 ${stats.p50.toFixed(1)} p95 ${stats.p95.toFixed(1)} p99 ${stats.p99.toFixed(1)}\n` +
      `CPU ms: ${Object.entries(sectAvg).filter(([k]) => k !== 'end').map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  ')}\n` +
      `GPU ms: ${gpuMs == null ? 'n/a' : gpuMs.toFixed(2)}   draw ${stats.calls}  tris ${stats.tris}  geom ${stats.geoms}  tex ${stats.tex}  prog ${stats.progs}\n` +
      `quality ${window.__quality || '-'}  dpr ${renderer.getPixelRatio()}  iso ${[...ISO].join(',') || '-'}`;
    window.__perf = { ...stats, sect: { ...sectAvg } };
  }
  return { on: true, frameStart, mark, frameEnd, gpuBegin, gpuEnd, stats };
}

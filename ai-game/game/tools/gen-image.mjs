// Gen hoặc sửa ảnh bằng API ảnh của OpenAI, lưu vào public/assets/<tên>.png
// Dùng:  node tools/gen-image.mjs <tên> [low|medium|high]
// Mục trong prompts.json có "from" thì SỬA ảnh gốc (đường dẫn tương đối với public/assets, hoặc tên ảnh khác trong assets).
// Khóa lấy từ biến môi trường OPENAI_API_KEY (không bao giờ in ra màn hình).
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '..', 'public', 'assets');
const prompts = JSON.parse(await readFile(path.join(here, 'prompts.json'), 'utf8'));

const name = process.argv[2];
const quality = process.argv[3] || 'medium';
if (!name || !prompts[name]) {
  console.error(`Dùng: node tools/gen-image.mjs <tên> [low|medium|high]\nTên có sẵn: ${Object.keys(prompts).join(', ')}`);
  process.exit(1);
}

function getKey() {
  if (process.env.OPENAI_API_KEY) return process.env.OPENAI_API_KEY;
  if (process.platform === 'win32') { // biến vừa đặt bằng setx, tiến trình này chưa thấy
    try {
      return execFileSync('powershell', ['-NoProfile', '-Command', '[Environment]::GetEnvironmentVariable("OPENAI_API_KEY","User")'], { encoding: 'utf8' }).trim();
    } catch { /* bỏ qua */ }
  }
  return '';
}
const key = getKey();
if (!key) { console.error('Chưa có OPENAI_API_KEY.'); process.exit(1); }

const { prompt, size, from } = prompts[name];
const model = process.env.OPENAI_IMAGE_MODEL || 'gpt-image-2';
const headers = { Authorization: `Bearer ${key}` };
let res;

if (from) {
  let src = path.resolve(outDir, from);
  try { await access(src); } catch { src = path.join(outDir, `${from}.png`); }
  console.log(`Sửa "${name}" từ ${path.basename(src)} (chất lượng ${quality}, cỡ ${size}) ...`);
  const form = new FormData();
  form.append('model', model);
  form.append('prompt', prompt);
  form.append('size', size);
  form.append('quality', quality);
  form.append('image', new Blob([await readFile(src)], { type: 'image/png' }), path.basename(src));
  res = await fetch('https://api.openai.com/v1/images/edits', { method: 'POST', headers, body: form });
} else {
  console.log(`Gen "${name}" (chất lượng ${quality}, cỡ ${size}) ...`);
  res = await fetch('https://api.openai.com/v1/images/generations', {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, prompt, size, quality, n: 1 }),
  });
}

const body = await res.json().catch(() => ({}));
if (!res.ok) {
  console.error(`Lỗi ${res.status}: ${body?.error?.message ?? 'không rõ'}`);
  process.exit(2);
}
const b64 = body.data?.[0]?.b64_json;
if (!b64) { console.error('API không trả ảnh.'); process.exit(3); }
await mkdir(outDir, { recursive: true });
const file = path.join(outDir, `${name}.png`);
await writeFile(file, Buffer.from(b64, 'base64'));
console.log(`Đã lưu ${file}`);
process.exit(0);

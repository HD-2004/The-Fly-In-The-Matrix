// Xoay và zoom camera ở Monitor_View (Req 4.11–4.14). Hàm thuần: không import DOM hay Three.js để test trong Node.

export const PAN_STEP = 5; // độ mỗi lần nhấn A/D hoặc mũi tên
export const PAN_MAX = 25; // Pan_Angle tối đa mỗi phía, độ

const DEG = Math.PI / 180;

// fov dọc (độ) cho mức zoom: zoom 2 → vùng nhìn rộng đúng một nửa (tan(fov/2) giảm một nửa); mức khác → fov0.
export function zoomFov(fov0, zoom) {
  if (zoom !== 2) return fov0;
  return (2 * Math.atan(Math.tan((fov0 * DEG) / 2) / 2)) / DEG;
}

// Cộng `delta` vào góc đích rồi kẹp trong [-PAN_MAX, PAN_MAX].
export function clampPan(target, delta) {
  return Math.max(-PAN_MAX, Math.min(PAN_MAX, target + delta));
}

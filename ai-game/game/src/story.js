// Tình tiết E (Req 25): Staff_Photo theo đêm và Night_Reveal.
// Module thuần: không dùng DOM hay Three.js, test được trong Node.

export const STAFF_PHOTOS = {
  4: 'assets/textures/guards_photo_v2.jpg', // Staff_Photo_4
  5: 'assets/textures/guards_photo_v3.jpg', // Staff_Photo_5
  legacy: 'assets/textures/guards_photo.jpg', // ảnh cũ: bước dự phòng trước chân dung vẽ bằng code
};

// Req 25.1, 25.14: chỉ phụ thuộc số thứ tự Night.
export function staffPhotoVersion(night) {
  return night === 1 ? 4 : 5;
}

// Req 25.4, 25.5: loaded = { 4: bool, 5: bool, legacy: bool } (ảnh đã tải xong, không lỗi; key thiếu = false).
// Trả 5, 4, 'legacy' hoặc null (null = chân dung vẽ bằng code). Đêm 1 không bao giờ trả 5.
export function resolveStaffPhoto(night, loaded) {
  const v = staffPhotoVersion(night);
  if (v === 5 && loaded && loaded[5]) return 5;
  if (loaded && loaded[4]) return 4;
  if (loaded && loaded.legacy) return 'legacy';
  return null;
}

// Req 25.7, 25.8: nguyên văn. Đêm 3 không có mục (Req 25.12).
export const NIGHT_REVEALS = {
  1: [
    'In the desk drawer, a half-burnt scrap from an earlier guard:',
    '"...three nights... don\'t press the red button unless... they learn from you... count the guards in the pho..."',
  ],
  2: [
    'Clipped to the shift roster, a pay slip:',
    'SUBJECT \u2013 MINH \u2013 NIGHT 2/3 \u2013 PAYMENT PENDING',
  ],
};

// Req 25.11, 25.13, 25.14: chỉ phụ thuộc night và won; thua trả null.
export function nightReveal(night, won) {
  if (!won) return null;
  return NIGHT_REVEALS[night] ?? null;
}

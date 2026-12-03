// Tình tiết E (Req 25): Staff_Photo theo đêm và Night_Reveal.
// Module thuần: không dùng DOM hay Three.js, test được trong Node.

export const STAFF_PHOTOS = {
  4: 'assets/textures/guards_photo.jpg',      // Staff_Photo_4: đêm 1–2 (ảnh nhóm bảo vệ gốc)
  legacy: 'assets/textures/guards_photo.jpg', // dự phòng
  wax: 'assets/textures/guards_photo_wax.jpg', // đêm 3: nhân viên hóa tượng sáp kinh dị
};

// Req 25.1, 25.14: đêm 1–2 → ảnh gốc (key 4); đêm 3 → ảnh tượng sáp kinh dị.
export function staffPhotoVersion(night) {
  return night === 3 ? 'wax' : 4;
}

// Req 25.4, 25.5: loaded = { 4: bool, wax: bool, legacy: bool }.
// Đêm 1–2: v=4 (guards_photo_v2); đêm 3: v='wax' (guards_photo_wax).
export function resolveStaffPhoto(night, loaded) {
  const v = staffPhotoVersion(night);
  if (v === 'wax') { if (loaded && loaded.wax) return 'wax'; }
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

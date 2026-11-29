// Hồ sơ chất lượng + điều chỉnh thích ứng. Chỉ đổi độ phân giải/MSAA của Main_Feed và nhịp vẽ ô nhỏ.
// Không đổi luật chơi, tốc độ quái, độ khó hay hiệu ứng kinh dị (không có lợi thế khi hạ chất lượng).
// ?q=low|med|high ép cố định (tắt thích ứng). Mặc định: bắt đầu 'high', tự hạ khi lag, tự nâng khi thật mượt.
export const TIERS = {
  low:  { name: 'low',  feedScale: 0.5,  feedMsaa: 0, thumbEveryN: 2 },
  med:  { name: 'med',  feedScale: 0.75, feedMsaa: 2, thumbEveryN: 1 },
  high: { name: 'high', feedScale: 1.0,  feedMsaa: 2, thumbEveryN: 1 },
};
const ORDER = ['low', 'med', 'high'];
export function createQuality(apply) {
  const forced = new URLSearchParams(location.search).get('q');
  let idx = ORDER.indexOf(forced && TIERS[forced] ? forced : 'high');
  const adaptive = !(forced && TIERS[forced]);
  let lastChange = 0, slowSince = 0, fastSince = 0;
  const cur = () => TIERS[ORDER[idx]];
  apply(cur()); window.__quality = cur().name + (adaptive ? ' (auto)' : ' (forced)');
  // fps: trung bình trượt ~1 giây; now: ms. Có độ trễ (hysteresis): hạ sau 3 s chậm, nâng sau 20 s mượt, cách nhau >= 6 s.
  function update(fps, now, active) {
    if (!adaptive || !active) { slowSince = fastSince = 0; return cur(); }
    if (fps < 28) { slowSince ||= now; fastSince = 0; } else if (fps > 56) { fastSince ||= now; slowSince = 0; } else { slowSince = fastSince = 0; }
    if (now - lastChange > 6000) {
      if (slowSince && now - slowSince > 3000 && idx > 0) { idx--; lastChange = now; slowSince = 0; apply(cur()); }
      else if (fastSince && now - fastSince > 20000 && idx < ORDER.length - 1) { idx++; lastChange = now; fastSince = 0; apply(cur()); }
      window.__quality = cur().name + ' (auto)';
    }
    return cur();
  }
  return { update, get tier() { return cur(); } };
}
# Bug Log — Night Shift Horror

File này ghi lại các lỗi phát hiện trong quá trình phát triển (test thất bại, lỗi build, lỗi runtime trong debug mode). Đây là Bug_Log duy nhất của dự án; không tạo Bug_Log ở đường dẫn khác.

## Quy tắc ghi

- **Chỉ thêm vào cuối file.** Mỗi lỗi mới là một mục mới đặt sau mục cuối cùng.
- **Không sửa hay xóa mục đã có**, trừ các trường cập nhật trạng thái được phép:
  - `Trạng thái`, `Ngày sửa`, `Cách sửa` (khi lỗi được sửa và test/build liên quan chạy thành công).
  - `Tái xuất hiện` (thêm ngày khi lỗi mới trùng loại, thành phần và thông điệp với một mục đang Open, thay vì tạo mục mới).
- **Mã lỗi** có dạng `BUG-NNN` (3 chữ số, ví dụ `BUG-001`), tăng dần và **không bao giờ tái sử dụng**, kể cả khi mục cũ là Fixed hoặc Won't Fix.
- Ngày luôn theo định dạng `YYYY-MM-DD`.

## Định dạng mục lỗi

| Trường | Bắt buộc | Mô tả |
|---|---|---|
| Mã lỗi | Có | `BUG-NNN`, tăng dần, không tái sử dụng |
| Ngày phát hiện | Có | `YYYY-MM-DD` |
| Thành phần | Có | Thành phần hoặc giai đoạn liên quan (ví dụ: Game_Logic, Audio_System, build, test) |
| Mô tả | Có | 1–500 ký tự |
| Bước tái hiện | Có | Danh sách đánh số |
| Mức độ | Có | `Critical` \| `High` \| `Medium` \| `Low` |
| Trạng thái | Có | `Open` \| `Fixed` \| `Won't Fix` (mặc định `Open`) |
| Ngày sửa | Khi Fixed | `YYYY-MM-DD` |
| Cách sửa | Khi Fixed | Mô tả ngắn cách sửa |
| Tái xuất hiện | Không | Danh sách ngày `YYYY-MM-DD` lỗi xuất hiện lại khi đang Open |

### Mẫu

```markdown
### BUG-NNN: <tiêu đề ngắn>

- **Ngày phát hiện:** YYYY-MM-DD
- **Thành phần:** <thành phần/giai đoạn>
- **Mô tả:** <1–500 ký tự>
- **Bước tái hiện:**
  1. <bước 1>
  2. <bước 2>
- **Mức độ:** Critical | High | Medium | Low
- **Trạng thái:** Open
- **Ngày sửa:** —
- **Cách sửa:** —
- **Tái xuất hiện:** —
```

---

## Danh sách lỗi

<!-- Thêm mục lỗi mới vào cuối file, ngay dưới dòng này hoặc sau mục cuối cùng. -->

### BUG-001: CAM 4 outage bị trừ dt ngay trong khung bị phá

- **Ngày phát hiện:** 2026-11-26
- **Thành phần:** Game_Logic
- **Mô tả:** Trong `Game.update(dt)` (src/game.js), `destroyCam4()` đặt `cam4.outage = 60` ở khối Wax_Figure quay đầu, rồi khối `if (this.cam4.destroyed)` phía sau trong cùng khung lại trừ `dt` và chạy `tickRoam`. Kết quả outage sau khung phá là 60 − dt, CAM 4 mất ít hơn 60 giây chơi (vi phạm Req 15.3, 15.5, 15.6).
- **Bước tái hiện:**
  1. `startNight(3)`, đặt Anomaly CAM 4 tuổi 15 giây.
  2. Gọi `update(0.1)` cho tới khi `cam4.destroyed === true`.
  3. Đọc `cam4.outage`: được 59,9 thay vì 60.
- **Mức độ:** Medium
- **Trạng thái:** Fixed
- **Ngày sửa:** 2026-11-26
- **Cách sửa:** Lưu `cam4WasDestroyed = this.cam4.destroyed` ở đầu `update(dt)`; chỉ đếm ngược outage và chạy `tickRoam` khi CAM 4 đã bị phá từ trước khung hiện tại. Cập nhật tests/prop-11-cam4-outage.test.mjs: outage === 60 ngay sau khi phá, thời gian đếm bắt đầu từ 0, lần phá lại cũng mong outage 60.
- **Tái xuất hiện:** —

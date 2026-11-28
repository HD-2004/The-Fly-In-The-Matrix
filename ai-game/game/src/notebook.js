// Dữ liệu thuần: 8 trang sổ trực của Tuấn. Không có trạng thái (Req 3.8).
// n: số trang 1..8, s: cssText (nét chữ nghiêng và giãn dần, Req 3.2), t: nội dung có \n.
// Dòng đầu mỗi trang là tiêu đề "Đêm N – HH:MM" (Req 3.20–3.23).
export const NOTEBOOK_PAGES = [
  {
    n: 1,
    s: 'font-size:1em',
    t: 'Đêm 1 – 00:40\nLương ca đêm gấp ba lần ca ngày. Bảo tàng vắng tanh, tôi thích thế.\nTrong ngăn kéo bàn có mấy mẩu giấy cháy dở, nhật ký của những người bảo vệ trước tôi. Đọc được vài dòng: tòa nhà này trước kia là Viện Nghiên cứu Thần kinh.\nSao lại đốt? Có lẽ ai đi được thì đốt sổ trước khi đi.\nSếp dặn: thấy gì lạ thì báo cáo ngay qua hệ thống.',
  },
  {
    n: 2,
    s: 'font-size:1em;transform:rotate(-0.6deg)',
    t: 'Đêm 1 – 02:15\nCó một cánh tay trắng thò ra từ bụi cây ngoài cổng. Đèn ở cổng cứ nhấp nháy.\nTôi báo cáo. Họ bảo tôi hoa mắt.',
  },
  {
    n: 3,
    s: 'font-size:1.05em;transform:rotate(1.2deg);letter-spacing:1px',
    t: 'Đêm 1 – 04:30\nAnh kỹ thuật viên nói não ruồi trong hệ thống là não ruồi thật.\nNgười ta chép lại từng nơ-ron, khoảng 140.000 cái, rồi cho máy tính chạy.\nAnh ấy cười. Tôi thì không.',
  },
  {
    n: 4,
    s: 'font-size:1.08em;transform:rotate(-1.5deg);letter-spacing:1.5px',
    t: 'Đêm 2 – 01:10\nDưới tầng hầm có tủ hồ sơ khóa hỏng. Bìa ghi: DỰ ÁN MẮT KÉP.\nHọ cấy bản sao não ruồi vào người để làm "người gác cổng": không ngủ, không sợ, không bỏ sót một chuyển động nào.\nHọ muốn tạo ra cái gì? Một giống người mới? Hay robot bằng thịt?',
  },
  {
    n: 5,
    s: 'font-size:1.15em;transform:rotate(-2deg);letter-spacing:2px',
    t: 'Đêm 2 – 03:50\nHồ sơ đối tượng số 9. Da cứng lại, bóng như sáp.\nẢnh kẹp kèm là pho tượng cầm rìu ở phòng tượng sáp. Là người đó. Vẫn là người đó.\nHãy quan sát thật kỹ. CHÚNG ĐANG THEO DÕI BẠN.',
  },
  {
    n: 6,
    s: 'font-size:1.2em;transform:rotate(2.3deg);letter-spacing:2.3px',
    t: 'Đêm 3 – 01:30\nNgười trong tranh ở phòng tranh đang cố nói. Môi họ mấp máy, không ra tiếng.\nTôi nghĩ tôi hiểu rồi. Họ là oan hồn, chết trong uất ức, nghẹn ngào, nên cứ muốn nói mà không nói được.\nCác cụ bảo người chết oan phải tìm người thế chân thì mới được đầu thai.\nNhưng họ là oán linh, không bao giờ rời được bảo tàng này. Ai bị kéo vào cũng chỉ thành thêm một bức tranh.',
  },
  {
    n: 7,
    s: 'font-size:1.25em;transform:rotate(-2.6deg);letter-spacing:2.6px',
    t: 'Đêm 3 – 03:20\n5 lượt não ruồi là 5 bản não ruồi cuối cùng của dự án.\nMỗi lần bấm nút đỏ, một bản thức dậy và học cách tôi nhìn.\nBật lên rồi thì không tắt được nữa. Dự án chưa xong.\nViện không thuê bảo vệ. Viện tuyển đối tượng. Ai trực đủ 3 đêm thì được trả tiền rồi đi.\nĐi đâu?',
  },
  {
    n: 8,
    s: 'font-size:1.3em;transform:rotate(3deg);letter-spacing:3px;font-weight:bold',
    t: 'Đêm 3 – 05:10\nđừng báo cáo bậy. hệ thống sẽ tê liệt.\nvà chúng biết lúc mày không nhìn được.\nđêm thứ ba, còn có camera thứ năm.\nphía sau mày',
  },
];

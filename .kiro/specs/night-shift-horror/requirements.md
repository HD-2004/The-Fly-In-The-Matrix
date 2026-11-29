# Requirements Document

Ca Trực Đêm Kinh Hoàng (night-shift-horror)

## Introduction

"Ca Trực Đêm Kinh Hoàng" (Night Shift of Horror) là game kinh dị góc nhìn thứ nhất kiểu FNaF kết hợp phát hiện bất thường (anomaly detection), chạy trên trình duyệt web desktop (HTML5 + Three.js/WebGL). Người chơi vào vai Minh (24 tuổi, nợ nần), nhận ca trực đêm tại một bảo tàng vừa có người bảo vệ tiền nhiệm mất tích. Minh ngồi trong phòng bảo vệ, theo dõi 5 camera an ninh, báo cáo các hiện tượng bất thường và dùng có giới hạn hệ thống "não ruồi" giám sát tự động. (mới) Bảo tàng là Viện Nghiên cứu Thần kinh cũ được cải tạo, nơi từng chạy Compound_Eye_Project ("Dự án MẮT KÉP"); Player dần biết sự thật qua 8 trang Notebook đọc được ngay từ Đêm 1.

Game gồm 3 đêm. Mỗi đêm có thời lượng và chỉ tiêu báo cáo riêng (Đêm 1: 5 phút, 2 bất thường; Đêm 2: 3 phút, 4 bất thường; Đêm 3: 2 phút 30 giây, 6 bất thường). Game có 4 kết thúc. Hết giờ mà chưa đủ chỉ tiêu ở Đêm 1 hoặc Đêm 2 dẫn đến Bad Ending 1 ("I caught you"); thất bại ở Đêm 3 dẫn đến Bad Ending 2 (Minh hóa thành người sáp); (mới) ở Đêm 3, nếu khoản trừ 15 giây do người phụ nữ trong tranh ở CAM 3 làm đồng hồ về 0 thì dẫn đến Bad Ending 3 ("Bức chân dung mới", Minh bị kéo vào khung tranh); hoàn thành cả 3 đêm dẫn đến Good Ending (Minh lên taxi với túi tiền rời bảo tàng). Đêm 3 có thêm các luật đặc biệt ở CAM 3, CAM 4 và CAM 5.

Nguồn sự thật: `ai-game/narrative/story.md` cùng code đã triển khai (`game.js`, `main.js`, `endings.js`, `world3d.js`). Tài liệu này thay thế hoàn toàn bản yêu cầu cũ theo cốt truyện tuyến tính (Story_Stage, Logbook mực UV, Serum_Vial, Code_Fragment, Keypad, Dodge_Window, Escape, kết thúc ẩn, Creature kiểu Frankenstein); các yêu cầu đó không còn hiệu lực.

Các yêu cầu mô tả cả hành vi đã có trong code và các thay đổi gameplay người dùng đã xác nhận. Những mục đánh dấu "(mới)" là hành vi chưa có trong code hiện tại.

Phạm vi: quy mô game jam, 3 đêm, 4 kết thúc, không lưu tiến trình giữa các phiên chơi. Phòng bảo vệ giữ nguyên tạo hình. (mới) Ở CAM 4, Axe_Figure giữ vị trí, cây rìu và hành vi Anomaly (với các ngoại lệ nhỏ ở Requirement 12 tiêu chí 6) nhưng (mới) được dựng lại bằng sáp với tạo hình theo Rough_Carved_Style, đứng trên Tree_Stump_Base bằng sáp, là ngoại lệ duy nhất không theo Realistic_Human_Form; 5 trong 7 tượng còn lại được thay bằng 5 CAM4_Statue_Type dựng 3D bằng code theo Realistic_Human_Form, 2 tượng còn lại là Victorian_Wax_Figure; phòng CAM 4 được nâng trần và lùi tường cuối để chứa trọn Equestrian_Statue (Requirement 12).

## Glossary

- **Game**: Toàn bộ ứng dụng "Ca Trực Đêm Kinh Hoàng".
- **Player**: Người chơi thật, điều khiển nhân vật Minh.
- **Minh**: Nhân vật chính, góc nhìn thứ nhất của Player.
- **Game_Logic**: Thành phần luật chơi thuần (không phụ thuộc DOM/WebGL) quản lý Night, Night_Timer, Anomaly, báo cáo, Paralysis và Fly_Brain (hiện là `game.js`).
- **Room**: Phòng bảo vệ dựng 3D, nơi Player ở trong suốt mỗi Night.
- **Room_View**: Chế độ nhìn hướng về phía bàn làm việc trong Room.
- **Rear_View**: Chế độ nhìn sau khi Minh quay đầu 180 độ ra phía sau lưng ghế.
- **Monitor_View**: Chế độ ngồi vào Console, hiển thị một màn hình lớn và 5 màn hình nhỏ của 5 camera.
- **Interactable**: Vật thể trong Room có thể tương tác: Console, Notebook, Staff_Photo, News_Board.
- **Console**: Bàn điều khiển có các màn hình CRT; tương tác với Console mở Monitor_View.
- **Notebook**: Cuốn sổ trực của Tuấn, (mới) gồm 8 Notebook_Page; Player đọc được cả 8 trang ngay từ Đêm 1 và ở mọi Night.
- **Tuấn**: (mới) Người bảo vệ tiền nhiệm đã mất tích, người viết Notebook.
- **Burnt_Notes**: (mới) Các mẩu nhật ký cháy dở của những người bảo vệ trước Tuấn, Tuấn tìm thấy trong ngăn kéo bàn phòng bảo vệ.
- **Notebook_Page**: (mới) Một trang chữ viết tay của Notebook, đánh số từ 1 đến 8.
- **Compound_Eye_Project**: (mới) "Dự án MẮT KÉP" của Viện Nghiên cứu Thần kinh cũ: cấy bản sao não ruồi giấm (dựng từ bản đồ FlyWire khoảng 140.000 nơ-ron, chạy được trên máy tính) vào người làm "người gác cổng", để tạo ra người không ngủ, không sợ và không bỏ sót chuyển động.
- **Staff_Photo**: Bức ảnh trên tường hiển thị 6 người mặc đồng phục bảo vệ đứng trước bảo tàng, không thấy mặt.
- **News_Board**: Bảng tin trên tường chứa hướng dẫn dùng Fly_Brain và cảnh báo giới hạn năng lượng.
- **Zoom_Modal**: Cửa sổ phóng to nội dung của Notebook, Staff_Photo hoặc News_Board.
- **Camera_System**: Thành phần quản lý 5 camera: CAM 1 (Cổng vào), CAM 2 (Hành lang), CAM 3 (Phòng tranh), CAM 4 (Phòng tượng sáp), CAM 5 (Phòng bảo vệ).
- **Active_Camera**: Camera đang hiển thị trên màn hình lớn của Monitor_View.
- **Camera_Feed**: Hình ảnh render 3D của một camera sau CCTV_Filter, kèm lớp chữ tên camera, Game_Clock và chấm REC.
- **Camera_Zoom**: (mới) Mức zoom của Active_Camera trên màn hình lớn, nhận một trong hai giá trị 1 lần hoặc 2 lần; zoom 2 lần thực hiện bằng cách thu hẹp góc nhìn (FOV) của camera 3D sao cho chiều rộng vùng cảnh nhìn thấy bằng một nửa so với zoom 1 lần, không phóng to ảnh đã render.
- **Pan_Angle**: (mới) Góc xoay ngang của camera 3D CAM 3 so với hướng mặc định, trong khoảng −25 đến +25 độ.
- **Default_View**: (mới) Trạng thái nhìn mặc định của một camera: Camera_Zoom 1 lần và Pan_Angle 0 độ.
- **Main_Feed**: (mới) Camera_Feed của Active_Camera hiển thị trên màn hình lớn của Monitor_View.
- **Figure_Painting**: (mới) Bức tranh ở CAM 3 có vẽ người (tranh thời trang kiểu fashion plate hoặc chân dung ảnh cũ thời Victoria).
- **Scene_Painting**: (mới) Bức tranh ở CAM 3 không vẽ người (tranh nội thất hoặc phong cảnh thời Victoria).
- **Painting_Image**: (mới) File ảnh PNG của một bức tranh CAM 3 trong `public/assets`, do nhóm phát triển tự tạo bằng `tools/gen-image.mjs`.
- **Pose_Image**: (mới) Painting_Image bản "đổi tư thế" của một Figure_Painting: cùng nhân vật, cùng bố cục và nền, khác tư thế (ví dụ tay giơ lên, quay đầu).
- **No_Signal_Feed**: Hình nhiễu "không có tín hiệu" thay cho Camera_Feed của camera không hoạt động.
- **Night**: Một đêm trực, đánh số 1, 2, 3.
- **Night_Timer**: Đồng hồ đếm ngược thời gian còn lại của Night hiện tại, hiển thị ở góc trên bên trái màn hình.
- **Night_Duration**: Thời lượng thực của một Night: Đêm 1 = 300 giây, Đêm 2 = 180 giây, Đêm 3 = 150 giây.
- **Game_Clock**: Giờ trong game hiển thị trên Camera_Feed, chạy từ 00:00:00 đến 06:00:00 trong mỗi Night.
- **Quota**: Số Anomaly cần báo cáo để hoàn thành Night: Đêm 1 = 2, Đêm 2 = 4, Đêm 3 = 6.
- **Reported_Count**: Số Anomaly đã được báo cáo thành công trong Night hiện tại (gồm báo cáo của Player và của Fly_Brain).
- **Anomaly**: Một hiện tượng bất thường thật đang tồn tại trên một camera. Mỗi camera có tối đa 1 Anomaly tại một thời điểm. Fake_Anomaly không phải là Anomaly.
- **Fake_Anomaly**: (mới) Bất thường giả: hình ảnh xuất hiện trên camera trông giống bất thường nhưng không báo cáo được. Khác với Anomaly, Fake_Anomaly hù dọa Player khi xuất hiện trên Active_Camera. Trong phạm vi hiện tại, Fake_Anomaly duy nhất là Roaming_Scare.
- **Anomaly_Age**: Số giây kể từ khi Anomaly xuất hiện.
- **Visibility**: Mức độ nhìn thấy của Anomaly từ 0 đến 1, tính từ Anomaly_Age theo chu kỳ 6 giây.
- **Visible_Threshold**: Ngưỡng Visibility tối thiểu để một báo cáo được tính là đúng, bằng 0,5.
- **Anomaly_Lifetime**: Thời gian tồn tại tối đa của một Anomaly chưa được báo cáo, bằng 30 giây.
- **Max_Concurrent**: Số Anomaly tối đa tồn tại cùng lúc, bằng 2.
- **Report_Button**: Nút "Báo cáo" trong Monitor_View (phím tắt Space hoặc Enter).
- **False_Report**: Lần bấm Report_Button khi Active_Camera đang hoạt động nhưng không có Anomaly hợp lệ để báo cáo, kể cả khi trên Active_Camera đang có Fake_Anomaly.
- **Paralysis**: Trạng thái Report_Button bị vô hiệu trong một khoảng thời gian.
- **Fly_Brain**: Hệ thống "não ruồi" giám sát tự động, gắn lên một camera bằng Brain_Button.
- **Brain_Button**: Nút đỏ phía trên mỗi màn hình nhỏ trong Monitor_View, dùng để gắn Fly_Brain. (mới) Player không gỡ được Fly_Brain đã gắn (Requirement 8 tiêu chí 3).
- **Brain_Charges**: Số lượt dùng Fly_Brain còn lại cho toàn bộ trò chơi, tối đa 5.
- **Lost_Brain**: (mới) Lượt Fly_Brain đã tiêu hao mà không bắt được Anomaly và không được hoàn lại, gồm hai trường hợp: Fly_Brain bị mất do CAM4_Destroyed (Requirement 8 tiêu chí 12) và Fly_Brain bị mất khi Night kết thúc (Requirement 8 tiêu chí 13).
- **Brain_Alert**: Đèn báo nhấp nháy trên màn hình nhỏ của camera mà Fly_Brain vừa bắt được Anomaly.
- **Wax_Figure**: Tượng sáp hình người trong bảo tàng. (mới) Mọi tượng ở CAM 4 đều là Wax_Figure bằng sáp, gồm Axe_Figure, 5 CAM4_Statue_Type (với Equestrian_Statue, người cưỡi ngựa cũng được tính là một Wax_Figure) và 2 Victorian_Wax_Figure.
- **Axe_Figure**: (mới) Tượng sáp cầm rìu ở góc tối CAM 4 (chỉ số 0), chính là đối tượng số 9 da hóa sáp trong Notebook (Notebook_Page số 5); giữ vị trí chỉ số 0, cây rìu và hành vi Anomaly loại (a) hiện có, với các ngoại lệ ở Requirement 12 tiêu chí 6; (mới) được dựng lại bằng sáp với tạo hình theo Rough_Carved_Style, đứng trên Tree_Stump_Base, thay cho ma-nơ-canh khối hiện có. Axe_Figure là ngoại lệ của Realistic_Human_Form.
- **Rough_Carved_Style**: (mới) Tạo hình "tạc thô kiểu tượng nhà mồ" (chỉ mô tả hình dáng, không mang nội dung văn hóa hay tín ngưỡng), theo mẫu ông già râu dài chống gậy: mặt dài, mũi to, gờ lông mày nặng, râu dài tạc khối tới ngực, tay đặt lên một vật dài dựng trước thân, đứng thẳng với hai chân hơi khuỵu ở đầu gối, khố tạc liền khối với thân, đầu to khoảng 1/5 chiều cao toàn thân, thân thô khối với các mặt phẳng vết đẽo lộ rõ. Ở Axe_Figure, vật dài dựng trước thân là cây rìu.
- **Tree_Stump_Base**: (mới) Bệ của Axe_Figure: khối sáp tạc hình một khúc thân cây cắt ngang, mặt trên phẳng; thay cho bệ hiện có của Axe_Figure.
- **Victorian_Wax_Figure**: (mới) Wax_Figure ở CAM 4 dùng mô hình hiện có: `victorian_model.glb` khi tải được, nếu không thì ma-nơ-canh dựng bằng code mặc đồ thời Victoria.
- **CAM4_Statue_Type**: (mới) Một trong 5 loại tượng mới ở CAM 4, dựng 3D bằng code (không dùng ảnh hay API tạo ảnh), chất liệu sáp giả đá cẩm thạch xám trắng, tạo hình theo Realistic_Human_Form: Hermes_Statue, Flower_Maiden_Statue, Equestrian_Statue, David_Statue, Pickaxe_Labourer_Statue.
- **Realistic_Human_Form**: (mới) Tạo hình cơ thể giống người thật nhất có thể trong giới hạn 3D dựng bằng code: chiều cao đầu khoảng 1/7,5 chiều cao toàn thân, vai rộng hơn hông ở tượng nam, tay chân thon dần với khối cơ bo tròn, bàn tay có ngón hoặc dạng găng liền ngón, tóc hoặc mũ được tạc khối, nếp gấp trên quần áo hoặc vải; không lộ khớp nối dạng hộp hay trụ kiểu ma-nơ-canh. Kỹ thuật dựng cụ thể do design quyết định. (mới) Axe_Figure không áp dụng Realistic_Human_Form; Axe_Figure theo Rough_Carved_Style.
- **Classical_Statue**: (mới) Tượng nam cổ điển kiểu Hy Lạp – La Mã ở CAM 4, gồm Hermes_Statue và David_Statue.
- **Hermes_Statue**: (mới) Classical_Statue nam kiểu tượng Hermes: một cánh tay cụt giơ lên, một tấm vải vắt qua cánh tay còn lại hoặc qua cột đỡ, quấn khố hoặc vải quanh hông.
- **Flower_Maiden_Statue**: (mới) Tượng "thiếu nữ cầm hoa": người phụ nữ mặc váy mỏng rủ, một tay giơ lên giữ vòng hoa trên đầu, một giỏ hoa dưới chân, đứng trên bệ tròn.
- **Equestrian_Statue**: (mới) Tượng kỵ binh cưỡi ngựa: người đội mũ ba góc (tricorn), mặc áo khoác, cầm kiếm lưỡi cong (sabre), ngồi trên con ngựa chồm hai chân trước, đặt trên một bệ lớn ở cuối phòng CAM 4. (mới) Con ngựa quay ngang so với camera 3D CAM 4: thân ngựa nằm ngang trong khung hình, camera thấy trọn một bên thân ngựa từ đầu tới đuôi; bệ lớn xoay theo, cạnh dài nằm dọc trục x. Equestrian_Statue là tượng cố định ở vị trí ban đầu chỉ số 2 [0.1, -3.3]; design chốt độ lệch của bệ so với vị trí đó trong group.
- **Glowing_Eyes**: (mới) Hai đốm sáng trắng chói ở vị trí hai mắt của một Wax_Figure (hoặc của con ngựa thuộc Equestrian_Statue), chỉ xuất hiện trong cảnh quay đầu ở Requirement 15 tiêu chí 1 và 2; hiển thị ở thang xám sau CCTV_Filter, không cần màu đỏ.
- **David_Statue**: (mới) Classical_Statue nam kiểu tượng David: đứng dồn trọng lượng lên một chân (contrapposto), một tay đặt ở vai, quấn vải quanh hông, đứng trên bệ vuông cao.
- **Pickaxe_Labourer_Statue**: (mới) Tượng người lao động cầm cuốc: dáng người thật theo Realistic_Human_Form, mặc áo vải thô, cầm một cây cuốc gồm cán và lưỡi cuốc.
- **Wax_Face_Style**: Tạo hình khuôn mặt Wax_Figure: da trắng bệch nứt nẻ khô và bẩn ố, mắt trắng dã với hốc mắt thâm sâu, miệng há rộng lộ răng, tóc đen dài; biến thể mặt ma trắng bệch có quầng mắt thâm, nhìn chằm chằm, lộn ngược; toàn bộ hiển thị ở thang xám.
- **Knight_Statue**: (mới) Tượng sáp hiệp sĩ mặc giáp đứng trên bệ, là đồ trang trí cố định chỉ có ở CAM 2 (không phải Wax_Figure của Anomaly); có 2 Knight_Statue: một cầm thương (giáo dài), một cầm rìu. Tượng sáp ở CAM 4 không phải Knight_Statue.
- **CCTV_Filter**: Bộ lọc chuyển Camera_Feed sang thang xám (có ánh xanh nhẹ) giống camera an ninh.
- **CRT_Effect**: Hậu kỳ toàn màn hình mô phỏng CRT: độ cong, scanline, lệch màu, nhiễu hạt, vignette.
- **Static_Effect**: Nhiễu sóng hình và tiếng khi chuyển camera hoặc khi có sự kiện.
- **Lightning_Effect**: Chớp sáng toàn màn hình kèm tiếng sấm của cơn giông bên ngoài.
- **Jumpscare**: Hình ảnh hù dọa toàn màn hình kèm âm thanh lớn đột ngột.
- **Painting_Woman**: Người phụ nữ thời Victoria trong bức chân dung ở CAM 3, tông xám giống hình camera.
- **CAM4_Destroyed**: Trạng thái trong Đêm 3 khi Wax_Figure đã phá hủy CAM 4; (mới) kéo dài CAM4_Outage_Duration rồi CAM 4 tự khôi phục.
- **CAM4_Outage_Duration**: (mới) Thời lượng của một lần CAM4_Destroyed, bằng 60 giây thời gian chơi (không tính thời gian tạm dừng).
- **Roaming_Scare**: Fake_Anomaly trong đó một Wax_Figure xuất hiện nhìn chằm chằm vào camera trên CAM 1, 2, 3 hoặc 5 trong lúc CAM4_Destroyed. (mới) Mỗi Roaming_Scare theo lịch gồm một lần xuất hiện chính và tối đa một Roaming_Scare_Extra.
- **Roaming_Scare_Duration**: (mới) Thời gian hiển thị tối đa của mỗi lần xuất hiện Roaming_Scare (lần chính hoặc Roaming_Scare_Extra), bằng 5 giây, khi Approach_Phase và Lunge không chạy. Nếu Approach_Phase hoặc Lunge đang chạy lúc hết 5 giây, lần xuất hiện đó kéo dài đến khi Approach_Phase bị hủy hoặc Lunge kết thúc (Requirement 15 tiêu chí 25).
- **Roaming_Scare_Extra**: (mới) Lần xuất hiện thêm duy nhất của một Roaming_Scare theo lịch, được tạo khi Player báo cáo lần xuất hiện chính, xuất hiện trên một Free_Camera khác camera vừa bị báo cáo (chọn ngẫu nhiên đều trong CAM 1, CAM 2, CAM 3, CAM 5 trừ camera vừa bị báo cáo). Mỗi Roaming_Scare theo lịch vì vậy xuất hiện 1 hoặc 2 lần.
- **Extra_Excluded_Camera**: (mới) Camera có lần xuất hiện chính vừa bị Player báo cáo; camera này không được chọn cho Roaming_Scare_Extra của cùng Roaming_Scare theo lịch.
- **Pending_Extra**: (mới) Trạng thái Roaming_Scare_Extra đã được tạo nhưng chưa xuất hiện vì chưa có Free_Camera hợp lệ.
- **Approach_Phase**: (mới) Pha tiến lại dài 2 giây (hằng số ROAM_APPROACH = 2) của một lần xuất hiện Roaming_Scare, chạy khi camera có Roaming_Scare là Active_Camera trong Monitor_View liên tục. Trong Approach_Phase, đèn trong cảnh chớp tắt và sau mỗi lần sáng lại, Wax_Figure đứng gần ống kính hơn qua 3 đến 4 bước nhảy vị trí. Approach_Phase thay cho khoảng chờ Lunge_Delay 1 giây trước đây.
- **Approach_Step**: (mới) Một bước nhảy vị trí trong Approach_Phase: đèn tắt, Wax_Figure dịch tới vị trí gần ống kính hơn, rồi đèn sáng lại.
- **Lunge**: (mới) Cú hù của Roaming_Scare sau khi Approach_Phase đủ 2 giây, gồm Lunge_Hit rồi Lunge_Hold, tổng cộng 1,0 giây.
- **Lunge_Hit**: (mới) Phần đầu của Lunge: Wax_Figure lao vào ống kính trong 0,2 giây (hằng số LUNGE_HIT = 0,2).
- **Lunge_Hold**: (mới) Phần sau của Lunge: khuôn mặt Wax_Figure theo Wax_Face_Style phủ toàn khung hình và được giữ 0,8 giây (hằng số LUNGE_HOLD = 0,8) trước khi biến mất.
- **Free_Camera**: (mới) Camera đang hoạt động không có Anomaly (kể cả Anomaly đã bị Fly_Brain bắt nhưng chưa bị xóa) và không có Roaming_Scare.
- **Night_Intro_Screen**: Màn hình trước mỗi Night, hiển thị số đêm, Quota, Night_Duration, trạng thái CAM 5 và Brain_Charges.
- **Night_Result_Screen**: Màn hình sau khi hoàn thành Đêm 1 hoặc Đêm 2.
- **Bad_Ending_1**: Kết thúc khi hết giờ ở Đêm 1 hoặc Đêm 2, hiển thị "I caught you".
- **Bad_Ending_2**: Kết thúc khi thất bại ở Đêm 3 (trừ trường hợp Bad_Ending_3): Minh bị tượng sáp trong phòng bảo vệ hù dọa rồi mở mắt ra đã thành người sáp.
- **Bad_Ending_3**: (mới) Kết thúc "Bức chân dung mới" ở Đêm 3, chỉ xảy ra khi khoản trừ 15 giây của sự kiện Painting_Woman trực tiếp đưa Night_Timer về 0: Painting_Woman kéo Minh vào khung tranh và Minh trở thành một bức chân dung mới ở CAM 3.
- **Good_Ending**: Kết thúc khi hoàn thành Đêm 3: Minh lên taxi với túi tiền rời bảo tàng.
- **Ending_Screen**: Màn hình hiển thị sau hoạt cảnh kết thúc, có các nút chơi lại.
- **Content_Warning_Screen**: Màn hình cảnh báo nội dung hiển thị trước Start_Screen.
- **Start_Screen**: Màn hình tiêu đề của Game.
- **Settings_Menu**: Menu cài đặt âm lượng và Reduced_Flash_Mode.
- **Pause_Menu**: Menu tạm dừng.
- **Reduced_Flash_Mode**: Tùy chọn giảm tần suất và độ sáng của hiệu ứng nhấp nháy.
- **Audio_System**: Thành phần âm thanh tổng hợp bằng WebAudio.
- **Toast**: Thông báo chữ ngắn hiển thị tạm thời trên màn hình.
- **Bug_Log**: File `.kiro/bugfix-spec/bugfix.md` ghi lại lỗi phát hiện trong quá trình phát triển.
- **Dev_Workflow**: Quy trình phát triển tự động (hook của Kiro hoặc script) phát hiện lỗi và ghi vào Bug_Log.

## Requirements

### Requirement 1: Cảnh báo nội dung và màn hình bắt đầu

**User Story:** Là Player, tôi muốn được cảnh báo về nội dung trước khi chơi, để tự quyết định có chơi hay không và chọn chế độ phù hợp.

#### Acceptance Criteria

1. (mới) WHEN trang Game tải xong, THE Game SHALL hiển thị Content_Warning_Screen trước Start_Screen và trước mọi cảnh 3D.
2. (mới) THE Content_Warning_Screen SHALL liệt kê bằng tiếng Việt các nội dung: jumpscare, ánh sáng nhấp nháy, tia chớp, âm thanh lớn đột ngột, và hình ảnh bộ phận cơ thể rời rạc của tượng sáp.
3. (mới) THE Content_Warning_Screen SHALL có một công tắc Reduced_Flash_Mode mặc định tắt và một nút xác nhận.
4. (mới) WHILE Content_Warning_Screen đang hiển thị, THE Game SHALL không phát âm thanh và không hiển thị hiệu ứng nhấp nháy.
5. (mới) WHEN Player nhấn nút xác nhận trên Content_Warning_Screen, THE Game SHALL áp dụng trạng thái Reduced_Flash_Mode đã chọn cho cả phiên chơi và hiển thị Start_Screen trong vòng 1 giây.
6. THE Start_Screen SHALL hiển thị tiêu đề "CA TRỰC ĐÊM KINH HOÀNG", đoạn giới thiệu ngắn về Minh và nhiệm vụ, nút "BẮT ĐẦU" và (mới) nút "Cài đặt".
7. WHEN Player nhấn "BẮT ĐẦU", THE Game SHALL khởi tạo Audio_System bằng chính thao tác nhấn đó, đặt Brain_Charges về 5 và hiển thị Night_Intro_Screen của Đêm 1.
8. IF trình duyệt không cho khởi tạo audio context, THEN THE Game SHALL tiếp tục cho Player chơi không có âm thanh.

### Requirement 2: Phòng bảo vệ và điều khiển góc nhìn

**User Story:** Là Player, tôi muốn nhìn quanh phòng bảo vệ từ góc nhìn của Minh, để cảm nhận không khí và tìm thông tin.

#### Acceptance Criteria

1. THE Game SHALL giữ nguyên tạo hình hiện có của Room, gồm Console, Notebook, Staff_Photo, News_Board và màn hình thứ 6 chỉ có nhiễu.
2. WHILE Game ở Room_View hoặc Rear_View và không có Zoom_Modal mở, THE Game SHALL xoay góc nhìn ngang theo vị trí ngang của chuột trong phạm vi tối đa 70 độ mỗi bên và nghiêng dọc theo vị trí dọc của chuột.
3. WHEN Player nhấn phím A hoặc mũi tên trái (D hoặc mũi tên phải) ở Room_View hoặc Rear_View, THE Game SHALL dịch góc nhìn ngang sang trái (phải) một bước, giới hạn trong phạm vi 70 độ mỗi bên. (mới) Ở Monitor_View, các phím A, D, W, S và mũi tên trái, phải được xử lý theo Requirement 4 tiêu chí 11 đến 14 thay cho tiêu chí này và tiêu chí 4, 5.
4. WHEN Player bấm nút "Quay đầu" hoặc nhấn phím S ở Room_View, THE Game SHALL xoay góc nhìn 180 độ sang Rear_View, phát tiếng cọt kẹt và đổi nhãn nút thành "Quay lại bàn".
5. WHEN Player bấm "Quay lại bàn" hoặc nhấn phím S ở Rear_View, THE Game SHALL xoay góc nhìn về Room_View.
6. WHEN con trỏ chuột di vào một Interactable ở Room_View, THE Game SHALL làm nổi bật Interactable đó và hiển thị tên của Interactable cạnh con trỏ; tối đa một Interactable được làm nổi bật tại một thời điểm.
7. WHEN Player click vào Interactable đang được làm nổi bật ở Room_View, THE Game SHALL kích hoạt Interactable đó theo Requirement 3.
8. WHILE Zoom_Modal đang mở, THE Game SHALL bỏ qua thao tác chọn và kích hoạt các Interactable khác.

### Requirement 3: Các vật thể tương tác trong phòng

**User Story:** Là Player, tôi muốn đọc sổ trực, xem bức ảnh và bảng tin, để hiểu chuyện đã xảy ra và cách dùng hệ thống.

#### Acceptance Criteria

1. WHEN Player kích hoạt Console, THE Game SHALL chuyển sang Monitor_View với Active_Camera là camera được xem gần nhất trong Night hiện tại (CAM 1 khi Night bắt đầu).
2. (mới) WHEN Player kích hoạt Notebook, THE Game SHALL mở Zoom_Modal "CUỐN SỔ TRỰC" hiển thị Notebook_Page số 1 dưới dạng chữ viết tay, có nút trang trước và trang sau. Độ nghiêng và độ lệch dòng của nét chữ SHALL không giảm khi số thứ tự trang tăng từ trang 1 đến trang 8, và khi đặt trang 8 cạnh trang 1, nét chữ trang 8 SHALL nghiêng và lệch nhiều hơn trang 1 thấy được bằng mắt.
3. (mới) THE Notebook_Page số 5 SHALL chứa cảnh báo "CHÚNG ĐANG THEO DÕI BẠN".
4. WHEN Player kích hoạt Staff_Photo, THE Game SHALL mở Zoom_Modal "BỨC ẢNH: NHỮNG NGƯỜI BẢO VỆ" hiển thị 6 người mặc đồng phục bảo vệ đứng trước bảo tàng mà không thấy mặt.
5. WHEN Player kích hoạt News_Board, THE Game SHALL mở Zoom_Modal "BẢNG TIN" chứa hướng dẫn dùng Fly_Brain (bấm nút đỏ, tự báo cáo với độ chính xác 100%, chuyển sang camera có đèn nhấp để xem, (mới) không thể tắt sau khi bật), cảnh báo chỉ có 5 lượt cho toàn bộ chuỗi ca trực không sạc lại được, và cảnh báo báo cáo sai gây tê liệt 5 giây.
6. WHEN Player bấm nút đóng hoặc nhấn phím Esc khi Zoom_Modal đang mở, THE Game SHALL đóng Zoom_Modal và trả Player về góc nhìn trước đó.
7. WHILE Zoom_Modal đang mở, THE Game_Logic SHALL tiếp tục chạy Night_Timer và các Anomaly.
8. (mới) THE Notebook SHALL cho phép Player đọc cả 8 Notebook_Page ngay từ Đêm 1 và ở mọi Night. Tập 8 trang đọc được SHALL giống nhau bất kể Night hiện tại, kết quả các Night trước, việc thử lại Night hay việc bắt đầu game mới. (Thay cho cơ chế mở thêm trang sau mỗi đêm thắng và Toast "Sổ trực có trang mới" trước đây.)
9. (mới) WHILE Zoom_Modal "CUỐN SỔ TRỰC" đang mở, THE Game SHALL hiển thị đúng một trong 8 Notebook_Page tại mỗi thời điểm. Nút trang sau SHALL chuyển sang trang có số thứ tự lớn hơn 1 đơn vị, và nút trang trước SHALL chuyển sang trang có số thứ tự nhỏ hơn 1 đơn vị. Ở trang 8, nút trang sau SHALL chuyển về trang 1. Ở trang 1, nút trang trước SHALL chuyển đến trang 8.
10. (mới) THE Notebook_Page số 1 SHALL kể rằng lương ca đêm gấp ba lần ca ngày, và rằng Tuấn tìm thấy Burnt_Notes trong ngăn kéo bàn và qua Burnt_Notes biết tòa nhà bảo tàng trước đây là Viện Nghiên cứu Thần kinh.
11. (mới) THE Notebook_Page số 2 SHALL kể Tuấn thấy một cánh tay thò ra từ bụi cây ngoài cổng, đã báo cáo và bị bảo là hoa mắt.
12. (mới) THE Notebook_Page số 3 SHALL kể một kỹ thuật viên nói với Tuấn rằng não ruồi của hệ thống là não ruồi thật được chép lại từng nơ-ron.
13. (mới) THE Notebook_Page số 4 SHALL kể Tuấn tìm thấy hồ sơ Compound_Eye_Project và tự hỏi viện muốn tạo ra thứ gì.
14. (mới) THE Notebook_Page số 5 SHALL kể về hồ sơ đối tượng số 9 có da hóa sáp, và (mới) cho biết tượng sáp cầm rìu (Axe_Figure) ở phòng tượng sáp (CAM 4) chính là đối tượng số 9; (mới) THE Notebook SHALL không nhắc tới nguồn gốc tạo hình Rough_Carved_Style của Axe_Figure.
15. (mới) THE Notebook_Page số 6 SHALL kể Tuấn thấy những người trong tranh ở phòng tranh (CAM 3) đang cố nói điều gì đó, và (mới) ghi lại điều Tuấn tin là mình đã nhận ra: những người trong tranh là oan hồn, oán linh chết trong uất ức, nghẹn ngào; theo tín ngưỡng dân gian Việt Nam, oan hồn cần một người thế chân để được đầu thai, nhưng vì là oán linh nên họ không bao giờ rời được bảo tàng, nên mỗi người bị kéo vào chỉ trở thành thêm một bức tranh.
16. (mới) THE Notebook_Page số 7 SHALL tiết lộ rằng 5 lượt Fly_Brain là 5 bản não ruồi cuối cùng của Compound_Eye_Project, người trực đủ 3 đêm thì được đi, và (mới) Fly_Brain một khi đã bật thì không tắt được vì Compound_Eye_Project chưa hoàn thiện 100%.
17. (mới) THE Notebook_Page số 8 SHALL giữ nội dung trang cuối hiện tại: cảnh báo đừng báo cáo bậy vì hệ thống sẽ tê liệt, "chúng" biết lúc Minh không nhìn được, đêm thứ ba còn có camera thứ năm, và dòng "phía sau mày".
18. (mới) THE Notebook_Page số 1, 2, 3 và (mới) 6 SHALL không chứa thông tin về 5 bản não ruồi cuối cùng hay điều kiện trực đủ 3 đêm thì được đi của Notebook_Page số 7.
19. (mới) WHERE Notebook nhắc đến bản chất của các đối tượng trong Compound_Eye_Project, THE Notebook SHALL chỉ đặt câu hỏi đối tượng là chủng người mới hay robot bằng thịt và SHALL không đưa ra câu trả lời.
20. (mới) THE Notebook SHALL ghi các Notebook_Page theo dòng thời gian 3 đêm trực của Tuấn: trang 1–3 viết trong Đêm 1 của Tuấn, trang 4–5 viết trong Đêm 2 của Tuấn, trang 6–8 viết trong Đêm 3 của Tuấn (thay cho cách ghi "Ngày 1" đến "Ngày 8").
21. (mới) THE Notebook_Page SHALL bắt đầu bằng dòng tiêu đề dạng "Đêm N – HH:MM" (ví dụ "Đêm 1 – 01:20"), trong đó N là đêm của Tuấn mà trang đó được viết theo tiêu chí 20 và HH:MM nằm trong khoảng 00:00 đến 06:00.
22. (mới) FOR ALL cặp Notebook_Page có cùng N trong tiêu chí 21, THE Notebook SHALL ghi HH:MM của trang có số thứ tự lớn hơn muộn hơn HH:MM của trang có số thứ tự nhỏ hơn.
23. (mới) THE Notebook_Page số 8 SHALL là trang cuối Tuấn viết trong Đêm 3 của Tuấn, trước khi Tuấn mất tích vì thất bại ở đêm cuối; THE Notebook SHALL không có trang nào được ghi sau trang 8.
24. (mới) THE Notebook_Page số 1 SHALL ghi phỏng đoán của Tuấn rằng những người rời đi được đã đốt sổ trực trước khi đi, chỉ dưới dạng phỏng đoán; THE Notebook SHALL không xác nhận phỏng đoán này.

### Requirement 4: Hệ thống camera, chuyển kênh, xoay và zoom

**User Story:** Là Player, tôi muốn chuyển giữa 5 camera trên bàn điều khiển, (mới) zoom và xoay camera phòng tranh để xem rõ hơn, để theo dõi bảo tàng và phát hiện bất thường.

#### Acceptance Criteria

1. THE Monitor_View SHALL hiển thị Camera_Feed của Active_Camera trên màn hình lớn và 5 màn hình nhỏ cho CAM 1 đến CAM 5 theo thứ tự từ trái sang phải.
2. WHEN Player nhấn phím 1 đến 5 hoặc click vào màn hình nhỏ của một camera khác Active_Camera trong Monitor_View, THE Camera_System SHALL đặt camera đó làm Active_Camera, phát Static_Effect trên khung hình và phát âm thanh chuyển kênh.
3. IF Player chọn camera đang là Active_Camera trong Monitor_View, THEN THE Camera_System SHALL giữ nguyên Active_Camera và không phát Static_Effect.
4. WHEN Player bấm nút "Quay lại" hoặc nhấn phím Esc ở Monitor_View, THE Game SHALL trở về Room_View.
5. THE Camera_System SHALL áp dụng CCTV_Filter lên mọi Camera_Feed.
6. THE Camera_System SHALL vẽ trên mỗi Camera_Feed đang hoạt động tên camera, Game_Clock định dạng HH:MM:SS và chấm REC chỉ trên Active_Camera.
7. WHILE một camera không hoạt động trong Night hiện tại, THE Camera_System SHALL hiển thị No_Signal_Feed cho camera đó.
8. THE Camera_System SHALL kích hoạt CAM 1, CAM 2, CAM 3, CAM 4 ở cả 3 Night và chỉ kích hoạt CAM 5 ở Đêm 3; (mới) riêng CAM 4 không hoạt động trong lúc CAM4_Destroyed theo Requirement 15.
9. WHILE Game ở Room_View hoặc Rear_View, THE Game SHALL tiếp tục cập nhật hình camera trên các màn hình CRT của Console trong Room.
10. WHILE Game ở Monitor_View, THE Camera_System SHALL cập nhật Camera_Feed của Active_Camera ít nhất 30 lần mỗi giây và các màn hình nhỏ khác ít nhất 10 lần mỗi giây.
11. (mới) WHEN Player nhấn phím A hoặc mũi tên trái (D hoặc mũi tên phải) ở Monitor_View trong lúc Active_Camera là CAM 3 đang hoạt động, THE Camera_System SHALL giảm (tăng) Pan_Angle của CAM 3 một bước, giới hạn trong khoảng −25 đến +25 độ; kích thước bước do design quyết định.
12. (mới) WHILE Game ở Monitor_View và Active_Camera khác CAM 3, THE Camera_System SHALL giữ Pan_Angle của Active_Camera bằng 0 độ khi Player nhấn phím A, D, mũi tên trái hoặc mũi tên phải.
13. (mới) WHEN Player nhấn phím W ở Monitor_View trong lúc Active_Camera đang hoạt động, THE Camera_System SHALL đặt Camera_Zoom của Active_Camera bằng 2 lần.
14. (mới) WHEN Player nhấn phím S ở Monitor_View, THE Camera_System SHALL đặt Camera_Zoom của Active_Camera bằng 1 lần.
15. (mới) WHEN Active_Camera thay đổi, Game rời Monitor_View hoặc một Night bắt đầu, THE Camera_System SHALL đưa mọi camera về Default_View.
16. (mới) THE Camera_System SHALL áp dụng Camera_Zoom và Pan_Angle chỉ cho Main_Feed; THE Camera_System SHALL render 5 màn hình nhỏ của Monitor_View và các màn hình CRT của Console trong Room ở Default_View.
17. (mới) THE Game_Logic SHALL tính kết quả báo cáo, Visibility, Approach_Phase và Lunge theo việc camera có là Active_Camera trong Monitor_View hay không, độc lập với Camera_Zoom và Pan_Angle; mọi điều kiện "nằm trong khung hình" hoặc "nhìn thấy được trong khung hình" của Requirement 9 đến 15 SHALL được đánh giá ở Default_View.
18. (mới) WHILE Lunge_Hold đang chạy trên Active_Camera, THE Camera_System SHALL hiển thị khuôn mặt Wax_Face_Style phủ 100% khung hình Main_Feed ở cả Camera_Zoom 1 lần và 2 lần và ở mọi Pan_Angle, với độ nét theo Requirement 21 tiêu chí 7.
19. (mới) THE Camera_System SHALL render Main_Feed ở độ phân giải khoảng 1280×720 (giá trị chính xác do design quyết định, tối thiểu 960×540) và 5 màn hình nhỏ ở độ phân giải thấp hơn Main_Feed, sao cho tiêu chí 10 và Requirement 21 tiêu chí 1 vẫn đạt.

### Requirement 5: Cấu trúc đêm, thời lượng và đồng hồ

**User Story:** Là Player, tôi muốn mỗi đêm có thời gian và chỉ tiêu rõ ràng, khó dần qua từng đêm, để cảm thấy áp lực tăng lên.

#### Acceptance Criteria

1. THE Game_Logic SHALL dùng cấu hình Night: Đêm 1 có Night_Duration 300 giây và Quota 2; (mới) Đêm 2 có Night_Duration 180 giây và Quota 4; (mới) Đêm 3 có Night_Duration 150 giây và Quota 6.
2. WHEN Player bấm "VÀO CA TRỰC" trên Night_Intro_Screen, THE Game_Logic SHALL đặt Night_Timer bằng Night_Duration của Night đó, đặt Reported_Count về 0, xóa mọi Anomaly, Fly_Brain đang gắn, Brain_Alert và Paralysis, rồi THE Game SHALL hiển thị Room_View với Active_Camera là CAM 1.
3. THE Night_Intro_Screen SHALL hiển thị số đêm, Quota, (mới) Night_Duration của đúng Night đó dưới dạng phút và giây, trạng thái CAM 5 (chưa hoạt động ở Đêm 1, 2; đã hoạt động ở Đêm 3) và Brain_Charges còn lại trên 5.
4. WHILE Night đang diễn ra và Game không tạm dừng, THE Game_Logic SHALL giảm Night_Timer theo thời gian thực.
5. THE Game SHALL hiển thị Night_Timer ở góc trên bên trái màn hình theo định dạng MM:SS, cùng số đêm, Reported_Count trên Quota và Brain_Charges dạng chấm đầy/rỗng.
6. WHILE Night_Timer còn dưới 30 giây, THE Game SHALL hiển thị Night_Timer ở kiểu cảnh báo.
7. (mới) THE Game_Clock SHALL bằng (Night_Duration − Night_Timer) × (21600 / Night_Duration) giây kể từ 00:00:00, để mỗi Night chạy từ 00:00:00 đến 06:00:00 bất kể Night_Duration.
8. WHEN Reported_Count đạt Quota trước khi Night_Timer về 0, THE Game_Logic SHALL kết thúc Night với kết quả thắng.
9. WHEN Night_Timer về 0 trong lúc Reported_Count nhỏ hơn Quota, THE Game_Logic SHALL đặt Night_Timer bằng 0 và kết thúc Night với kết quả thua.
10. WHEN Đêm 1 hoặc Đêm 2 kết thúc với kết quả thắng, THE Game SHALL hiển thị Night_Result_Screen trong vòng 1 giây, gồm thông báo Minh sống sót, Brain_Charges còn lại và nút sang Night kế tiếp.
11. WHILE Night không ở trạng thái đang chơi, THE Game_Logic SHALL bỏ qua báo cáo, thao tác Brain_Button và cập nhật Anomaly.

### Requirement 6: Sinh và vòng đời bất thường

**User Story:** Là Player, tôi muốn bất thường xuất hiện ngẫu nhiên và chập chờn, để phải quan sát kỹ thay vì đoán.

#### Acceptance Criteria

1. WHEN Night bắt đầu, THE Game_Logic SHALL sinh Anomaly đầu tiên sau 6 giây.
2. WHEN đến lượt sinh Anomaly và số Anomaly hiện có nhỏ hơn Max_Concurrent, THE Game_Logic SHALL chọn ngẫu nhiên đều một Free_Camera (mới: loại trừ camera đang có Roaming_Scare) để sinh Anomaly mới với Anomaly_Age bằng 0, rồi đặt lượt sinh kế tiếp sau một khoảng ngẫu nhiên từ 0,8 đến 1,2 lần khoảng sinh của Night (Đêm 1: 30 giây, Đêm 2: 22 giây, Đêm 3: 17 giây).
3. IF đến lượt sinh Anomaly mà số Anomaly hiện có bằng Max_Concurrent, THEN THE Game_Logic SHALL hoãn lượt sinh thêm 3 giây.
4. THE Game_Logic SHALL giữ số Anomaly tồn tại cùng lúc không vượt quá Max_Concurrent và mỗi camera có tối đa 1 Anomaly.
5. THE Game_Logic SHALL tính Visibility theo c = Anomaly_Age mod 6: c từ 0 đến dưới 1 cho Visibility = c; c từ 1 đến dưới 4,5 cho Visibility = 1; c từ 4,5 đến dưới 5,5 cho Visibility = 5,5 − c; c từ 5,5 đến dưới 6 cho Visibility = 0.
6. THE Camera_System SHALL hiển thị mức hiện rõ của Anomaly trên Camera_Feed theo đúng Visibility do Game_Logic tính.
7. IF một Anomaly chưa được báo cáo có Anomaly_Age vượt quá Anomaly_Lifetime, THEN THE Game_Logic SHALL xóa Anomaly đó mà không tăng Reported_Count, trừ khi một luật Đêm 3 ở Requirement 13, 14 hoặc 15 đã xử lý Anomaly đó trước.
8. (mới) THE Game_Logic SHALL quản lý Fake_Anomaly tách biệt với Anomaly: Fake_Anomaly không được tính vào Max_Concurrent và không thay đổi lịch sinh Anomaly; camera đang có Roaming_Scare chỉ bị loại khỏi lựa chọn camera theo tiêu chí 2.
9. (mới) IF đến lượt sinh Anomaly, số Anomaly hiện có nhỏ hơn Max_Concurrent và không có Free_Camera nào, THEN THE Game_Logic SHALL hoãn lượt sinh thêm 3 giây.
10. (mới) FOR ALL trạng thái trong một Night, THE Game_Logic SHALL giữ mỗi camera có tối đa một trong hai: một Anomaly hoặc một Roaming_Scare, không bao giờ cả hai cùng lúc.

### Requirement 7: Báo cáo và tê liệt

**User Story:** Là Player, tôi muốn báo cáo bất thường mình nhìn thấy và bị phạt khi báo bừa, để mỗi lần báo cáo đều phải cân nhắc.

#### Acceptance Criteria

1. WHEN Player bấm Report_Button hoặc nhấn Space hoặc Enter trong Monitor_View, trong lúc không bị Paralysis, và Active_Camera có Anomaly chưa được Fly_Brain bắt với Visibility lớn hơn hoặc bằng Visible_Threshold, THE Game_Logic SHALL xóa Anomaly đó, tăng Reported_Count thêm 1 và THE Game SHALL phát âm thanh xác nhận và hiển thị Toast "Đã ghi nhận báo cáo (X/Quota)".
2. IF Player bấm Report_Button khi Active_Camera hoạt động nhưng không có Anomaly hợp lệ theo tiêu chí 1, THEN THE Game_Logic SHALL ghi nhận False_Report và đặt Paralysis 5 giây, và THE Game SHALL phát âm thanh lỗi, phát nhiễu và ánh đỏ trên màn hình, và hiển thị Toast báo hệ thống tê liệt 5 giây.
3. WHILE Paralysis còn lớn hơn 0, THE Game SHALL vô hiệu Report_Button, hiển thị số giây Paralysis còn lại làm tròn lên, và THE Game_Logic SHALL bỏ qua mọi lần báo cáo.
4. IF Player bấm Report_Button khi Active_Camera không hoạt động, THEN THE Game SHALL hiển thị Toast "Camera này không có tín hiệu" và THE Game_Logic SHALL không đặt Paralysis.
5. FOR ALL chuỗi thao tác báo cáo trong một Night, THE Game_Logic SHALL giữ Reported_Count bằng tổng số báo cáo đúng của Player cộng số Anomaly Fly_Brain bắt được trong Night đó.
6. (mới) IF Player bấm Report_Button khi Active_Camera đang hiển thị Roaming_Scare chưa bắt đầu Lunge (kể cả trong Approach_Phase), THEN THE Game_Logic SHALL ghi nhận False_Report và đặt Paralysis 5 giây theo tiêu chí 2, giữ nguyên Reported_Count, và xử lý Roaming_Scare đó theo Requirement 15 tiêu chí 16 và 17.

### Requirement 8: Hệ thống não ruồi (Fly_Brain)

**User Story:** Là Player, tôi muốn gắn não ruồi lên camera để nó tự phát hiện bất thường thay tôi, với số lượt giới hạn cho cả game, để phải phân bổ tài nguyên qua 3 đêm.

#### Acceptance Criteria

1. THE Game_Logic SHALL đặt Brain_Charges bằng 5 khi bắt đầu game mới từ Start_Screen hoặc từ nút "CHƠI LẠI TỪ ĐÊM 1", và SHALL giữ nguyên Brain_Charges khi chuyển Night.
2. WHEN Player bấm Brain_Button của một camera đang hoạt động chưa gắn Fly_Brain và Brain_Charges lớn hơn 0, THE Game_Logic SHALL gắn Fly_Brain lên camera đó và giảm Brain_Charges đi 1, và THE Game SHALL phát âm thanh bật và hiển thị Toast "Não ruồi đang giám sát CAM N".
3. (mới) WHEN Player bấm Brain_Button của camera đang gắn Fly_Brain, THE Game_Logic SHALL giữ nguyên Fly_Brain trên camera đó và giữ nguyên Brain_Charges, và THE Game SHALL phát âm thanh lỗi và hiển thị Toast "Không thể tắt não ruồi". (Thay cho hành vi cũ: gỡ Fly_Brain chưa bắt được Anomaly và hoàn lại 1 Brain_Charges.)
4. IF Player bấm Brain_Button khi Brain_Charges bằng 0 và camera chưa gắn Fly_Brain, THEN THE Game SHALL phát âm thanh lỗi và hiển thị Toast "Hết năng lượng não ruồi" mà không thay đổi Brain_Charges.
5. IF Player bấm Brain_Button của camera không hoạt động, THEN THE Game SHALL phát âm thanh lỗi và hiển thị Toast "Camera này không hoạt động" mà không thay đổi Brain_Charges.
6. WHEN camera đang gắn Fly_Brain có Anomaly chưa bị bắt với Anomaly_Age từ 1 giây trở lên, THE Game_Logic SHALL đánh dấu Anomaly đó đã bị bắt, tăng Reported_Count thêm 1, gỡ Fly_Brain khỏi camera đó (không hoàn lượt), và bật Brain_Alert cho camera đó; THE Game SHALL phát âm thanh cảnh báo và hiển thị Toast "NÃO RUỒI phát hiện bất thường ở CAM N!".
7. THE Fly_Brain SHALL bắt Anomaly với độ chính xác 100%: chỉ tạo báo cáo khi camera có Anomaly, và (mới) bỏ qua Fake_Anomaly; Fly_Brain đang gắn trên camera có Roaming_Scare SHALL tiếp tục ở trạng thái gắn mà không tạo báo cáo.
8. WHILE Brain_Alert của một camera đang bật, THE Game SHALL làm nhấp nháy màn hình nhỏ của camera đó trong Monitor_View và màn hình tương ứng trong Room.
9. WHEN Player chuyển sang xem camera có Brain_Alert, THE Game_Logic SHALL tắt Brain_Alert của camera đó, tiếp tục hiển thị Anomaly đã bị bắt trong 3 giây kể từ lúc xem, rồi xóa Anomaly đó.
10. FOR ALL chuỗi thao tác Brain_Button (mới: gồm cả lần bấm theo tiêu chí 3) và sự kiện trong game, THE Game_Logic SHALL giữ Brain_Charges cộng số camera đang gắn Fly_Brain cộng số Anomaly Fly_Brain đã bắt trong cả game cộng (mới) số Fly_Brain bị mất do CAM4_Destroyed trong cả game cộng (mới) số Fly_Brain bị mất khi Night kết thúc (theo tiêu chí 13) trong cả game bằng 5, và Brain_Charges luôn trong khoảng 0 đến 5.
11. THE Game SHALL hiển thị Brain_Button ở trạng thái đã gắn cho camera đang gắn Fly_Brain, và ở trạng thái vô hiệu khi camera không hoạt động hoặc khi Brain_Charges bằng 0 mà camera chưa gắn Fly_Brain.
12. (mới) IF CAM4_Destroyed bắt đầu trong lúc Fly_Brain đang gắn trên CAM 4 và chưa bắt được Anomaly, THEN THE Game_Logic SHALL gỡ Fly_Brain khỏi CAM 4 mà không hoàn lại Brain_Charges và tính lượt đó là đã tiêu hao (Fly_Brain bị mất do CAM4_Destroyed), và THE Game SHALL hiển thị Toast "Mất não ruồi ở CAM 4".
13. (mới) WHEN một Night kết thúc với kết quả thắng hoặc thua, Player thử lại Night đó, hoặc Player rời Night về Start_Screen, THE Game_Logic SHALL gỡ mọi Fly_Brain đang gắn mà chưa bắt được Anomaly, không hoàn lại Brain_Charges cho các Fly_Brain đó và tính mỗi lượt là đã tiêu hao (Fly_Brain bị mất khi Night kết thúc).
14. (mới) THE Game_Logic SHALL gỡ Fly_Brain khỏi một camera chỉ trong ba trường hợp: Fly_Brain bắt được Anomaly theo tiêu chí 6, CAM4_Destroyed theo tiêu chí 12, hoặc Night kết thúc theo tiêu chí 13.

### Requirement 9: CAM 1 – Cổng vào

**User Story:** Là Player, tôi muốn cánh tay ma-nơ-canh thò ra từ một bụi cây khác nhau mỗi lần, để không thể học thuộc vị trí và phải quan sát cả khung hình.

#### Acceptance Criteria

1. (mới) THE Camera_System SHALL dựng CAM 1 theo ảnh tham chiếu CCTV đen trắng sân trước bảo tàng ban đêm, hiển thị nhãn "CAM 01 - OUTDOOR" trên Camera_Feed và có đủ các thành phần sau, mỗi thành phần nhìn thấy được trong khung hình ở Default_View: mặt tiền bảo tàng tân cổ điển với hàng cột, băng rôn "NATIONAL MUSEUM", bậc thang lên lối vào ở nửa phải khung hình, sàn đá ướt có phản chiếu, một cây lớn, một cột đèn đường, hàng rào cây thấp, bồn cây vuông, hàng rào sắt ở nửa trái khung hình, mưa rơi, và đúng 8 bụi cây hoặc đoạn hàng rào cây đung đưa (CAM1_BUSHES = 8) ở 8 vị trí khác nhau, không bụi nào bị vật thể khác che hoàn toàn, dùng làm điểm xuất hiện của cánh tay ma-nơ-canh.
2. (mới) WHEN một Anomaly xuất hiện trên CAM 1, THE Camera_System SHALL chọn ngẫu nhiên đều 1 trong 8 bụi cây theo tiêu chí 1, mỗi bụi cây có xác suất 1/8, làm vị trí xuất hiện của cánh tay ma-nơ-canh cho Anomaly đó.
3. WHILE Anomaly trên CAM 1 tồn tại, THE Camera_System SHALL hiển thị một cánh tay ma-nơ-canh trắng có khớp nối thò ra từ bụi cây đã chọn theo tiêu chí 2, với mức hiện rõ theo Visibility: khi Visibility bằng 1, cánh tay thò ra hết và các ngón tay xòe cứng đờ; khi Visibility tăng hoặc giảm, mức thò ra và mức hiện rõ tăng hoặc giảm theo; khi Visibility bằng 0, cánh tay đã rút hết vào bóng tối và không nhìn thấy được trên Camera_Feed.
4. WHILE một Anomaly trên CAM 1 tồn tại, THE Camera_System SHALL giữ nguyên bụi cây đã chọn theo tiêu chí 2 qua mọi chu kỳ Visibility, kể cả khi Anomaly đó đã bị Fly_Brain bắt, cho đến khi Anomaly đó bị xóa; sau khi Anomaly bị xóa, THE Camera_System SHALL không còn hiển thị cánh tay ma-nơ-canh của Anomaly đó.

### Requirement 10: CAM 2 – Hành lang bảo tàng

**User Story:** Là Player, tôi muốn hành lang trông như một gallery bảo tàng thật và các tượng sáp xuất hiện ở dạng khó đoán, để mỗi lần nhìn đều căng thẳng.

#### Acceptance Criteria

1. (mới) THE Camera_System SHALL dựng CAM 2 thành hành lang gallery bảo tàng dài nhìn ngang tầm mắt, gồm: tường gạch đá, trần vòm có đèn spotlight, các cửa gỗ ở hai bên (một số khép hờ để lộ ô cửa tối), tranh treo trên tường, đúng 2 tượng đặt trên bệ (là 2 Knight_Statue theo tiêu chí 6), tủ gỗ và băng ghế, một đài phun nước hoặc bồn đá và một bệ trưng bày ở giữa, sàn lát gạch màu xám.
2. (mới) THE Camera_System SHALL hiển thị CAM 2 ở thang xám qua CCTV_Filter, với vật thể càng xa camera càng tối.
3. (mới) WHEN một Anomaly xuất hiện trên CAM 2, THE Camera_System SHALL chọn ngẫu nhiên đều và độc lập cho Anomaly đó: nhóm tuổi của Wax_Figure (trẻ em, người lớn, người già), giới tính (nam, nữ), dạng xuất hiện (toàn thân đứng, nửa thân, chỉ một chiếc đầu, các bộ phận cơ thể rời rạc nằm rải rác) và vị trí là 1 điểm trong CAM2_POSITIONS.
4. (mới) WHILE Anomaly trên CAM 2 tồn tại, THE Camera_System SHALL hiển thị Wax_Figure đã chọn theo Wax_Face_Style, với mức hiện rõ theo Visibility, và giữ nguyên lựa chọn của tiêu chí 3 cho đến khi Anomaly đó bị xóa.
5. (mới) THE Camera_System SHALL đặt Wax_Figure của Anomaly CAM 2 trong vùng khung hình nhìn thấy được của CAM 2 ở Default_View, sao cho Wax_Figure không bị vật thể khác (kể cả Knight_Statue và vũ khí của Knight_Statue) che hoàn toàn.
6. (mới) THE Camera_System SHALL dựng 2 tượng đặt trên bệ của CAM 2 thành 2 Knight_Statue tại đúng 2 vị trí bệ hiện có, mỗi bệ có đúng 1 Knight_Statue: một Knight_Statue cầm thương (giáo dài) và một Knight_Statue cầm rìu.
7. (mới) THE Camera_System SHALL tạo hình mỗi Knight_Statue mặc giáp gồm ít nhất mũ giáp, giáp ngực và giáp vai, toàn bộ tượng và vũ khí ở tông xám không màu như tượng sáp; thương SHALL có cán thẳng dài ít nhất bằng chiều cao Knight_Statue và mũi nhọn ở đầu cán, rìu SHALL có cán và lưỡi rìu ở đầu cán.
8. (mới) THE Camera_System SHALL hiển thị mỗi Knight_Statue trên Main_Feed ở Default_View, sau CCTV_Filter, sao cho mũ giáp, giáp ngực và đầu vũ khí (mũi thương hoặc lưỡi rìu) của Knight_Statue đó nằm trong khung hình, không bị vật thể khác che hoàn toàn và không chìm hoàn toàn vào bóng tối của tiêu chí 2.
9. (mới) THE Game_Logic SHALL xử lý Knight_Statue như đồ trang trí cố định: Knight_Statue không phải Anomaly hay Fake_Anomaly, luôn hiển thị trên CAM 2 ở cùng vị trí, cùng tư thế và cùng tạo hình trong cả 3 Night, dù CAM 2 có hay không có Anomaly, và không ảnh hưởng đến kết quả báo cáo, Fly_Brain, Visibility hay lịch sinh Anomaly; lần bấm Report_Button trên CAM 2 khi chỉ có Knight_Statue mà không có Anomaly hợp lệ SHALL được xử lý là False_Report theo Requirement 7 tiêu chí 2.
10. (mới) THE Camera_System SHALL giữ nguyên tập vị trí đặt Wax_Figure của Anomaly CAM 2 (CAM2_POSITIONS) và đặt Knight_Statue cùng vũ khí sao cho Wax_Figure của Anomaly CAM 2 ở mọi vị trí trong CAM2_POSITIONS, với mọi dạng xuất hiện của tiêu chí 3, vẫn đạt tiêu chí 5 và không xuyên qua Knight_Statue hay vũ khí của Knight_Statue.

### Requirement 11: CAM 3 – Phòng tranh chân dung

**User Story:** Là Player, tôi muốn phòng tranh dày đặc tranh Victoria với nhiều kiểu bất thường khác nhau, để phải so sánh kỹ từng bức tranh.

#### Acceptance Criteria

1. (mới) THE Camera_System SHALL dựng CAM 3 thành góc phòng tranh nhìn chéo từ trên cao như camera an ninh, gồm: 12 bức tranh thời Victoria (CAM3_PORTRAITS = 12) trong khung mạ vàng chạm trổ, trong đó có cả Figure_Painting và (mới) ít nhất 3 Scene_Painting (số lượng mỗi loại do design quyết định), ít nhất 3 kích cỡ khung khác nhau, chia ra treo trên hai bức tường gặp nhau ở góc phòng, mỗi tường ít nhất 4 bức; đèn spotlight gắn ray trên trần; một băng ghế ở giữa phòng; sàn gạch hoa văn có phản chiếu; và tủ kính trưng bày búp bê Victoria ở ít nhất một góc phòng; mọi thành phần trên nằm trong khung hình CAM 3 ở Default_View.
2. (mới) THE Camera_System SHALL hiển thị toàn bộ Camera_Feed của CAM 3 ở thang xám qua CCTV_Filter, kể cả các chân dung, khung mạ vàng và mọi hình ảnh của Anomaly.
3. (mới) WHEN một Anomaly xuất hiện trên CAM 3, THE Camera_System SHALL chọn ngẫu nhiên đúng một trong năm loại và giữ loại đó cho đến khi Anomaly bị xóa: (a) đôi mắt của nhân vật trong một Figure_Painting chuyển động; (b) một hình nhân nhoài người hoặc vươn tay ra ngoài khung của một Figure_Painting; (c) hai bức tranh đổi chỗ cho nhau; (d) (mới) nhân vật trong một Figure_Painting đổi tư thế theo tiêu chí 12; (e) (mới) nhân vật từ một Figure_Painting xuất hiện trong một Scene_Painting theo tiêu chí 13. Xác suất của từng loại do design quyết định, mỗi loại có xác suất lớn hơn 0.
4. (mới) WHEN một Anomaly xuất hiện trên CAM 3, THE Camera_System SHALL chọn ngẫu nhiên và giữ nguyên cho đến khi Anomaly bị xóa: đúng 1 Figure_Painting bị ảnh hưởng cho loại (a), (b) hoặc (d); đúng 2 bức tranh khác nhau cho loại (c); đúng 1 Scene_Painting đích (bức bị ảnh hưởng chính) và 1 Figure_Painting nguồn cho loại (e).
5. (mới) WHEN Anomaly loại (c), (d) hoặc (e) trên CAM 3 bị xóa (do Player báo cáo, do Fly_Brain bắt rồi bị xóa, hoặc do hết Anomaly_Lifetime), THE Camera_System SHALL trả mọi bức tranh bị ảnh hưởng về đúng vị trí, hướng, kích cỡ và hình ảnh ban đầu trong cùng khung hình kế tiếp được render của Camera_Feed CAM 3.
6. (mới) THE Camera_System SHALL hiển thị cả 12 bức tranh trên Main_Feed của CAM 3 sau CCTV_Filter sao cho, khi CAM 3 là Active_Camera ở Default_View và không có Anomaly, Player phân biệt được ở từng bức: đường viền khung tranh; ở mỗi Figure_Painting, hai mắt, mũi, miệng, tay và chân (phần nằm trong tranh) của nhân vật cùng trang phục; ở mỗi Scene_Painting, các vật thể chính của cảnh; không bức nào bị tối hoặc lóa đến mức mất các chi tiết này. (Sửa: bỏ yêu cầu tăng sáng so với ảnh tham chiếu, thay bằng tiêu chí 15 về ánh sáng.)
7. (mới) WHILE Anomaly loại (b) trên CAM 3 tồn tại, THE Camera_System SHALL hiển thị một hình nhân 3D trắng, trọc đầu, da nhợt nhô người ra khỏi khung của Figure_Painting đã chọn với cánh tay có khớp nối vươn xuống dưới, mức hiện rõ theo Visibility: không nhìn thấy khi Visibility bằng 0, và thân, tay, chân chuyển động nhìn thấy được trên Camera_Feed khi Visibility lớn hơn hoặc bằng Visible_Threshold.
8. (mới) WHILE Anomaly loại (a) trên CAM 3 tồn tại, THE Camera_System SHALL hiển thị đôi mắt của nhân vật trong Figure_Painting đã chọn chuyển động qua lại so với vị trí đứng yên, với kích thước và độ tương phản đủ để Player nhìn thấy mắt chuyển động trên Main_Feed khi CAM 3 là Active_Camera ở Default_View và Visibility lớn hơn hoặc bằng Visible_Threshold; khi Visibility bằng 0, đôi mắt SHALL ở vị trí đứng yên giống các bức không bị ảnh hưởng.
9. (mới) THE Game SHALL dùng Painting_Image cho cả 12 bức tranh CAM 3, theo phong cách tranh thời trang thời Victoria thế kỷ 19 kiểu fashion plate, chân dung ảnh cũ thời Victoria, hoặc tranh nội thất hoặc phong cảnh thời Victoria; mọi Painting_Image và Pose_Image SHALL do nhóm phát triển tự tạo bằng `tools/gen-image.mjs`, không dùng ảnh stock có bản quyền.
10. (mới) THE Game SHALL có cho mỗi Figure_Painting đúng một Pose_Image.
11. (mới) THE Camera_System SHALL hiển thị mỗi dị thường loại (a), (d) và (e) ở mức khác biệt giới hạn trong vùng nhân vật hoặc vùng bị thay đổi của bức tranh bị ảnh hưởng, bố cục, nền và khung tranh giữ nguyên, để Player phải so sánh với trạng thái bình thường mới nhận ra; ngưỡng cụ thể do design quyết định và kiểm bằng chơi thử.
12. (mới) WHILE Anomaly loại (d) trên CAM 3 tồn tại, THE Camera_System SHALL hiển thị Figure_Painting đã chọn bằng cách trộn Painting_Image gốc với Pose_Image của bức đó theo Visibility: Visibility bằng 0 hiển thị hoàn toàn Painting_Image gốc, Visibility bằng 1 hiển thị hoàn toàn Pose_Image, giá trị ở giữa trộn tuyến tính.
13. (mới) WHILE Anomaly loại (e) trên CAM 3 tồn tại, THE Camera_System SHALL hiển thị nhân vật của Figure_Painting nguồn bên trong Scene_Painting đích với mức hiện rõ theo Visibility (không nhìn thấy khi Visibility bằng 0), và SHALL giữ Figure_Painting nguồn ở dạng ban đầu có nhân vật. (Lựa chọn mặc định; design có thể chọn phương án thay thế "Figure_Painting nguồn trở thành trống người theo Visibility" và phải ghi rõ lựa chọn trong design.)
14. (mới) IF một Painting_Image hoặc Pose_Image không tải được, THEN THE Camera_System SHALL dùng tranh vẽ bằng canvas trong code cho bức đó theo Requirement 21 tiêu chí 4; khi Pose_Image của một Figure_Painting không có, Anomaly loại (d) trên bức đó SHALL hiển thị bằng hình vẽ canvas đổi tư thế, hoặc design SHALL loại bức đó khỏi lựa chọn của loại (d).
15. (mới) THE Camera_System SHALL chiếu sáng các bức tranh CAM 3 chỉ bằng spotlight của cảnh với cường độ dịu hơn bản hiện tại, không dùng lớp emissive hoặc lớp tự phát sáng phủ lên tranh, sao cho trên Main_Feed ở Default_View không bức tranh nào có vùng trắng lóa làm mất chi tiết theo tiêu chí 6.
16. (mới) WHERE Painting_Woman hoặc cảnh cuối của Bad_Ending_3 dùng ảnh PNG thay cho hình vẽ bằng code, THE Game SHALL dùng ảnh do nhóm phát triển tự tạo bằng `tools/gen-image.mjs` cùng phong cách tiêu chí 9 và áp dụng Requirement 21 tiêu chí 4 khi ảnh không tải được.

### Requirement 12: CAM 4 – Phòng tượng sáp

**User Story:** Là Player, tôi muốn các tượng sáp có thể đổi chỗ hoặc dịch chuyển, để phải nhớ bố cục căn phòng.

#### Acceptance Criteria

1. (mới) THE Camera_System SHALL dựng CAM 4 với đúng 8 Wax_Figure đặt tại đúng 8 vị trí hiện có ((mới) riêng vị trí chỉ số 0 được phép dịch chuyển nhẹ theo ngoại lệ ở tiêu chí 6), gồm: Axe_Figure ở chỉ số 0 (góc tối), đúng 1 tượng cho mỗi CAM4_Statue_Type (Hermes_Statue, Flower_Maiden_Statue, Equestrian_Statue, David_Statue, Pickaxe_Labourer_Statue), và đúng 2 Victorian_Wax_Figure; việc gán các tượng này vào chỉ số 1 đến 7 do design quyết định. (Thay cho yêu cầu cũ giữ nguyên toàn bộ 8 mô hình tượng sáp hiện có.)
2. (mới) WHEN một Anomaly xuất hiện trên CAM 4, THE Camera_System SHALL chọn ngẫu nhiên một trong ba loại: (a) Axe_Figure chuyển từ cầm rìu một tay sang cầm hai tay ở tư thế bổ xuống (hành vi hiện có); (b) hai Wax_Figure đổi vị trí ban đầu cho nhau; (c) một Wax_Figure rời vị trí ban đầu sang một điểm sàn trống trong CAM4_SPOTS, không trùng vị trí ban đầu của bất kỳ Wax_Figure nào; (mới) Wax_Figure của loại (b) và (c) SHALL được chọn trong các chỉ số 1 đến 7 trừ chỉ số của Equestrian_Statue.
3. (mới) WHEN Anomaly loại (b) hoặc (c) trên CAM 4 bị xóa, THE Camera_System SHALL trả các Wax_Figure bị ảnh hưởng về vị trí ban đầu.
4. (mới) THE Camera_System SHALL giữ toàn bộ hình khối của mọi Wax_Figure của CAM 4 (kể cả bệ) nằm trong khung hình của CAM 4 ở Default_View ở mọi loại Anomaly, không phần nào bị cắt bởi mép khung hình.
5. (mới) WHILE CAM 4 không có Anomaly, THE Camera_System SHALL hiển thị mọi Wax_Figure của CAM 4 ở vị trí ban đầu và tư thế ban đầu của Wax_Figure đó.
6. (mới) THE Camera_System SHALL giữ nguyên vị trí chỉ số 0, cây rìu và hành vi Anomaly loại (a) hiện có của Axe_Figure (cầm rìu một tay chuyển sang cầm hai tay ở tư thế bổ xuống), và (mới) SHALL dựng lại Axe_Figure bằng sáp với tạo hình theo Rough_Carved_Style thay cho ma-nơ-canh khối hiện có (tiêu chí 22 đến 27); Axe_Figure không áp dụng Realistic_Human_Form và tiêu chí 19. (mới) Ngoại lệ: (i) design được dịch chuyển vị trí chỉ số 0 theo phương ngang không quá 0,6 m so với vị trí hiện có và/hoặc nâng chiều cao Tree_Stump_Base để đạt tiêu chí 22; vị trí sau khi dịch là vị trí ban đầu của chỉ số 0, cố định trong cả 3 Night và không trùng điểm nào trong CAM4_SPOTS; (ii) design được đổi chỗ tay nắm trên cán rìu và kéo dài cán rìu tới tối đa 1,4 lần chiều dài cán hiện có để đầu dưới cán chạm mặt trên Tree_Stump_Base theo tiêu chí 26; lưỡi rìu và hành vi Anomaly loại (a) giữ nguyên.
7. (mới) THE Camera_System SHALL dựng 5 CAM4_Statue_Type bằng hình khối 3D trong code, không dùng file ảnh hay API tạo ảnh, với chất liệu sáp giả đá cẩm thạch tông xám trắng.
8. (mới) THE Camera_System SHALL dựng Hermes_Statue với mỗi chi tiết sau là một hình khối riêng, nhìn thấy được và không bị Wax_Figure khác che hoàn toàn trên Main_Feed ở Default_View sau CCTV_Filter: cánh tay cụt giơ lên, tấm vải vắt qua cánh tay còn lại hoặc cột đỡ, vải quấn quanh hông.
9. (mới) THE Camera_System SHALL dựng Flower_Maiden_Statue với mỗi chi tiết sau là một hình khối riêng, nhìn thấy được và không bị Wax_Figure khác che hoàn toàn trên Main_Feed ở Default_View sau CCTV_Filter: váy rủ dài, một tay giơ lên giữ vòng hoa trên đầu, giỏ hoa dưới chân, bệ tròn.
10. (mới) THE Camera_System SHALL dựng Equestrian_Statue với mỗi chi tiết sau là một hình khối riêng, nhìn thấy được và không bị Wax_Figure khác che hoàn toàn trên Main_Feed ở Default_View sau CCTV_Filter: con ngựa chồm hai chân trước, người cưỡi đội mũ ba góc, áo khoác, kiếm lưỡi cong trong tay người cưỡi, bệ lớn; (mới) con ngựa quay ngang so với camera 3D CAM 4, sao cho trên Main_Feed ở Default_View thấy trọn một bên thân ngựa từ đầu tới đuôi (đầu ngựa, thân, hai chân trước chồm lên, hai chân sau và đuôi) với trục thân ngựa nằm ngang trong khung hình; hướng đầu ngựa sang trái hay phải do design quyết định.
11. (mới) THE Camera_System SHALL dựng David_Statue với mỗi chi tiết sau là một hình khối riêng, nhìn thấy được và không bị Wax_Figure khác che hoàn toàn trên Main_Feed ở Default_View sau CCTV_Filter: tư thế đứng dồn trọng lượng lên một chân (hai chân khác góc gập), một tay đặt ở vai, vải quấn quanh hông, bệ vuông cao.
12. (mới) THE Camera_System SHALL dựng Pickaxe_Labourer_Statue theo Realistic_Human_Form, với mỗi chi tiết sau là một hình khối riêng, nhìn thấy được và không bị Wax_Figure khác che hoàn toàn trên Main_Feed ở Default_View sau CCTV_Filter: áo vải thô có nếp gấp, hai tay nắm cán cuốc, cây cuốc gồm cán và lưỡi cuốc.
13. (mới) THE Camera_System SHALL đặt Equestrian_Statue trên bệ lớn ở phía cuối phòng CAM 4, với chiều cao của ngựa cùng người cưỡi (không tính bệ) từ 2,5 đến 3,5 lần chiều cao của một Victorian_Wax_Figure; (mới) Equestrian_Statue giữ vị trí ban đầu chỉ số 2 [0.1, -3.3], bệ lớn xoay theo hướng ngựa quay ngang ở tiêu chí 10 với cạnh dài nằm dọc trục x (độ lệch của bệ so với vị trí chỉ số 2 trong group do design chốt), và hình khối của Equestrian_Statue cùng bệ SHALL không giao với bệ hay hình khối của Wax_Figure khác ở vị trí ban đầu chỉ số 0 và 1 đến 7 cũng như ở mọi điểm trong CAM4_SPOTS (theo tiêu chí 16), đồng thời nằm trọn trong khung hình theo tiêu chí 4 và 20.
14. (mới) THE Camera_System SHALL ở mọi loại Anomaly không để Equestrian_Statue hoặc bệ của Equestrian_Statue che hoàn toàn Axe_Figure hay bất kỳ Wax_Figure nào khác.
15. (mới) THE Game_Logic SHALL xử lý Equestrian_Statue như tượng cố định: Equestrian_Statue luôn ở vị trí ban đầu trong cả 3 Night và không bao giờ được chọn cho Anomaly loại (b) hoặc (c).
16. (mới) THE Camera_System SHALL giữ nguyên 8 vị trí ban đầu (với vị trí chỉ số 0 là vị trí đã được design chốt theo ngoại lệ (i) của tiêu chí 6) của CAM 4 trong cả 3 Night; (mới) tập CAM4_SPOTS gồm 5 điểm, cố định trong cả 3 Night; (mới) điểm CAM4_SPOTS[4] được dời khỏi vị trí cũ [-2.8, -1.9] sang vị trí do design chốt sao cho đạt tiêu chí 22 và 4, và không giao bệ Equestrian_Statue, Tree_Stump_Base hay vị trí ban đầu của Wax_Figure khác; 4 điểm còn lại của CAM4_SPOTS giữ nguyên; THE Camera_System SHALL đặt Wax_Figure bị đổi chỗ hoặc dịch chuyển theo Anomaly loại (b) hoặc (c) sao cho hình khối của Wax_Figure đó không giao với bệ của Equestrian_Statue.
17. (mới) WHERE `victorian_model.glb` tải được, THE Camera_System SHALL dùng mô hình GLB chỉ cho 2 Victorian_Wax_Figure và SHALL dựng Axe_Figure cùng 5 CAM4_Statue_Type bằng code theo tiêu chí 6, 7, 19 và (mới) 22 đến 27; IF `victorian_model.glb` không tải được, THEN THE Camera_System SHALL dựng 2 Victorian_Wax_Figure bằng ma-nơ-canh dựng bằng code mặc đồ thời Victoria tại cùng vị trí, và CAM 4 vẫn có đúng 8 Wax_Figure.
18. (mới) THE Camera_System SHALL dựng mỗi Classical_Statue với vải quấn quanh hông che kín vùng hông, và dựng Flower_Maiden_Statue mặc váy che thân; CAM 4 SHALL không có tượng nào thể hiện chi tiết khỏa thân.
19. (mới) THE Camera_System SHALL dựng mỗi CAM4_Statue_Type (với Equestrian_Statue là người cưỡi) theo Realistic_Human_Form ((mới) Axe_Figure không thuộc tiêu chí này mà theo tiêu chí 22 đến 27): chiều cao đầu từ 1/8 đến 1/7 chiều cao toàn thân ở tư thế đứng (hoặc tính theo chiều cao đứng tương đương với người cưỡi), vai rộng hơn hông ở tượng nam, tay chân thon dần với khối cơ bo tròn, bàn tay có ngón hoặc dạng găng liền ngón, tóc hoặc mũ tạc khối, nếp gấp trên quần áo hoặc vải, và bề mặt liền khối tại vai, khuỷu tay, hông và đầu gối, không lộ khớp nối dạng hộp hay trụ; kỹ thuật dựng cụ thể do design quyết định.
20. (mới) THE Camera_System SHALL dựng phòng CAM 4 với trần cao hơn và tường cuối lùi xa hơn so với phòng CAM 4 hiện có, sao cho Equestrian_Statue cùng bệ (giữ tỉ lệ chiều cao ở tiêu chí 13) nằm trọn trong khung hình CAM 4 ở Default_View theo tiêu chí 4, và không phần nào của Equestrian_Statue hoặc bệ giao với trần hay bất kỳ bức tường nào; số đo cụ thể của phòng do design quyết định.
21. (mới) WHERE design điều chỉnh vị trí hoặc hướng của camera 3D CAM 4 để đáp ứng tiêu chí 20, THE Camera_System SHALL giữ toàn bộ 8 Wax_Figure (kể cả bệ) nằm trọn trong khung hình CAM 4 ở Default_View theo tiêu chí 4.
22. (mới) THE Camera_System SHALL dựng Axe_Figure bằng hình khối 3D trong code theo Rough_Carved_Style, với mỗi chi tiết sau là một hình khối riêng: mặt dài, mũi to, gờ lông mày nặng, râu dài tạc khối kéo tới ngực, khố tạc liền khối với thân che kín vùng hông, hai chân hơi khuỵu ở đầu gối, cây rìu gồm cán và lưỡi rìu; (mới) ở trạng thái không có Anomaly và ở Anomaly loại (a), cả 7 chi tiết này (mặt, mũi, gờ lông mày, râu, khố, đầu gối, cây rìu) SHALL nhìn thấy được và không bị Wax_Figure khác che hoàn toàn trên Main_Feed ở Default_View sau CCTV_Filter; (mới) ở Anomaly loại (b) và (c), kể cả khi một Wax_Figure khác bị đổi vào vị trí chỉ số 4 hoặc bị dời tới bất kỳ điểm nào trong CAM4_SPOTS, mặt, râu và cây rìu của Axe_Figure SHALL nhìn thấy được và không bị Wax_Figure khác che hoàn toàn trên Main_Feed ở Default_View sau CCTV_Filter, còn khố và đầu gối được phép bị che.
23. (mới) THE Camera_System SHALL dựng Axe_Figure với chiều cao đầu (từ đỉnh đầu đến cằm, không tính râu) từ 1/5,5 đến 1/4,5 chiều cao toàn thân, và chiều cao toàn thân của Axe_Figure từ 0,9 đến 1,1 lần chiều cao của một Victorian_Wax_Figure; chiều cao toàn thân của Axe_Figure đo từ đỉnh đầu đến lòng bàn chân ở tư thế thường theo tiêu chí 26, không tính Tree_Stump_Base.
24. (mới) THE Camera_System SHALL dựng đầu, thân, tay và chân của Axe_Figure thành các khối thô có mặt phẳng vết đẽo lộ rõ (cạnh gãy góc giữa các mặt đẽo thấy được bằng mắt trên Main_Feed ở Default_View), thay cho bề mặt bo tròn của Realistic_Human_Form.
25. (mới) THE Camera_System SHALL dựng Axe_Figure và Tree_Stump_Base với chất liệu sáp; sau CCTV_Filter, các mặt phẳng vết đẽo, râu và khố của Axe_Figure SHALL phân biệt được bằng mắt về hình khối trên Main_Feed ở Default_View tại vị trí góc tối của chỉ số 0 nhờ chiếu sáng; màu sáp, ngưỡng tương phản và cách chiếu sáng cụ thể do design quyết định.
26. (mới) WHILE CAM 4 không có Anomaly loại (a), THE Camera_System SHALL hiển thị Axe_Figure ở tư thế thường kiểu ông già chống gậy: một tay nắm cán rìu dựng đứng trước thân (trục cán lệch không quá 15 độ so với phương thẳng đứng), đầu dưới cán chạm mặt trên Tree_Stump_Base, lưỡi rìu ở đầu trên của cán; tay còn lại buông dọc thân và không chạm cán rìu, để tư thế cầm rìu một tay ở tư thế thường phân biệt được bằng mắt với tư thế cầm rìu hai tay bổ xuống của Anomaly loại (a) trên Main_Feed ở Default_View.
27. (mới) THE Camera_System SHALL đặt Axe_Figure trên Tree_Stump_Base (khối sáp tạc hình thân cây cắt ngang) thay cho bệ hiện có, với Tree_Stump_Base nằm trọn trong khung hình CAM 4 ở Default_View theo tiêu chí 4.

### Requirement 13: CAM 5 – Phòng bảo vệ và luật 10 giây ở Đêm 3

**User Story:** Là Player, tôi muốn camera phòng bảo vệ ở Đêm 3 là mối nguy trực tiếp, để phải ưu tiên CAM 5 hoặc đặt não ruồi lên đó.

#### Acceptance Criteria

1. THE Camera_System SHALL hiển thị CAM 5 từ góc trần phía sau lưng Minh, thấy Minh ngồi trước bàn có các màn hình sáng nhấp nháy và đèn đỏ.
2. WHILE Anomaly trên CAM 5 tồn tại, THE Camera_System SHALL hiển thị một Wax_Figure cao ngoằng đứng trong góc tối sau lưng ghế của Minh theo Visibility.
3. WHILE Đêm 3 đang diễn ra và Game ở Rear_View, THE Game SHALL hiển thị Wax_Figure cao ngoằng đó trong Room khi Visibility của Anomaly CAM 5 lớn hơn 0,3.
4. (mới) IF một Anomaly trên CAM 5 chưa được báo cáo và chưa bị Fly_Brain bắt khi Anomaly_Age đạt 10 giây, THEN THE Game_Logic SHALL kết thúc Đêm 3 ngay lập tức với kết quả thua và THE Game SHALL phát Bad_Ending_2.
5. (mới) WHERE Fly_Brain đang gắn trên CAM 5, THE Game_Logic SHALL bắt Anomaly CAM 5 theo Requirement 8 tiêu chí 6 và SHALL không áp dụng luật thua ở tiêu chí 4 cho Anomaly đã bị bắt đó.

### Requirement 14: Luật đặc biệt CAM 3 ở Đêm 3 – Người phụ nữ bước ra khỏi tranh

**User Story:** Là Player, tôi muốn bị trừng phạt khi bỏ sót bất thường ở phòng tranh trong đêm cuối, để cảm thấy nguy hiểm đang tiến vào phòng mình.

#### Acceptance Criteria

1. (mới) IF một Anomaly trên CAM 3 ở Đêm 3 chưa được báo cáo và chưa bị Fly_Brain bắt khi Anomaly_Age đạt 20 giây, THEN THE Game SHALL làm bức tranh bị ảnh hưởng chính (theo Requirement 11 tiêu chí 4) biến mất khỏi CAM 3.
2. (mới) WHEN bức chân dung biến mất khỏi CAM 3 theo tiêu chí 1, THE Game SHALL làm bức chân dung đó xuất hiện phía sau lưng Player trong Room, rồi phát Jumpscare trong đó Painting_Woman bước ra khỏi bức tranh lao vào Player; (mới) Jumpscare này kéo dài 3 giây và Night_Timer tiếp tục chạy trong suốt Jumpscare.
3. (mới) THE Game SHALL hiển thị Painting_Woman là người phụ nữ thời Victoria ở tông xám khớp với hình camera.
4. (mới) WHEN Jumpscare của Painting_Woman kết thúc, THE Game_Logic SHALL đặt Paralysis 5 giây, trừ 15 giây khỏi Night_Timer, và xóa Anomaly CAM 3 đó mà không tăng Reported_Count.
5. (mới) WHEN Jumpscare của Painting_Woman kết thúc, THE Game SHALL khôi phục bức chân dung về vị trí ban đầu trên CAM 3 và gỡ bức tranh khỏi Room.
6. (mới) IF Night_Timer lớn hơn 0 ngay trước khoản trừ 15 giây của tiêu chí 4 và nhỏ hơn hoặc bằng 0 ngay sau khoản trừ đó trong lúc Reported_Count nhỏ hơn Quota, THEN THE Game_Logic SHALL đặt Night_Timer bằng 0, kết thúc Đêm 3 với kết quả thua do Painting_Woman, và THE Game SHALL phát Bad_Ending_3 thay cho Bad_Ending_2.
7. (mới) IF khoản trừ 15 giây của tiêu chí 4 để lại Night_Timer lớn hơn 0, THEN THE Game_Logic SHALL tiếp tục Đêm 3; Night_Timer về 0 sau đó theo cách thông thường được xử lý theo Requirement 5 tiêu chí 9 và dẫn đến Bad_Ending_2.
8. WHILE Night hiện tại là Đêm 1 hoặc Đêm 2, THE Game_Logic SHALL không áp dụng luật 20 giây của tiêu chí 1 cho Anomaly CAM 3.

### Requirement 15: Luật đặc biệt CAM 4 ở Đêm 3 – Tượng sáp phá camera

**User Story:** Là Player, tôi muốn việc bỏ sót bất thường ở phòng tượng sáp làm mất CAM 4 trong 60 giây và khiến tượng sáp giả lảng vảng khắp bảo tàng, để đêm cuối ngày càng đáng sợ và dễ báo cáo nhầm.

Trình tự: Anomaly CAM 4 bị bỏ sót 15 giây → (mới) chỉ phần đầu của các Wax_Figure quay lại nhìn thẳng vào camera (thân giữ nguyên), mặt đổi sang Wax_Face_Style và Glowing_Eyes sáng dần → CAM 4 bị phá hủy → 60 giây không có tín hiệu kèm Roaming_Scare trên các camera khác → CAM 4 tự khôi phục.

#### Acceptance Criteria

1. (mới) IF một Anomaly trên CAM 4 ở Đêm 3 chưa được báo cáo và chưa bị Fly_Brain bắt khi Anomaly_Age đạt 15 giây, THEN THE Camera_System SHALL cho tất cả Wax_Figure trên CAM 4 quay đầu để mặt nhìn thẳng vào ống kính CAM 4; (mới) tập Wax_Figure này gồm Axe_Figure, 5 CAM4_Statue_Type và 2 Victorian_Wax_Figure. (mới) Chỉ phần đầu quay: thân, chân, tay, vật cầm trên tay và bệ của mỗi Wax_Figure SHALL giữ nguyên tư thế, vị trí và hướng như ngay trước cảnh quay đầu; góc quay của đầu SHALL đủ để mặt nhìn thẳng ống kính CAM 4 kể cả khi vượt giới hạn cổ người thật (lớn hơn 90 độ so với hướng thân). (mới) Với Equestrian_Statue, cả đầu người cưỡi và đầu ngựa SHALL quay để nhìn thẳng ống kính CAM 4, còn thân người cưỡi và thân ngựa giữ nguyên hướng; Equestrian_Statue vẫn cố định vị trí theo Requirement 12 tiêu chí 15. (mới) Với Victorian_Wax_Figure dùng `victorian_model.glb` không tách được phần đầu, cách quay phần đầu do design quyết định; IF design không tách được phần đầu của mô hình đó, THEN THE Camera_System SHALL tối thiểu hiển thị khuôn mặt Wax_Face_Style cùng Glowing_Eyes nhìn thẳng ống kính CAM 4 tại vị trí đầu của Victorian_Wax_Figure đó.
2. (mới) WHEN các Wax_Figure đã quay đầu nhìn vào camera theo tiêu chí 1, THE Game SHALL phát cảnh Wax_Figure phá hủy CAM 4 ((mới) cảnh quay đầu và phá hủy kéo dài tổng cộng 1,5 giây, Night_Timer tiếp tục chạy trong suốt cảnh này), xóa Anomaly CAM 4 đó mà không tăng Reported_Count và đặt trạng thái CAM4_Destroyed.
3. (mới) WHEN CAM4_Destroyed bắt đầu, THE Game_Logic SHALL đặt bộ đếm khôi phục CAM 4 bằng CAM4_Outage_Duration (60 giây) và xử lý Fly_Brain đang gắn trên CAM 4 theo Requirement 8 tiêu chí 12.
4. (mới) WHILE CAM4_Destroyed, THE Camera_System SHALL coi CAM 4 là camera không hoạt động và hiển thị No_Signal_Feed trên CAM 4, và THE Game_Logic SHALL loại CAM 4 khỏi danh sách camera được sinh Anomaly.
5. (mới) WHILE CAM4_Destroyed và Night đang diễn ra không tạm dừng, THE Game_Logic SHALL giảm bộ đếm khôi phục CAM 4 theo thời gian thực; bộ đếm này dừng khi Game tạm dừng theo Requirement 20.
6. (mới) WHEN bộ đếm khôi phục CAM 4 về 0, THE Game_Logic SHALL xóa trạng thái CAM4_Destroyed, đưa CAM 4 trở lại danh sách camera được sinh Anomaly, kết thúc ngay Roaming_Scare đang hiển thị (kể cả Roaming_Scare_Extra), hủy Pending_Extra (kể cả bộ đếm thử lại 3 giây của Pending_Extra) hoặc Roaming_Scare đang hoãn, và dừng sinh Roaming_Scare, và THE Camera_System SHALL khôi phục Camera_Feed của CAM 4 với mọi Wax_Figure ở vị trí và tư thế ban đầu ((mới) đầu của mọi Wax_Figure, kể cả đầu người cưỡi và đầu ngựa của Equestrian_Statue, trở về hướng ban đầu, mặt trở về mặt tạc ban đầu và Glowing_Eyes tắt theo Requirement 16 tiêu chí 5).
7. (mới) WHEN CAM 4 đã được khôi phục theo tiêu chí 6 trong Đêm 3, THE Game_Logic SHALL tiếp tục áp dụng luật 15 giây của tiêu chí 1 cho các Anomaly CAM 4 mới, để CAM 4 có thể bị phá hủy thêm lần nữa trong cùng Đêm 3.
8. (mới) WHILE CAM4_Destroyed, THE Game_Logic SHALL lên lịch một Roaming_Scare sau mỗi khoảng ngẫu nhiên đều từ 10 đến 20 giây (lần đầu tính từ lúc CAM4_Destroyed bắt đầu, các lần sau tính từ thời điểm lên lịch trước đó), và đặt lần xuất hiện chính của Roaming_Scare đó trên một Free_Camera chọn ngẫu nhiên đều trong CAM 1, CAM 2, CAM 3 và CAM 5; mỗi lần xuất hiện kéo dài tối đa Roaming_Scare_Duration (5 giây), trừ trường hợp kéo dài theo tiêu chí 25.
9. (mới) IF đến lượt một Roaming_Scare theo lịch mà CAM 1, CAM 2, CAM 3 và CAM 5 đều không phải Free_Camera, THEN THE Game_Logic SHALL hoãn Roaming_Scare đó và thử lại sau mỗi 3 giây cho đến khi có Free_Camera hoặc CAM4_Destroyed kết thúc.
10. (mới) THE Game_Logic SHALL giữ tối đa 1 Roaming_Scare hiển thị tại một thời điểm; IF đến lượt một Roaming_Scare theo lịch trong lúc có Pending_Extra hoặc Roaming_Scare_Extra đang hiển thị, THEN THE Game_Logic SHALL hoãn Roaming_Scare theo lịch đó đến khi Roaming_Scare_Extra kết thúc hoặc bị hủy, và SHALL không dời các lượt lên lịch tiếp theo.
11. (mới) WHILE một lần xuất hiện Roaming_Scare (lần chính hoặc Roaming_Scare_Extra) đang hiển thị trên một camera và Lunge của lần xuất hiện đó chưa bắt đầu, THE Camera_System SHALL hiển thị trên Camera_Feed của camera đó đúng 1 Wax_Figure toàn thân với khuôn mặt theo Wax_Face_Style, đứng yên và hướng mặt thẳng về ống kính; Wax_Figure SHALL đứng ở vị trí đứng xa ban đầu khi Approach_Phase không chạy, và ở vị trí của Approach_Step gần nhất đã hoàn tất khi Approach_Phase đang chạy (vị trí đứng xa ban đầu nếu chưa có Approach_Step nào hoàn tất).
12. (mới) WHEN camera có Roaming_Scare trở thành Active_Camera trong Monitor_View (bao gồm: Roaming_Scare xuất hiện trên Active_Camera đang xem trong Monitor_View, Player chuyển Active_Camera sang camera đó, hoặc Player vào Monitor_View với camera đó là Active_Camera), THE Game SHALL bắt đầu Approach_Phase 2 giây với bộ đếm từ 0, chỉ tính thời gian Night không tạm dừng theo Requirement 20; trong Approach_Phase, THE Camera_System SHALL thực hiện 3 hoặc 4 Approach_Step, mỗi Approach_Step gồm đèn trong cảnh tắt, Wax_Figure dịch tới vị trí có khoảng cách đến ống kính nhỏ hơn hẳn vị trí trước đó, rồi đèn sáng lại, và Approach_Step cuối cùng SHALL hoàn tất trước khi bộ đếm Approach_Phase đạt 2 giây.
13. (mới) WHEN bộ đếm Approach_Phase đạt 2 giây mà không bị hủy theo tiêu chí 14, THE Game_Logic SHALL bắt đầu Lunge và phát sự kiện `roam_lunge` đúng 1 lần, và THE Game SHALL cho Wax_Figure di chuyển từ vị trí Approach_Step cuối cùng vào sát ống kính trên Camera_Feed trong Lunge_Hit 0,2 giây, đồng thời phát tiếng thét jumpscare và Static_Effect ở cường độ tối đa, rồi giữ khuôn mặt Wax_Figure theo Wax_Face_Style phủ 100% khung hình Camera_Feed trong Lunge_Hold 0,8 giây; WHEN Lunge_Hold kết thúc (1,0 giây kể từ lúc Lunge bắt đầu), THE Game_Logic SHALL kết thúc lần xuất hiện đó của Roaming_Scare với lý do `lunge` và SHALL không tạo Roaming_Scare_Extra.
14. (mới) IF camera có Roaming_Scare thôi là Active_Camera trong Monitor_View (Player chuyển Active_Camera sang camera khác hoặc rời Monitor_View) khi bộ đếm Approach_Phase chưa đạt 2 giây, THEN THE Game SHALL hủy Approach_Phase, đặt bộ đếm Approach_Phase và số Approach_Step đã hoàn tất về 0, đưa Wax_Figure về vị trí đứng xa ban đầu, và nếu lần xuất hiện đó chưa kết thúc thì bắt đầu Approach_Phase mới từ 0 theo tiêu chí 12 khi camera đó lại trở thành Active_Camera trong Monitor_View.
15. (mới) IF thời gian hiển thị của một lần xuất hiện Roaming_Scare đạt Roaming_Scare_Duration (5 giây) trong lúc Approach_Phase không chạy, Lunge chưa bắt đầu và lần xuất hiện đó chưa bị Player báo cáo, THEN THE Game_Logic SHALL kết thúc lần xuất hiện đó ngay trong cùng lần cập nhật, với lý do hết thời gian (khác `lunge`), không bắt đầu Lunge, không phát sự kiện `roam_lunge` và không tạo Roaming_Scare_Extra.
16. (mới) WHEN Player báo cáo lần xuất hiện chính của một Roaming_Scare trước khi Lunge bắt đầu (kể cả trong Approach_Phase), THE Game_Logic SHALL ghi nhận False_Report theo Requirement 7 tiêu chí 6, kết thúc ngay lần xuất hiện chính, đặt camera đó làm Extra_Excluded_Camera, và cho Roaming_Scare_Extra xuất hiện ngay trên một Free_Camera chọn ngẫu nhiên đều trong CAM 1, CAM 2, CAM 3 và CAM 5 trừ Extra_Excluded_Camera (hoặc chuyển sang Pending_Extra theo tiêu chí 23 khi không có Free_Camera hợp lệ); Roaming_Scare_Duration 5 giây của Roaming_Scare_Extra bắt đầu tính từ lúc Roaming_Scare_Extra thực sự xuất hiện, và Roaming_Scare_Extra tuân theo tiêu chí 11 đến 15.
17. (mới) WHEN Player báo cáo Roaming_Scare_Extra trước khi Lunge bắt đầu (kể cả trong Approach_Phase), THE Game_Logic SHALL ghi nhận False_Report theo Requirement 7 tiêu chí 6, kết thúc ngay Roaming_Scare_Extra, và SHALL không tạo thêm lần xuất hiện nào cho Roaming_Scare theo lịch đó.
18. (mới) WHILE một Roaming_Scare (lần chính hoặc Roaming_Scare_Extra) hiển thị trên một camera, THE Game_Logic SHALL không sinh Anomaly trên camera đó theo Requirement 6 tiêu chí 2 và 9.
19. (mới) THE Game_Logic SHALL giữ nguyên Reported_Count khi Roaming_Scare xuất hiện, kết thúc hoặc bị báo cáo, và SHALL không kết thúc Night với kết quả thua do Roaming_Scare.
20. (mới) WHEN Đêm 3 kết thúc, Player bắt đầu lại Đêm 3 hoặc Player rời Night về Start_Screen, THE Game_Logic SHALL xóa trạng thái CAM4_Destroyed, bộ đếm khôi phục CAM 4, mọi Roaming_Scare, Roaming_Scare_Extra, Pending_Extra cùng bộ đếm thử lại của Pending_Extra, và Roaming_Scare đang hoãn.
21. (mới) THE Game_Logic SHALL giữ Quota Đêm 3 bằng 6 bất kể CAM4_Destroyed.
22. WHILE Night hiện tại là Đêm 1 hoặc Đêm 2, THE Game_Logic SHALL không áp dụng luật 15 giây của tiêu chí 1 cho Anomaly CAM 4.
23. (mới) IF Roaming_Scare_Extra được tạo theo tiêu chí 16 mà trong CAM 1, CAM 2, CAM 3 và CAM 5 trừ Extra_Excluded_Camera không có Free_Camera nào, THEN THE Game_Logic SHALL đặt Roaming_Scare_Extra ở trạng thái Pending_Extra và thử lại sau mỗi 3 giây (vẫn loại trừ Extra_Excluded_Camera) cho đến khi có Free_Camera hợp lệ hoặc CAM4_Destroyed kết thúc.
24. (mới) FOR ALL Roaming_Scare theo lịch, THE Game_Logic SHALL tạo tối đa 2 lần xuất hiện (một lần chính và tối đa một Roaming_Scare_Extra), và Roaming_Scare_Extra SHALL xuất hiện trên camera khác Extra_Excluded_Camera.
25. (mới) IF thời gian hiển thị của một lần xuất hiện Roaming_Scare đạt Roaming_Scare_Duration (5 giây) trong lúc Approach_Phase hoặc Lunge của lần xuất hiện đó đang chạy, THEN THE Game_Logic SHALL tiếp tục hiển thị lần xuất hiện đó quá 5 giây cho đến khi Lunge kết thúc theo tiêu chí 13; IF Approach_Phase bị hủy theo tiêu chí 14 khi thời gian hiển thị của lần xuất hiện đó đã đạt hoặc vượt Roaming_Scare_Duration, THEN THE Game_Logic SHALL kết thúc lần xuất hiện đó ngay trong cùng lần cập nhật theo tiêu chí 15, không bắt đầu Lunge và không tạo Roaming_Scare_Extra.
26. (mới) IF Player bấm Report_Button trên bất kỳ camera nào trong khoảng 1,0 giây kể từ lúc Lunge bắt đầu đến khi Lunge_Hold kết thúc, THEN THE Game_Logic SHALL trả kết quả `busy`, giữ nguyên giá trị Paralysis, Reported_Count và trạng thái lần xuất hiện Roaming_Scare đó (Lunge tiếp tục chạy đến hết), và SHALL không ghi nhận False_Report.
27. (mới) WHERE Reduced_Flash_Mode được bật, THE Camera_System SHALL chớp tắt đèn của Approach_Phase với chênh lệch độ sáng giữa trạng thái đèn sáng và đèn tắt bằng 0,5 lần chênh lệch đó khi Reduced_Flash_Mode tắt, và với tối đa 3 lần đèn tắt rồi sáng lại trong bất kỳ khoảng 1 giây liên tục nào.

### Requirement 16: Tạo hình khuôn mặt tượng sáp

**User Story:** Là Player, tôi muốn các tượng sáp có khuôn mặt ghê rợn nhất quán, để mỗi lần thấy chúng đều sởn gai ốc.

#### Acceptance Criteria

1. (mới) THE Game SHALL vẽ khuôn mặt Wax_Figure của Anomaly CAM 2, Roaming_Scare và cảnh quay đầu ở Requirement 15 tiêu chí 1 theo Wax_Face_Style.
2. (mới) THE Game SHALL hiển thị khuôn mặt Wax_Figure ở thang xám khớp với CCTV_Filter khi xuất hiện trên Camera_Feed.
3. (mới) THE Game SHALL giữ nguyên tạo hình hiện có của Wax_Figure cao ngoằng ở CAM 5; tạo hình các Wax_Figure ở CAM 4 (kể cả Axe_Figure được (mới) dựng lại bằng sáp với tạo hình theo Rough_Carved_Style) theo Requirement 12. (Thay cho yêu cầu cũ giữ nguyên toàn bộ mô hình Wax_Figure ở CAM 4.)
4. (mới) WHEN các Wax_Figure của CAM 4 quay đầu theo Requirement 15 tiêu chí 1, THE Camera_System SHALL thay mặt tạc của từng Wax_Figure (Axe_Figure, 5 CAM4_Statue_Type với người cưỡi của Equestrian_Statue, và 2 Victorian_Wax_Figure) bằng khuôn mặt theo Wax_Face_Style nhìn thẳng vào ống kính CAM 4, và giữ khuôn mặt Wax_Face_Style đó đến hết cảnh quay đầu và phá hủy ở Requirement 15 tiêu chí 2; (mới) con ngựa của Equestrian_Statue không đổi sang Wax_Face_Style.
5. (mới) WHEN CAM 4 được khôi phục theo Requirement 15 tiêu chí 6, THE Camera_System SHALL hiển thị lại mặt tạc ban đầu của từng Wax_Figure của CAM 4, đưa đầu của mọi Wax_Figure (kể cả đầu ngựa của Equestrian_Statue) về hướng ban đầu và tắt mọi Glowing_Eyes.
6. (mới) WHILE cảnh quay đầu ở Requirement 15 tiêu chí 1 và 2 không chạy, THE Camera_System SHALL hiển thị mặt của mỗi Wax_Figure của CAM 4 là mặt tạc theo tạo hình của loại tượng đó (Rough_Carved_Style cho Axe_Figure, Realistic_Human_Form cho 5 CAM4_Statue_Type, mô hình hiện có cho 2 Victorian_Wax_Figure) (mới) và không hiển thị Glowing_Eyes trên bất kỳ Wax_Figure nào hay trên con ngựa của Equestrian_Statue.
7. (mới) WHEN các Wax_Figure của CAM 4 bắt đầu quay đầu theo Requirement 15 tiêu chí 1, THE Camera_System SHALL hiển thị Glowing_Eyes ở vị trí hai mắt trên khuôn mặt Wax_Face_Style của từng Wax_Figure và ở vị trí hai mắt của con ngựa thuộc Equestrian_Statue, tăng độ sáng của Glowing_Eyes từ 0 lên mức tối đa trong cùng khoảng thời gian đầu quay, và giữ Glowing_Eyes ở mức tối đa đến hết cảnh quay đầu và phá hủy ở Requirement 15 tiêu chí 2.
8. (mới) THE Camera_System SHALL hiển thị Glowing_Eyes ở mức tối đa là vùng sáng hơn mọi điểm khác trên khuôn mặt hoặc đầu ngựa chứa Glowing_Eyes đó, phân biệt được bằng mắt trên Main_Feed ở Default_View sau CCTV_Filter (thang xám) ở mọi Glowing_Eyes không bị Wax_Figure khác che khuất.
9. (mới) WHERE Reduced_Flash_Mode được bật, THE Camera_System SHALL giữ độ sáng Glowing_Eyes tăng đều không dao động trong lúc đầu quay và đứng yên ở mức tối đa sau đó, không nhấp nháy.

### Requirement 17: Các kết thúc

**User Story:** Là Player, tôi muốn mỗi cách thua hoặc thắng có một kết thúc riêng, để kết quả của mình có ý nghĩa.

#### Acceptance Criteria

1. WHEN Đêm 1 hoặc Đêm 2 kết thúc với kết quả thua, THE Game SHALL phát Jumpscare và hoạt cảnh Bad_Ending_1 dài 2,6 giây gồm nhiễu sóng, một khuôn mặt lao to dần vào màn hình và viền đỏ, rồi hiển thị Ending_Screen với tiêu đề nhiễu "I caught you".
2. WHEN Đêm 3 kết thúc với kết quả thua vì bất kỳ lý do nào khác ngoài Requirement 14 tiêu chí 6, THE Game SHALL phát hoạt cảnh Bad_Ending_2 dài 9 giây: tượng sáp tiến lại sau lưng Minh trong phòng bảo vệ, Jumpscare kèm âm thanh lớn, chớp trắng, rồi cảnh Minh đã hóa thành người sáp ngồi trên ghế; sau đó hiển thị Ending_Screen "BAD ENDING".
3. WHEN Đêm 3 kết thúc với kết quả thắng, THE Game SHALL phát hoạt cảnh Good_Ending dài 9 giây: trời chuyển từ đêm sang bình minh, bảo tàng lùi xa, taxi chở Minh cùng túi tiền chạy đi; sau đó hiển thị Ending_Screen "GOOD ENDING".
4. WHEN Ending_Screen của Bad_Ending_1 hoặc Bad_Ending_2 hiển thị, THE Ending_Screen SHALL có nút "THỬ LẠI ĐÊM N" (N là Night vừa thua) và nút "VỀ MÀN HÌNH CHÍNH".
5. WHEN Player bấm "THỬ LẠI ĐÊM N", THE Game SHALL hiển thị Night_Intro_Screen của Night N với Brain_Charges giữ nguyên giá trị lúc thua.
6. WHEN Ending_Screen của Good_Ending hiển thị, THE Ending_Screen SHALL có nút "CHƠI LẠI TỪ ĐÊM 1" (bắt đầu game mới theo Requirement 8 tiêu chí 1) và nút "VỀ MÀN HÌNH CHÍNH".
7. (mới) WHEN Đêm 3 kết thúc với kết quả thua theo Requirement 14 tiêu chí 6, THE Game SHALL phát hoạt cảnh Bad_Ending_3 "Bức chân dung mới" (mới) dài 9 giây: Painting_Woman kéo Minh vào khung tranh, rồi cảnh cuối là Camera_Feed CAM 3 (tông xám CCTV) cho thấy một bức chân dung mới trên tường vẽ Minh mặc trang phục thời Victoria với đôi mắt trắng dã, kèm dòng chữ "Một gương mặt mới cho bộ sưu tập."
8. (mới) WHEN hoạt cảnh Bad_Ending_3 kết thúc, THE Game SHALL hiển thị Ending_Screen với tiêu đề "BAD ENDING 3", nút "THỬ LẠI ĐÊM 3" (hành vi theo tiêu chí 5) và nút "VỀ MÀN HÌNH CHÍNH".

### Requirement 18: Hiệu ứng hình ảnh

**User Story:** Là Player, tôi muốn hình ảnh mang phong cách CRT và camera an ninh cũ, để không khí kinh dị chân thực hơn.

#### Acceptance Criteria

1. WHILE Game hiển thị Room_View, Rear_View hoặc Monitor_View, THE Game SHALL áp dụng CRT_Effect lên toàn khung hình, gồm độ cong viền, scanline ngang, lệch màu, nhiễu hạt và vignette; (mới) ở Monitor_View, cường độ CRT_Effect trên vùng Main_Feed theo Requirement 21 tiêu chí 8.
2. THE Game SHALL dùng tông đỏ u tối (#8B0000), đen (#0A0A0A) và xanh rêu (#2E4033) cho giao diện và ánh sáng nhấn.
3. WHEN Active_Camera thay đổi hoặc False_Report xảy ra, THE Game SHALL tăng cường độ nhiễu và rung khung hình rồi giảm dần về mức nền.
4. WHEN False_Report xảy ra, THE Game SHALL phủ ánh đỏ lên khung hình rồi giảm dần.
5. WHILE Night đang diễn ra, THE Game SHALL phát Lightning_Effect theo khoảng ngẫu nhiên từ 14 đến 40 giây, lần đầu sau 8 đến 18 giây kể từ khi Night bắt đầu.
6. (mới) WHERE Reduced_Flash_Mode được bật, THE Game SHALL giảm độ sáng tăng thêm của mỗi lần Lightning_Effect, ánh đỏ False_Report và chớp trắng trong Bad_Ending_2 xuống tối đa 50% so với khi tắt, và giới hạn mọi hiệu ứng nhấp nháy toàn màn hình ở tối đa 3 lần mỗi giây.

### Requirement 19: Âm thanh

**User Story:** Là Player, tôi muốn âm thanh tạo cảm giác căng thẳng và phản hồi rõ cho mỗi thao tác, để biết chuyện gì vừa xảy ra mà không cần nhìn.

#### Acceptance Criteria

1. WHILE Audio_System đã khởi tạo, THE Audio_System SHALL phát liên tục âm nền gồm tiếng ù trầm và tiếng rè CRT.
2. THE Audio_System SHALL phát âm thanh riêng cho: click giao diện, chuyển camera, báo cáo đúng, False_Report, bật Fly_Brain, Brain_Alert, quay đầu, sấm, Jumpscare và thắng.
3. WHEN Lightning_Effect xảy ra, THE Audio_System SHALL phát tiếng sấm sau chớp sáng từ 0,7 đến 1,7 giây.
4. (mới) THE Settings_Menu SHALL cho phép Player chỉnh âm lượng tổng trong khoảng 0 đến 100, mặc định 70, và THE Audio_System SHALL áp dụng giá trị mới trong vòng 100 mili giây.
5. IF Audio_System chưa khởi tạo hoặc trình duyệt không hỗ trợ WebAudio, THEN THE Audio_System SHALL bỏ qua yêu cầu phát âm thanh mà không làm dừng Game.

### Requirement 20: Tạm dừng

**User Story:** Là Player, tôi muốn tạm dừng game khi cần, để không bị mất thời gian của đêm trực.

#### Acceptance Criteria

1. (mới) WHEN Player nhấn phím P trong lúc Night đang diễn ra và không có Jumpscare nào đang phát, THE Game SHALL dừng Night_Timer, mọi Anomaly_Age, Paralysis, lượt sinh Anomaly, bộ đếm khôi phục CAM 4, bộ đếm sinh, bộ đếm thử lại 3 giây, thời gian hiển thị Roaming_Scare (mới: kể cả Roaming_Scare_Extra, bộ đếm thử lại 3 giây của Pending_Extra, Approach_Phase và Lunge) và hoạt cảnh, rồi hiển thị Pause_Menu gồm "Tiếp tục", "Cài đặt", "Về màn hình chính".
2. (mới) WHILE Pause_Menu đang hiển thị, THE Game SHALL bỏ qua mọi thao tác gameplay và chỉ phản hồi thao tác trên Pause_Menu và phím P.
3. (mới) WHEN Player chọn "Tiếp tục" hoặc nhấn phím P khi Pause_Menu đang hiển thị, THE Game SHALL đóng Pause_Menu và tiếp tục mọi bộ đếm từ đúng giá trị lúc tạm dừng, sai lệch không quá 100 mili giây.
4. (mới) WHEN Player chọn "Cài đặt" trong Pause_Menu, THE Game SHALL mở Settings_Menu và giữ trạng thái tạm dừng cho đến khi Player đóng Settings_Menu.
5. (mới) WHEN Player chọn "Về màn hình chính" trong Pause_Menu, THE Game SHALL hủy Night hiện tại và hiển thị Start_Screen.
6. (mới) IF tab trình duyệt bị ẩn trong lúc Night đang diễn ra và không có Jumpscare nào đang phát, THEN THE Game SHALL tự động tạm dừng như khi Player nhấn phím P.
7. THE Game SHALL giữ phím Esc cho thao tác đóng Zoom_Modal và rời Monitor_View theo Requirement 3 và Requirement 4.

### Requirement 21: Hiệu năng và tương thích

**User Story:** Là Player, tôi muốn game chạy mượt, để jumpscare và các luật tính giờ chính xác.

#### Acceptance Criteria

1. WHILE Night đang diễn ra, THE Game SHALL duy trì trung bình tối thiểu 30 khung hình mỗi giây trên bản ổn định mới nhất của Chrome, Edge hoặc Firefox chạy trên máy desktop có GPU tích hợp.
2. THE Game SHALL giới hạn bước thời gian của mỗi khung hình ở tối đa 0,1 giây khi cập nhật Game_Logic.
3. IF trình duyệt không tạo được WebGL renderer, THEN THE Game SHALL thay trang bằng thông báo tiếng Việt rằng game cần WebGL và nên dùng Chrome, Edge hoặc Firefox bản mới.
4. IF một file ảnh hoặc mô hình 3D thay thế trong `public/assets` không tải được, THEN THE Game SHALL dùng hình hoặc mô hình dựng bằng code tương ứng và tiếp tục chạy.
5. THE Game SHALL co giãn khung hình 1280×720 theo kích thước cửa sổ và giữ nguyên tỉ lệ 16:9.
6. (mới) THE Game SHALL tạo WebGL renderer có bật antialias.
7. (mới) THE Game SHALL dùng texture có cạnh dài từ 512 đến 1024 px cho các bức tranh CAM 3 và khuôn mặt Wax_Face_Style (gồm mặt phủ khung trong Lunge_Hold), bật mipmap và anisotropic filtering ở mức tối đa trình duyệt hỗ trợ, giới hạn ở giá trị do design quyết định.
8. (mới) WHILE Game ở Monitor_View, THE Game SHALL áp dụng lên vùng Main_Feed CRT_Effect với lệch màu, nhiễu hạt, độ cong và rung nền thấp hơn bản hiện tại, đồng thời vẫn giữ scanline, vignette, CCTV_Filter, lớp chữ tên camera, Game_Clock và chấm REC để Main_Feed vẫn giống camera an ninh; mức giảm cụ thể do design quyết định. Mức tăng tạm thời của nhiễu và rung theo Requirement 18 tiêu chí 3 và Static_Effect của Lunge theo Requirement 15 tiêu chí 13 giữ nguyên.
9. (mới) THE Camera_System SHALL giảm mật độ sương mù của các cảnh camera và chỉnh tương phản của CCTV_Filter so với bản hiện tại, sao cho các chi tiết theo Requirement 9 tiêu chí 1, Requirement 10 tiêu chí 1 và Requirement 11 tiêu chí 6 nhìn thấy được trên Main_Feed ở Default_View, trong khi Requirement 10 tiêu chí 2 (càng xa càng tối) vẫn đạt.

### Requirement 22: Kiểm thử luật chơi

**User Story:** Là nhà phát triển, tôi muốn luật chơi được kiểm thử tự động, để các thay đổi về thời lượng và luật Đêm 3 không làm hỏng hành vi cũ.

#### Acceptance Criteria

1. THE Game_Logic SHALL chạy được trong Node mà không cần DOM hoặc WebGL, và nhận hàm sinh số ngẫu nhiên qua tham số khởi tạo.
2. THE Game_Logic SHALL có test tự động cho: Night_Duration và Quota theo từng Night, ánh xạ Game_Clock, Visibility, Max_Concurrent, False_Report và Paralysis, bất biến Brain_Charges ở Requirement 8 tiêu chí 10 (gồm Fly_Brain bị mất do CAM4_Destroyed và (mới) Fly_Brain bị mất khi Night kết thúc: thắng, thua, thử lại hoặc về Start_Screen), (mới) bấm Brain_Button trên camera đang gắn Fly_Brain giữ nguyên Fly_Brain và Brain_Charges theo Requirement 8 tiêu chí 3, luật 10 giây CAM 5, luật 20 giây CAM 3 và luật 15 giây CAM 4.
3. (mới) THE Game_Logic SHALL có test tự động cho: điều kiện kích hoạt Bad_Ending_3 (khoản trừ 15 giây đưa Night_Timer về 0 dẫn đến Bad_Ending_3; hết giờ thông thường ở Đêm 3 dẫn đến Bad_Ending_2), CAM 4 tự khôi phục sau 60 giây và bộ đếm này dừng khi tạm dừng, CAM 4 bị phá hủy lần nữa sau khi khôi phục, khoảng sinh 10 đến 20 giây và thời lượng 5 giây của Roaming_Scare, Approach_Phase 2 giây trên Active_Camera (hủy, về vị trí xa và đếm lại khi rời camera), Lunge tổng 1,0 giây (Lunge_Hit 0,2 giây, Lunge_Hold 0,8 giây) với báo cáo trả `busy`, lần xuất hiện không bị cắt bởi Roaming_Scare_Duration khi Approach_Phase hoặc Lunge đang chạy, False_Report khi báo cáo Roaming_Scare, đúng một Roaming_Scare_Extra sau khi báo cáo lần xuất hiện chính và không có lần thêm nào sau khi báo cáo Roaming_Scare_Extra (tối đa 2 lần xuất hiện cho mỗi Roaming_Scare theo lịch), Roaming_Scare_Extra xuất hiện trên camera khác camera vừa bị báo cáo, Roaming_Scare_Extra chuyển sang Pending_Extra và thử lại sau mỗi 3 giây khi không có Free_Camera hợp lệ (Roaming_Scare_Duration tính từ lúc thực sự xuất hiện; Pending_Extra bị hủy khi CAM 4 khôi phục), Roaming_Scare theo lịch bị hoãn khi có Pending_Extra hoặc Roaming_Scare_Extra đang hiển thị, Roaming_Scare không bao giờ cùng tồn tại với Anomaly trên cùng camera, Anomaly mới tránh camera đang có Roaming_Scare (hoãn 3 giây khi không có Free_Camera), Roaming_Scare hoãn 3 giây khi CAM 1, 2, 3, 5 đều có Anomaly, Roaming_Scare kết thúc khi CAM 4 khôi phục, và Fly_Brain bỏ qua Roaming_Scare.

### Requirement 23: Ghi nhận lỗi trong quá trình phát triển

**User Story:** Là nhà phát triển, tôi muốn lỗi phát hiện trong quá trình phát triển được ghi vào một file bugfix, để theo dõi và sửa lỗi có hệ thống.

#### Acceptance Criteria

1. THE Bug_Log SHALL là file Markdown duy nhất tại `.kiro/bugfix-spec/bugfix.md`, có phần tiêu đề mô tả định dạng mục lỗi.
2. WHEN Dev_Workflow phát hiện test thất bại, lỗi build hoặc lỗi runtime trong debug mode, THE Dev_Workflow SHALL thêm một mục mới vào cuối Bug_Log mà không sửa hay xóa mục đã có.
3. THE Bug_Log SHALL lưu mỗi mục với: mã lỗi `BUG-NNN` tăng dần không tái sử dụng, ngày phát hiện YYYY-MM-DD, thành phần liên quan, mô tả, bước tái hiện, mức độ (Critical, High, Medium, Low) và trạng thái (Open, Fixed, Won't Fix; mặc định Open).
4. WHEN một lỗi được sửa và test hoặc build liên quan chạy thành công, THE Dev_Workflow SHALL đổi trạng thái mục tương ứng thành Fixed, thêm ngày sửa và mô tả cách sửa.
5. IF một lỗi mới trùng loại, thành phần và thông điệp với một mục đang Open, THEN THE Dev_Workflow SHALL ghi thêm ngày tái xuất hiện vào mục đó thay vì tạo mục mới.
6. IF Bug_Log không ghi được, THEN THE Dev_Workflow SHALL báo cho nhà phát triển kèm nội dung mục lỗi chưa ghi và không tạo Bug_Log ở đường dẫn khác.

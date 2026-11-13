# Requirements Document

Ca Trực Đêm Kinh Hoàng (night-shift-horror)

## Introduction

"Ca Trực Đêm Kinh Hoàng" là một game kinh dị tương tác ngắn (khoảng 3 đến 4 phút) cho dịp Halloween, thể loại Psychological Horror / Techno-Horror / Jumpscare. Bối cảnh là đêm Halloween 31/10, ngoài trời đang có giông bão. Người chơi vào vai Minh, bảo vệ ca đêm tại Bảo tàng Lịch sử & Công nghệ, ngồi trong phòng điều khiển với 5 màn hình CRT. Bảo tàng đang chuẩn bị một triển lãm Halloween về Frankenstein và "khoa học hồi sinh", vì vậy các ma-nơ-canh trong bảo tàng là những Creature kiểu Frankenstein được ráp từ nhiều bộ phận. Kẻ đứng sau mọi chuyện là người sáng lập bảo tàng, chỉ được biết qua biệt danh Incognito và không bao giờ lộ mặt. Công nghệ Bio-scanning của bảo tàng thuộc dự án "The Matrix in the Fly".

Người chơi đọc manh mối trong phòng và chuyển giữa 5 camera an ninh. Mỗi hành động của người chơi mở khóa sự kiện kinh dị tiếp theo, dẫn đến cao trào ở CAM 5. Trên bàn của Minh có một lọ thủy tinh chứa bộ não ruồi ("Mẫu vật số 0", thành công hồi sinh đầu tiên của Incognito). Người chơi có thể kích hoạt bộ não ruồi trong thời gian ngắn để phát hiện sự kiện và nhìn thấy nội dung viết bằng mực UV. Game có hai kết thúc:

- Kết thúc thường: Creature tấn công Minh, rồi Minh tỉnh dậy dưới dạng một Creature trong phòng thí nghiệm hồi sinh ở CAM 4, trên cổ tay có đường khâu và thẻ "Mẫu vật #47".
- Kết thúc ẩn ("chiến thắng một nửa"): người chơi thu thập 4 mảnh mã bằng bộ não ruồi, nhập đúng mã tắt trên bàn điều khiển, né Creature bám trên trần và thoát khỏi phòng bảo vệ rồi ra khỏi triển lãm. Phần kết vẫn để lại dấu hiệu Minh chưa thoát hẳn ("Mẫu vật #47 – Chưa hoàn tất").

Kịch bản do người dùng cung cấp là nguồn sự thật (source of truth) cho nội dung truyện; lớp chủ đề Halloween/Frankenstein được phủ lên kịch bản đó mà không đổi thứ tự camera, ma-nơ-canh và trình tự truyện. Tài liệu này mô tả cách người chơi điều khiển tiến trình, nhịp độ, hiệu ứng hình ảnh/âm thanh, jumpscare, khả năng bộ não ruồi, hai phần kết và UX cơ bản. Nền tảng mục tiêu: trình duyệt web desktop, xây dựng bằng HTML5 + Three.js (WebGL). Chi tiết kiến trúc sẽ được chốt ở giai đoạn thiết kế.

Bản quyền: Game lấy cảm hứng từ tiểu thuyết Frankenstein (Mary Shelley, 1818, thuộc phạm vi công cộng) và không sao chép tạo hình quái vật của phim Universal năm 1931. Game lấy cảm hứng từ dự án FlyWire (flywire.ai); công ty và dự án "The Matrix in the Fly" trong game là hư cấu.

Phạm vi: một game quy mô game jam, một màn chơi tuyến tính có một nhánh rẽ ở cao trào CAM 5, hai kết thúc (một kết thúc thường và một kết thúc ẩn), không có lưu tiến trình giữa các phiên chơi. Bộ đếm số kết thúc đã đạt chỉ tồn tại trong phiên trang hiện tại.

## Glossary

- **Game**: Toàn bộ ứng dụng "Ca Trực Đêm Kinh Hoàng".
- **Player**: Người chơi thật, điều khiển nhân vật Minh.
- **Minh**: Nhân vật chính, góc nhìn thứ nhất của Player.
- **Incognito**: Người sáng lập bảo tàng, kẻ phản diện, chỉ được biết qua biệt danh và không bao giờ lộ mặt.
- **Creature**: Ma-nơ-canh kiểu Frankenstein của triển lãm Halloween, được ráp từ nhiều bộ phận, có đường khâu ở cổ và các khớp, điện cực ở hai thái dương, da bầm đen và tím lỗ chỗ nhiều lỗ to nhỏ khác nhau, máu màu đỏ.
- **Control_Room**: Phòng điều khiển (phòng bảo vệ, HUB chính), nơi Player ở trong suốt phần chơi trước Twist_Sequence hoặc Escape_Sequence.
- **CRT_Console**: Bàn điều khiển trung tâm gồm 5 màn hình CRT trong Control_Room.
- **Camera_System**: Hệ thống quản lý 5 camera an ninh (CAM 1 đến CAM 5) và việc chuyển kênh hiển thị trên CRT_Console.
- **Active_Camera**: Camera đang được hiển thị ở màn hình chính của CRT_Console.
- **Camera_Feed**: Hình ảnh hiển thị của một camera, gồm trạng thái bình thường (Idle_Feed) và trạng thái có sự kiện (Event_Feed).
- **Interactable**: Vật thể trong Control_Room mà Player có thể tương tác: Logbook, News_Board, Staff_Photo và 4 Serum_Vial.
- **Logbook**: Cuốn sổ trực ban cũ của người bảo vệ tiền nhiệm, có các đoạn viết bằng mực UV.
- **UV_Passage**: Đoạn chữ viết bằng mực UV trong Logbook, chỉ nhìn thấy được khi Fly_Brain đang kích hoạt.
- **News_Board**: Bảng ghi chú sự kiện chứa mảnh báo cũ về các vụ mất tích liên quan công nghệ Bio-scanning của dự án "The Matrix in the Fly".
- **Staff_Photo**: Bức ảnh tập thể nhân viên qua các năm treo trên tường.
- **Fly_Brain**: Bộ não ruồi "Mẫu vật số 0" trong lọ thủy tinh trên bàn của Minh; khi được kích hoạt bằng phím F, Fly_Brain hoạt động đúng 10 giây và giúp Player phát hiện sự kiện, nhìn thấy nội dung mực UV và Code_Fragment.
- **Mana_Bar**: Mức năng lượng của Fly_Brain, từ 0% đến 100%, hiển thị dưới dạng lọ thủy tinh chứa bộ não ruồi ngâm trong dung dịch.
- **Serum_Vial**: Lọ huyết thanh giấu trong Control_Room; Player nhặt lọ để tăng Vial_Counter và tiêm bằng phím R để nạp Mana_Bar về 100%.
- **Vial_Counter**: Số Serum_Vial Player đang giữ, hiển thị cạnh Mana_Bar.
- **Compound_Eye_Effect**: Hiệu ứng hình ảnh mắt kép của Fly_Brain: lưới ô lục giác phủ lên khung hình, giảm độ bão hòa và phủ sắc tím.
- **Code_Fragment**: Một chữ số của mã tắt, gắn trên một Creature hoặc vật thể ở CAM 1 đến CAM 4, chỉ nhìn thấy được khi Fly_Brain đang kích hoạt trong lúc sự kiện của camera đó diễn ra.
- **Code_Notebook**: Ô ghi chú nhỏ trên HUD hiển thị 4 vị trí chữ số theo thứ tự CAM 1 đến CAM 4 và các Code_Fragment đã thu thập.
- **Shutdown_Code**: Mã 4 chữ số gồm 4 Code_Fragment theo thứ tự CAM 1, CAM 2, CAM 3, CAM 4, cố định theo từng bản build.
- **Keypad**: Bàn phím số trên CRT_Console, mở được trong Stage_CAM5 trước khi hành động "Quay lại" diễn ra, dùng để nhập Shutdown_Code.
- **Tesla_Generator**: Máy phát Tesla của phòng thí nghiệm hồi sinh ở CAM 4; ngừng hoạt động khi Player nhập đúng Shutdown_Code.
- **Dodge_Window**: Khoảng thời gian 1,5 giây ở chế độ chậm sau khi Creature trên trần lộ diện, trong đó Player phải nhấn phím Space để né.
- **Story_Director**: Thành phần điều phối tiến trình truyện, quản lý các Story_Stage và điều kiện chuyển stage.
- **Story_Stage**: Một giai đoạn của truyện. Thứ tự cố định: Intro, Stage_CAM1, Stage_CAM2, Stage_CAM3, Stage_CAM4, Stage_CAM5, sau đó rẽ sang đúng một trong hai nhánh: Twist rồi End (kết thúc thường), hoặc Escape rồi End (kết thúc ẩn).
- **Trigger_Condition**: Điều kiện mà Player phải thỏa để Story_Director chuyển sang Story_Stage kế tiếp.
- **Hint_System**: Thành phần đưa gợi ý hình ảnh/âm thanh khi Player không tiến triển trong một khoảng thời gian.
- **Fallback_Timer**: Bộ đếm thời gian buộc Story_Director tự chuyển stage khi Player không thỏa Trigger_Condition, nhằm giữ tổng thời lượng.
- **Subtitle_System**: Thành phần hiển thị phụ đề tiếng Việt cho lời thoại, độc thoại nội tâm của Minh và giọng loa nội bộ.
- **CRT_Effect**: Hiệu ứng hình ảnh mô phỏng màn hình CRT: scanline, độ cong màn hình, nhấp nháy, nhiễu.
- **Static_Effect**: Hiệu ứng nhiễu sóng (noise & static) cả hình lẫn tiếng.
- **Lightning_Effect**: Hiệu ứng tia chớp của cơn giông bên ngoài, gồm chớp sáng và tiếng sấm.
- **Alarm_Light**: Đèn báo động đỏ trong Control_Room.
- **Audio_System**: Thành phần phát nhạc nền, âm thanh môi trường, hiệu ứng và giọng nói.
- **Jumpscare_Sequence**: Chuỗi sự kiện cao trào ở Stage_CAM5 khi Creature tấn công Minh.
- **Twist_Sequence**: Chuỗi kết thúc thường sau Jumpscare_Sequence, khi Minh tỉnh dậy dưới dạng Creature trong phòng CAM 4.
- **Escape_Sequence**: Chuỗi sự kiện của Story_Stage Escape, khi Minh chạy ra khỏi cửa phòng bảo vệ rồi ra khỏi triển lãm sau khi né thành công.
- **Hidden_Ending_Sequence**: Chuỗi kết thúc ẩn sau Escape_Sequence, lúc bình minh ngày 1/11 tại cổng bảo tàng.
- **Ending_Counter**: Bộ đếm số kết thúc khác nhau Player đã đạt trong phiên trang hiện tại, hiển thị dạng "Kết thúc: X/2".
- **Start_Screen**: Màn hình tiêu đề khi mở Game.
- **Content_Warning_Screen**: Màn hình cảnh báo nội dung hiển thị trước Start_Screen.
- **End_Screen**: Màn hình sau Twist_Sequence hoặc Hidden_Ending_Sequence, cho phép chơi lại hoặc về màn hình chính.
- **Settings_Menu**: Menu cài đặt âm lượng và chế độ giảm nhấp nháy.
- **Reduced_Flash_Mode**: Tùy chọn giới hạn tần suất và độ tương phản của hiệu ứng nhấp nháy.
- **Bug_Log**: File `bugfix.md` trong repo dùng để ghi lại các lỗi phát hiện trong quá trình phát triển.
- **Dev_Workflow**: Quy trình phát triển tự động (hook của Kiro hoặc script) phát hiện lỗi và ghi vào Bug_Log.

## Requirements

### Requirement 1: Màn hình bắt đầu và cảnh báo nội dung

**User Story:** Là Player, tôi muốn được cảnh báo về nội dung trước khi chơi, để tôi tự quyết định có chơi hay không và chọn chế độ phù hợp.

#### Acceptance Criteria

1. WHEN Game khởi động trong trình duyệt, THE Game SHALL hiển thị Content_Warning_Screen trong vòng 3 giây kể từ khi trang tải xong, trước khi hiển thị Start_Screen hoặc bất kỳ cảnh 3D nào.
2. THE Content_Warning_Screen SHALL liệt kê bằng văn bản tiếng Việt đủ 6 nội dung: jumpscare, ánh sáng nhấp nháy, tia chớp, âm thanh lớn đột ngột, bạo lực ngụ ý, và hình ảnh lỗ chỗ có thể gây khó chịu (trypophobia).
3. THE Content_Warning_Screen SHALL cung cấp một công tắc bật/tắt Reduced_Flash_Mode, mặc định ở trạng thái tắt, và một nút xác nhận để tiếp tục.
4. WHILE Content_Warning_Screen đang hiển thị, THE Game SHALL không phát âm thanh, không hiển thị hiệu ứng nhấp nháy và không chuyển sang Start_Screen cho đến khi Player nhấn nút xác nhận.
5. WHEN Player nhấn nút xác nhận trên Content_Warning_Screen, THE Game SHALL áp dụng trạng thái Reduced_Flash_Mode Player đã chọn cho toàn bộ phiên chơi, và Settings_Menu SHALL hiển thị cùng trạng thái đó.
6. WHEN Player nhấn nút xác nhận trên Content_Warning_Screen, THE Game SHALL hiển thị Start_Screen trong vòng 1 giây, gồm tiêu đề "Ca Trực Đêm Kinh Hoàng", nút "Bắt đầu", nút "Cài đặt" và dòng văn bản khuyến nghị đeo tai nghe.
7. WHEN Player chọn "Bắt đầu" trên Start_Screen, THE Story_Director SHALL bắt đầu Story_Stage Intro trong vòng 2 giây.
8. WHEN Player nhấn nút xác nhận trên Content_Warning_Screen, THE Audio_System SHALL khởi tạo audio context của trình duyệt bằng chính thao tác nhấn đó và bắt đầu phát âm thanh nền của Start_Screen trong vòng 1 giây.
9. IF Audio_System không khởi tạo được audio context (trình duyệt chặn hoặc không hỗ trợ), THEN THE Game SHALL vẫn hiển thị Start_Screen, hiển thị thông báo rằng âm thanh không khả dụng, và cho phép Player bắt đầu chơi mà không có âm thanh.

### Requirement 2: Phòng điều khiển và điều khiển góc nhìn

**User Story:** Là Player, tôi muốn quan sát phòng điều khiển từ góc nhìn của Minh, để cảm nhận không khí ngột ngạt và tìm manh mối.

#### Acceptance Criteria

1. WHILE Story_Stage nằm trong khoảng từ Intro đến Stage_CAM5 (bao gồm cả hai đầu), THE Game SHALL hiển thị Control_Room ở góc nhìn thứ nhất của Minh, với vị trí camera cố định tại chỗ ngồi trước CRT_Console và hướng nhìn mặc định là chính diện CRT_Console khi bắt đầu Intro.
2. WHILE Story_Stage nằm trong khoảng từ Intro đến Stage_CAM5, THE Game SHALL cho phép Player xoay góc nhìn theo phương ngang trong phạm vi tối đa 75 độ sang trái và 75 độ sang phải so với hướng chính diện CRT_Console, sao cho CRT_Console, Logbook, News_Board, Staff_Photo và cả 4 vị trí Serum_Vial đều có thể nằm trọn trong khung hình tại ít nhất một góc xoay trong phạm vi này.
3. IF Player cố xoay góc nhìn vượt quá giới hạn 75 độ ở một bên, THEN THE Game SHALL giữ góc nhìn tại giới hạn đó mà không xoay thêm và không thay đổi góc nhìn theo phương dọc.
4. WHEN con trỏ hoặc tâm nhìn của Player di chuyển vào một Interactable, THE Game SHALL làm nổi bật Interactable đó và hiển thị tên tương tác của nó trong vòng 100 mili giây, với tối đa một Interactable được làm nổi bật tại một thời điểm.
5. WHEN con trỏ hoặc tâm nhìn của Player rời khỏi Interactable đang được làm nổi bật, THE Game SHALL gỡ bỏ hiệu ứng nổi bật và ẩn tên tương tác trong vòng 100 mili giây.
6. THE Game SHALL dùng nhóm màu xám và tối u ám (gồm đen cho bóng đổ) làm màu chủ đạo và đỏ đậm làm màu nhấn cho Control_Room, mọi Camera_Feed và giao diện, sao cho trong mọi khung hình chơi khi Alarm_Light không hoạt động: ít nhất 70% số pixel có độ bão hòa không quá 20% (nhóm xám/đen), và mọi pixel có độ bão hòa trên 20% có sắc độ trong dải đỏ (345° đến 15°), ngoại trừ pixel thuộc da Creature, lớp phủ Compound_Eye_Effect hoặc nội dung mực UV, được phép có sắc độ tím (260° đến 320°).
7. WHILE Story_Stage nằm trong khoảng từ Intro đến Stage_CAM5, THE Game SHALL xoay góc nhìn theo phương ngang tương ứng với chuyển động ngang của chuột, và tương ứng với phím A/D hoặc phím mũi tên trái/phải với tốc độ cố định 90 độ mỗi giây trong lúc giữ phím.
8. WHEN Player nhấn chuột trái hoặc phím E trong lúc một Interactable đang được làm nổi bật, THE Game SHALL kích hoạt hành động tương tác của Interactable đó.
9. IF Player nhấn chuột trái hoặc phím E trong lúc không có Interactable nào được làm nổi bật, THEN THE Game SHALL bỏ qua thao tác đó và giữ nguyên Story_Stage cũng như góc nhìn hiện tại.
10. THE Game SHALL hiển thị mọi Creature với da bầm đen và tím, máu màu đỏ, và không có pixel nào thuộc Creature có sắc độ xanh lá (75° đến 165°) với độ bão hòa trên 20%.

### Requirement 3: Tương tác với manh mối

**User Story:** Là Player, tôi muốn đọc sổ trực ban, bảng tin và xem ảnh tập thể, để hiểu chuyện gì đã xảy ra với người bảo vệ trước.

#### Acceptance Criteria

1. WHEN Player tương tác với Logbook, THE Game SHALL mở chế độ xem cận cảnh trong vòng 0,5 giây và hiển thị từ 3 đến 5 trang nhật ký theo thứ tự thời gian, có thao tác chuyển sang trang trước và trang sau. Nét chữ của mỗi trang phải nguệch ngoạc hơn trang ngay trước nó, từ nắn nót ở trang đầu đến nguệch ngoạc ở trang cuối, và trang cuối có dòng "Đừng nhìn quá lâu vào CAM 4… Chúng biết tao đang nhìn."
2. WHEN Player tương tác với News_Board, THE Game SHALL mở chế độ xem cận cảnh trong vòng 0,5 giây và hiển thị từ 1 đến 3 mảnh báo về các vụ mất tích. Mỗi mảnh báo nhắc rõ đến công nghệ Bio-scanning của bảo tàng và nêu tên dự án "The Matrix in the Fly".
3. WHEN Player tương tác với Staff_Photo, THE Game SHALL mở chế độ xem cận cảnh trong vòng 0,5 giây và hiển thị từ 3 đến 5 ảnh tập thể, mỗi ảnh ghi năm chụp, sắp xếp từ năm cũ nhất đến năm ngoái. Số người trong mỗi ảnh phải ít hơn ảnh năm trước đó, và từ ảnh thứ hai trở đi có ít nhất một Creature ở hậu cảnh.
4. WHEN Player bấm thao tác đóng trong chế độ xem cận cảnh của một Interactable, THE Game SHALL đóng chế độ xem cận cảnh và đưa Player về đúng góc nhìn Control_Room trước khi tương tác trong vòng 0,5 giây.
5. WHEN Player tương tác với Staff_Photo trong Stage_CAM2 sau khi Event_Feed của CAM 2 đã phát xong, THE Game SHALL phát cảnh lộ khuôn mặt một lần duy nhất trong mỗi lượt chơi. Cảnh này cho thấy khuôn mặt người bảo vệ trong ảnh năm ngoái trùng với khuôn mặt của chiếc đầu được khâu vào thân nhựa ở CAM 2, kèm độc thoại nội tâm của Minh qua Subtitle_System.
6. IF Player tương tác với Staff_Photo trước khi Event_Feed của CAM 2 phát xong, hoặc sau khi cảnh lộ khuôn mặt đã phát trong lượt chơi hiện tại, THEN THE Game SHALL chỉ hiển thị nội dung cận cảnh như tiêu chí 3, không phát lại cảnh lộ khuôn mặt và không phát độc thoại của Minh.
7. WHEN cảnh lộ khuôn mặt trong Staff_Photo đã bắt đầu, THE Game SHALL phát cảnh lộ khuôn mặt và độc thoại đi kèm đến hết, kể cả khi Story_Director chuyển sang Story_Stage kế tiếp. Phụ đề của Story_Stage kế tiếp chỉ được hiển thị sau khi dòng độc thoại cuối cùng của Minh kết thúc.
8. WHILE cảnh lộ khuôn mặt trong Staff_Photo đang phát, THE Game SHALL bỏ qua thao tác đóng chế độ xem cận cảnh và thao tác tương tác với các Interactable khác. Sau khi cảnh kết thúc, thao tác đóng phải hoạt động lại như tiêu chí 4.
9. WHILE chế độ xem cận cảnh của một Interactable đang mở, THE Game SHALL bỏ qua thao tác tương tác với mọi Interactable khác cho đến khi chế độ xem cận cảnh được đóng.
10. THE Logbook SHALL chứa đúng 2 UV_Passage: UV_Passage "Tao tìm ra mã tắt… chia làm 4, giấu trên người chúng." trên trang ngay trước trang cuối, và UV_Passage "Nó không ở sau lưng mày. Nó ở TRÊN." trên trang cuối, bên dưới dòng cảnh báo về CAM 4.
11. WHILE chế độ xem cận cảnh của Logbook đang mở, THE Game SHALL hiển thị các UV_Passage của trang đang xem khi Fly_Brain đang kích hoạt, và hiển thị vùng giấy trống tại vị trí đó khi Fly_Brain không kích hoạt, với việc chuyển giữa hai trạng thái hoàn tất trong vòng 0,5 giây kể từ khi trạng thái Fly_Brain thay đổi.
12. WHEN Player tương tác với một Serum_Vial nằm sau Staff_Photo, dưới Logbook hoặc sau News_Board, THE Game SHALL xử lý thao tác đó theo Requirement 21 tiêu chí 2 và không mở chế độ xem cận cảnh của Interactable đang che Serum_Vial đó.

### Requirement 4: Hệ thống camera an ninh

**User Story:** Là Player, tôi muốn chuyển giữa 5 camera trên bàn điều khiển, để theo dõi bảo tàng và phát hiện hiện tượng lạ.

#### Acceptance Criteria

1. THE CRT_Console SHALL hiển thị đồng thời đúng 5 Camera_Feed tương ứng CAM 1 (Cổng vào), CAM 2 (Hành lang), CAM 3 (Phòng tranh), CAM 4 (Phòng ma-nơ-canh) và CAM 5 (Phòng bảo vệ), mỗi feed có nhãn tên camera gồm mã camera (CAM 1 đến CAM 5) và tên khu vực tương ứng ở trên.
2. WHEN ca trực bắt đầu, THE Camera_System SHALL đặt CAM 1 làm Active_Camera mà không phát Static_Effect.
3. WHEN Player nhấn phím số 1, 2, 3, 4 hoặc 5 (hàng phím số hoặc bàn phím số) hoặc click chuột trái vào màn hình CRT của một camera không phải Active_Camera, trong lúc Keypad không mở, THE Camera_System SHALL đặt camera có số tương ứng làm Active_Camera.
4. IF Player nhấn phím số hoặc click vào màn hình CRT của camera đang là Active_Camera, hoặc nhấn bất kỳ phím nào khác 1 đến 5, THEN THE Camera_System SHALL giữ nguyên Active_Camera hiện tại và không phát Static_Effect hay âm thanh chuyển kênh.
5. WHEN Active_Camera thay đổi, THE Camera_System SHALL phát Static_Effect trên màn hình của Active_Camera mới trong khoảng 0,2 đến 0,4 giây, phát âm thanh chuyển kênh bắt đầu cùng lúc với Static_Effect, và chỉ hiển thị Camera_Feed của Active_Camera mới sau khi Static_Effect kết thúc.
6. IF Player chọn một camera khác trong lúc Static_Effect đang phát, THEN THE Camera_System SHALL hủy chuyển đổi đang dở, đặt camera vừa chọn làm Active_Camera và bắt đầu lại Static_Effect từ đầu với thời lượng 0,2 đến 0,4 giây.
7. WHILE Story_Stage hiện tại chưa đến Story_Stage có sự kiện của một camera, THE Camera_System SHALL hiển thị Idle_Feed của camera đó và không hiển thị Event_Feed của camera đó.
8. THE Camera_System SHALL áp dụng CRT_Effect lên cả 5 Camera_Feed, bao gồm cả Idle_Feed và Event_Feed, ở mọi thời điểm feed được hiển thị.
9. THE Camera_System SHALL hiển thị trên cả 5 Camera_Feed lớp phủ tên camera và dấu thời gian theo định dạng HH:MM:SS, bắt đầu từ 23:00:00 khi ca trực bắt đầu, tăng 1 giây sau mỗi 1 giây thực và giống nhau trên cả 5 feed.
10. THE Camera_System SHALL hiển thị chấm REC đỏ trên đúng 1 Camera_Feed là Active_Camera và không hiển thị chấm REC trên 4 Camera_Feed còn lại, chấm REC chuyển sang Active_Camera mới ngay khi Active_Camera thay đổi.

### Requirement 5: Điều phối tiến trình truyện

**User Story:** Là Player, tôi muốn hành động của mình mở ra từng sự kiện kinh dị theo đúng thứ tự, để câu chuyện được kể trọn vẹn trong khoảng 3 đến 4 phút.

#### Acceptance Criteria

1. THE Story_Director SHALL chuyển Story_Stage theo thứ tự cố định Intro, Stage_CAM1, Stage_CAM2, Stage_CAM3, Stage_CAM4, Stage_CAM5, rồi từ Stage_CAM5 sang đúng một trong hai nhánh: Twist rồi End (kết thúc thường), hoặc Escape rồi End (kết thúc ẩn); mỗi lần chuyển chỉ tiến đúng một Story_Stage kế tiếp trong nhánh, không bỏ qua Story_Stage nào, không quay lại Story_Stage trước đó và không chuyển từ nhánh này sang nhánh kia.
2. WHEN Player tương tác với Logbook trong Stage Intro, THE Story_Director SHALL chuyển sang Stage_CAM1.
3. WHEN đoạn độc thoại của Minh sau sự kiện CAM 1 phát xong hoàn toàn (cả âm thanh lẫn phụ đề của độc thoại đã kết thúc), THE Story_Director SHALL chuyển sang Stage_CAM2.
4. WHEN Player tương tác với Staff_Photo trong Stage_CAM2 sau khi Event_Feed của CAM 2 đã phát xong, THE Story_Director SHALL chuyển sang Stage_CAM3.
5. WHEN Event_Feed của CAM 3 phát xong, THE Story_Director SHALL chuyển sang Stage_CAM4.
6. WHEN Event_Feed của CAM 4 phát xong, THE Story_Director SHALL chuyển sang Stage_CAM5.
7. WHEN Jumpscare_Sequence kết thúc, THE Story_Director SHALL chuyển sang Twist.
8. WHEN Twist_Sequence hoặc Hidden_Ending_Sequence kết thúc, THE Story_Director SHALL chuyển sang End và hiển thị End_Screen với nội dung của kết thúc tương ứng theo Requirement 12.
9. IF Player chưa thỏa Trigger_Condition của Story_Stage hiện tại (Intro, Stage_CAM1, Stage_CAM2, Stage_CAM3, Stage_CAM4 hoặc Stage_CAM5) sau 20 giây kể từ thời điểm vào Story_Stage đó, THEN THE Hint_System SHALL phát một gợi ý hướng Player đến Interactable hoặc camera cần thiết của Story_Stage đó, bằng cách làm màn hình CRT tương ứng nhấp nháy hoặc phát âm thanh định hướng trong ít nhất 3 giây.
10. IF Player chưa thỏa Trigger_Condition của Story_Stage hiện tại (Intro, Stage_CAM1, Stage_CAM2, Stage_CAM3, Stage_CAM4 hoặc Stage_CAM5) sau 40 giây kể từ thời điểm vào Story_Stage đó, THEN THE Fallback_Timer SHALL kích hoạt sự kiện của Story_Stage đó đúng một lần, chuyển Active_Camera sang camera liên quan, và Story_Director SHALL tiếp tục chuyển Story_Stage theo các tiêu chí 2 đến 8 và 15.
11. WHEN Player thỏa Trigger_Condition của mỗi Story_Stage trong vòng 5 giây sau khi Hint_System phát gợi ý của Story_Stage đó, THE Story_Director SHALL giữ tổng thời lượng từ lúc bắt đầu Intro đến lúc hiển thị End_Screen trong khoảng 150 đến 270 giây, ở cả nhánh kết thúc thường và nhánh kết thúc ẩn.
12. WHEN Story_Director chuyển sang một Story_Stage mới, THE Hint_System và THE Fallback_Timer SHALL đặt lại bộ đếm thời gian về 0 giây cho Story_Stage mới đó.
13. WHILE Story_Stage hiện tại là Twist, Escape hoặc End, hoặc WHILE một Event_Feed, Jumpscare_Sequence hay đoạn độc thoại đang phát, THE Hint_System SHALL không phát gợi ý và THE Fallback_Timer SHALL không kích hoạt sự kiện.
14. IF Player tương tác với một Interactable không thuộc Trigger_Condition của Story_Stage hiện tại (ví dụ tương tác với Staff_Photo trước khi Event_Feed của CAM 2 phát xong, tương tác lại với Logbook sau khi đã rời Intro, hoặc nhặt một Serum_Vial), THEN THE Story_Director SHALL giữ nguyên Story_Stage hiện tại và không kích hoạt lại sự kiện của bất kỳ Story_Stage nào.
15. WHEN Player nhấn phím Space trong Dodge_Window theo Requirement 10 tiêu chí 18, THE Story_Director SHALL chuyển từ Stage_CAM5 sang Escape.
16. WHEN Hidden_Ending_Sequence bắt đầu sau khi Escape_Sequence kết thúc, THE Story_Director SHALL giữ Story_Stage Escape cho đến khi Hidden_Ending_Sequence kết thúc.

### Requirement 6: Sự kiện CAM 1 – Cổng vào

**User Story:** Là Player, tôi muốn thấy dấu hiệu bất thường đầu tiên ở cổng vào, để bắt đầu cảm thấy bất an.

#### Acceptance Criteria

1. WHILE CAM 1 là Active_Camera, THE Camera_System SHALL hiển thị khung hình CAM 1 từ góc nhìn đặt sát trần hướng xuống cổng vào, với hình rung có biên độ dịch chuyển không quá 2% chiều rộng khung hình, đèn tuýp nhấp nháy ít nhất 1 lần trong mỗi khoảng 3 giây, bụi cây đung đưa liên tục và mưa rơi liên tục trong suốt thời gian CAM 1 là Active_Camera.
2. WHEN Stage_CAM1 bắt đầu, THE Audio_System SHALL phát một lần tiếng "tạch" gắt từ CRT_Console trong vòng 0,5 giây kể từ thời điểm Stage_CAM1 bắt đầu.
3. WHEN Player đặt CAM 1 làm Active_Camera lần đầu tiên trong Stage_CAM1, THE Camera_System SHALL phát Event_Feed CAM 1 theo thứ tự: cánh tay Creature da bầm đen tím, lỗ chỗ, có đường khâu ở cổ tay và các khớp thò ra từ bụi cây, xòe ngón tay cứng đờ, rồi rút vào bóng tối, với tổng thời lượng từ 3 đến 5 giây, và Event_Feed CAM 1 chỉ được phát đúng một lần trong mỗi lượt chơi.
4. WHEN Event_Feed CAM 1 phát xong, THE Subtitle_System SHALL hiển thị độc thoại của Minh với nội dung tự trấn an rằng mình nhìn lầm do mệt (hoặc do đồ trang trí Halloween), xuất hiện trong vòng 1 giây sau khi Event_Feed CAM 1 kết thúc, dài tối đa 2 dòng và hiển thị liên tục ít nhất 3 giây.
5. WHEN Stage_CAM1 bắt đầu, THE Hint_System SHALL làm màn hình CAM 1 trên CRT_Console nhấp nháy với chu kỳ từ 0,5 đến 1 giây và SHALL dừng nhấp nháy ngay khi Player đặt CAM 1 làm Active_Camera.
6. IF Player chưa đặt CAM 1 làm Active_Camera sau 15 giây kể từ khi Stage_CAM1 bắt đầu, THEN THE Audio_System SHALL phát lại tiếng "tạch" từ CRT_Console mỗi 15 giây cho đến khi Player đặt CAM 1 làm Active_Camera, trong khi THE Hint_System tiếp tục làm màn hình CAM 1 nhấp nháy.
7. IF Player chuyển Active_Camera khỏi CAM 1 trước khi Event_Feed CAM 1 phát xong, THEN THE Camera_System SHALL tiếp tục chạy Event_Feed CAM 1 đến hết tổng thời lượng đã định, coi Event_Feed CAM 1 là đã phát xong, và không phát lại Event_Feed CAM 1 khi Player quay lại CAM 1.
8. WHILE cánh tay Creature đang hiện trong Event_Feed CAM 1, THE Camera_System SHALL đặt Code_Fragment của CAM 1 trên cổ tay của cánh tay Creature theo Requirement 22.

### Requirement 7: Sự kiện CAM 2 – Hành lang

**User Story:** Là Player, tôi muốn thấy chiếc đầu có khuôn mặt quen thuộc ở hành lang, để nỗi sợ trở nên cá nhân hơn.

#### Acceptance Criteria

1. WHEN Player chọn CAM 2 làm Active_Camera, THE Camera_System SHALL hiển thị cảnh CAM 2 trong vòng 500 ms, gồm: góc nhìn ngang tầm mắt dọc theo hành lang, cánh cửa khép hờ ở cuối hành lang, đèn khẩn cấp màu đỏ và sàn bóng phản chiếu ánh đèn đỏ.
2. WHILE Stage_CAM2 chưa bắt đầu, THE Camera_System SHALL hiển thị cảnh CAM 2 không có Creature.
3. WHEN Player đặt CAM 2 làm Active_Camera lần đầu tiên trong Stage_CAM2, THE Camera_System SHALL phát Event_Feed CAM 2 một lần duy nhất, kéo dài từ 3 đến 6 giây, trong đó một Creature có chiếc đầu là đầu thật của người bảo vệ tiền nhiệm (khuôn mặt giống người trong Staff_Photo) khâu vào thân nhựa, với đường khâu quanh cổ, nhô ra từ sau cánh cửa cuối hành lang rồi quay đầu tổng cộng 90 độ về phía camera theo 3 đến 5 bước giật, mỗi bước kéo dài không quá 150 ms và cách bước kế tiếp một khoảng dừng từ 300 đến 800 ms.
4. WHEN chiếc đầu thực hiện mỗi bước quay trong Event_Feed CAM 2, THE Audio_System SHALL phát một tiếng "rắc" qua loa cabin của Control_Room, bắt đầu trong vòng 100 ms kể từ lúc bước quay đó bắt đầu.
5. IF Player chuyển Active_Camera sang camera khác trước khi Event_Feed CAM 2 phát xong, THEN THE Camera_System SHALL tiếp tục chạy Event_Feed CAM 2 đến hết thời lượng mà không phát lại từ đầu, và THE Audio_System SHALL tiếp tục phát các tiếng "rắc" còn lại qua loa cabin.
6. IF Player chọn lại CAM 2 làm Active_Camera sau khi Event_Feed CAM 2 đã phát xong, THEN THE Camera_System SHALL hiển thị cảnh CAM 2 tĩnh với chiếc đầu ở tư thế cuối (đã quay 90 độ về phía camera) và SHALL NOT phát lại Event_Feed CAM 2.
7. WHEN Event_Feed CAM 2 phát xong, THE Hint_System SHALL làm nổi bật Staff_Photo bằng tín hiệu thị giác (nhấp nháy hoặc phát sáng) trong vòng 1 giây và duy trì tín hiệu đó đến khi Player tương tác với Staff_Photo.
8. WHILE chiếc đầu đang hiện trong Event_Feed CAM 2, THE Camera_System SHALL đặt Code_Fragment của CAM 2 trên bảng tên của người bảo vệ tiền nhiệm gắn trên Creature theo Requirement 22.

### Requirement 8: Sự kiện CAM 3 – Phòng tranh

**User Story:** Là Player, tôi muốn thấy bức chân dung của Incognito "sống dậy", để cảm giác bị theo dõi tăng lên.

#### Acceptance Criteria

1. THE Camera_System SHALL hiển thị Idle_Feed CAM 3 ở góc rộng bao quát phòng tranh, với bức chân dung Incognito nằm giữa khung hình, cao từ 20% đến 40% chiều cao khung hình, trong đó vùng khuôn mặt bị làm mờ hoặc bị xóa đến mức không nhận dạng được nét mặt, chỉ chừa lại đôi con ngươi nhìn thẳng về phía trước.
2. WHEN Player đặt CAM 3 làm Active_Camera trong Stage_CAM3 và Event_Feed CAM 3 chưa phát lần nào, THE Camera_System SHALL phát Event_Feed CAM 3 trong tổng thời lượng 4 đến 6 giây theo đúng thứ tự: (a) con ngươi trong bức chân dung Incognito liếc về phía camera trong 0,5 đến 1 giây và giữ hướng nhìn đó ít nhất 1 giây; (b) sau đó khung tranh phồng ra về phía phòng như bị đẩy từ phía sau tường, kéo dài 2 đến 3 giây.
3. WHEN khung tranh trong Event_Feed CAM 3 bắt đầu biến dạng, THE Audio_System SHALL bắt đầu phát tiếng gỗ và nhựa cọ xát trong vòng 100 mili giây và dừng âm thanh đó trong vòng 100 mili giây sau khi khung tranh ngừng biến dạng.
4. IF Player chuyển Active_Camera khỏi CAM 3 trong khi Event_Feed CAM 3 đang phát, THEN THE Camera_System SHALL tiếp tục chạy Event_Feed CAM 3 đến hết thời lượng mà không khởi động lại, THE Audio_System SHALL tiếp tục phát tiếng gỗ và nhựa cọ xát đến khi khung tranh ngừng biến dạng, và Event_Feed CAM 3 SHALL được tính là đã phát xong để Story_Director chuyển sang Stage_CAM4.
5. IF Player đặt CAM 3 làm Active_Camera khi Story_Stage hiện tại không phải Stage_CAM3, THEN THE Camera_System SHALL hiển thị Idle_Feed CAM 3 và không phát Event_Feed CAM 3.
6. THE Camera_System SHALL hiển thị vùng khuôn mặt của Incognito ở trạng thái mờ hoặc bị xóa trong mọi Camera_Feed, chế độ xem cận cảnh và sequence của Game.
7. WHILE Event_Feed CAM 3 đang phát, THE Camera_System SHALL đặt Code_Fragment của CAM 3 bên dưới lớp sơn của bức chân dung Incognito theo Requirement 22.

### Requirement 9: Sự kiện CAM 4 – Phòng thí nghiệm hồi sinh

**User Story:** Là Player, tôi muốn trải nghiệm lời cảnh báo trong sổ trực ban trở thành sự thật, để cảm thấy mình đã bị phát hiện.

#### Acceptance Criteria

1. WHEN CAM 4 trở thành Active_Camera, THE Camera_System SHALL hiển thị CAM 4 ở cỡ cảnh trung dưới dạng phòng thí nghiệm hồi sinh gồm một bàn mổ, một cuộn Tesla và một cần gạt công tắc, cùng từ 5 đến 8 Creature đứng quay lưng về phía camera, tất cả Creature đều nằm trọn trong khung hình.
2. WHILE CAM 4 là Active_Camera và sự kiện quay đầu ở tiêu chí 4 chưa xảy ra, THE Camera_System SHALL hiển thị Static_Effect trên CAM 4 với cường độ nhiễu ít nhất gấp 2 lần cường độ Static_Effect của bất kỳ camera nào khác, kèm Lightning_Effect nhìn thấy được trong CAM 4 ít nhất 1 lần trong mỗi khoảng 5 giây, mỗi lần Lightning_Effect làm cường độ Static_Effect của CAM 4 tăng lên trong lúc tia chớp diễn ra.
3. WHILE Stage_CAM4 đang diễn ra và CAM 4 là Active_Camera, THE Story_Director SHALL đếm thời gian Player nhìn CAM 4 liên tục với tốc độ 1 giây đếm cho mỗi 1 giây thực khi Fly_Brain không kích hoạt và 2 giây đếm cho mỗi 1 giây thực khi Fly_Brain đang kích hoạt, với độ chính xác sai lệch không quá 0,1 giây.
4. WHEN bộ đếm thời gian nhìn CAM 4 đạt 4 giây trong Stage_CAM4, THE Camera_System SHALL phát Static_Effect phủ toàn màn hình trong khoảng từ 1 đến 2 giây, sau đó hiển thị tất cả Creature trong CAM 4 đã quay đầu 180 độ nhìn thẳng vào ống kính.
5. WHEN tất cả Creature trong CAM 4 hiển thị ở trạng thái nhìn vào ống kính, THE Alarm_Light SHALL chớp tắt với tần suất từ 1 đến 3 lần mỗi giây và THE Audio_System SHALL phát còi báo động lặp lại, cả hai tiếp tục cho đến khi Story_Director kết thúc Stage_CAM4.
6. WHEN Alarm_Light bắt đầu chớp, THE Audio_System SHALL phát giọng tổng hợp qua loa nội bộ với câu thoại "Phát hiện vật thể sinh học mới... Bắt đầu quá trình đồng hóa." trong vòng 1 giây kể từ lúc Alarm_Light bắt đầu chớp.
7. WHEN Audio_System bắt đầu phát câu thoại giọng tổng hợp ở tiêu chí 6, THE Subtitle_System SHALL hiển thị nguyên văn câu thoại đó và giữ phụ đề trên màn hình cho đến khi câu thoại phát xong.
8. IF Player chuyển Active_Camera khỏi CAM 4 trước khi bộ đếm thời gian nhìn CAM 4 đạt 4 giây, THEN THE Story_Director SHALL đặt lại bộ đếm thời gian nhìn CAM 4 về 0 và bắt đầu đếm lại từ 0 khi CAM 4 trở lại làm Active_Camera.
9. THE Story_Director SHALL kích hoạt chuỗi sự kiện quay đầu của tiêu chí 4 tối đa 1 lần trong mỗi lượt chơi.
10. WHILE chuỗi sự kiện từ lúc bắt đầu Static_Effect toàn màn hình ở tiêu chí 4 đến khi câu thoại ở tiêu chí 6 phát xong đang diễn ra, THE Camera_System SHALL bỏ qua thao tác chuyển camera của Player và giữ CAM 4 là Active_Camera.
11. IF Story_Director kết thúc Stage_CAM4 trước khi bộ đếm thời gian nhìn CAM 4 đạt 4 giây, THEN THE Story_Director SHALL dừng bộ đếm và không kích hoạt chuỗi sự kiện quay đầu của tiêu chí 4.
12. WHILE CAM 4 là Active_Camera trong Stage_CAM4 và sự kiện quay đầu ở tiêu chí 4 chưa xảy ra, THE Camera_System SHALL đặt Code_Fragment của CAM 4 trên lưng của một Creature theo Requirement 22, và gỡ Code_Fragment đó khỏi khung hình khi Static_Effect toàn màn hình ở tiêu chí 4 bắt đầu.

### Requirement 10: Cao trào CAM 5 – Phòng bảo vệ, rẽ nhánh và jumpscare

**User Story:** Là Player, tôi muốn trải qua khoảnh khắc nhìn thấy Creature sau lưng mình và có cơ hội né nếu đã chuẩn bị đủ, để có một cú jumpscare đáng nhớ và một lối thoát cho người chơi tinh ý.

#### Acceptance Criteria

1. WHEN Stage_CAM5 bắt đầu, THE Hint_System SHALL làm màn hình CAM 5 nhấp nháy đỏ với tần suất từ 1 đến 2 lần mỗi giây và duy trì nhấp nháy cho đến khi Player đặt CAM 5 làm Active_Camera.
2. WHEN Player đặt CAM 5 làm Active_Camera trong Stage_CAM5, THE Camera_System SHALL hiển thị Control_Room từ góc trần với một Creature cao hơn chiều cao của Minh đứng sau ghế của Minh, quay lưng về phía Minh, các khớp chuyển động giật cục ít nhất 1 lần mỗi giây.
3. WHEN Event_Feed CAM 5 đã hiển thị Creature liên tục trong 3 giây, THE Game SHALL hiển thị lời nhắc hành động "Quay lại" trên màn hình, kèm theo phím hoặc thao tác mà Player cần dùng để thực hiện hành động, và giữ lời nhắc hiển thị cho đến khi hành động "Quay lại" được thực hiện.
4. WHEN Player thực hiện hành động "Quay lại" trong khi lời nhắc đang hiển thị, THE Game SHALL ẩn lời nhắc, đóng Keypad nếu Keypad đang mở, và xoay góc nhìn của Minh ra phía sau ghế trong khoảng 0,5 đến 1 giây.
5. WHEN góc nhìn của Minh xoay ra phía sau ghế xong và Shutdown_Code chưa được nhập đúng hoặc Fly_Brain không kích hoạt tại thời điểm đó, THE Game SHALL hiển thị khoảng trống phía sau ghế không có Creature và tiếp tục nhánh kết thúc thường theo các tiêu chí 6 đến 12.
6. WHEN góc nhìn của Minh đã hướng ra phía sau ghế được 2 giây trong nhánh kết thúc thường, THE Subtitle_System SHALL hiển thị độc thoại của Minh cho rằng camera bị lỗi trong ít nhất 2 giây.
7. WHEN độc thoại của Minh về camera bị lỗi đã hiển thị xong, THE Game SHALL xoay góc nhìn của Minh trở lại CRT_Console trong khoảng 0,5 đến 1 giây.
8. WHEN góc nhìn trở lại CRT_Console trong nhánh kết thúc thường, THE Camera_System SHALL hiển thị CAM 5 làm Active_Camera với Creature đã xoay người về phía camera và mặt chiếm ít nhất một nửa khung hình CAM 5, thể hiện mặt áp sát ống kính.
9. WHEN Camera_System hiển thị mặt Creature áp sát ống kính, THE Game SHALL bắt đầu Jumpscare_Sequence sau một khoảng trễ từ 0,8 đến 1,5 giây, và trong khoảng trễ đó THE Game SHALL phát một lần chớp mất điện do sét: đèn Control_Room và CRT_Console tắt trong 0,2 đến 0,5 giây kèm Lightning_Effect và tiếng sấm, rồi sáng lại ngay trước khi Jumpscare_Sequence bắt đầu.
10. WHILE Jumpscare_Sequence đang diễn ra, THE Game SHALL bỏ qua mọi đầu vào điều khiển của Player, bao gồm chuyển camera, thao tác góc nhìn, hành động và phím F, R.
11. WHEN Jumpscare_Sequence bắt đầu, THE Game SHALL hiển thị bàn tay Creature khâu vá, da bầm đen tím bóp cổ Minh từ phía sau trong khoảng 1,5 đến 3 giây, kèm màn hình chớp đỏ với tần suất ít nhất 3 lần mỗi giây (giới hạn bởi Reduced_Flash_Mode theo Requirement 13), đồng thời THE Audio_System SHALL phát tiếng xương gãy và tiếng hét bị dập tắt trong cùng khoảng thời gian.
12. WHEN hiệu ứng bóp cổ kết thúc, THE Game SHALL làm mờ dần và tối dần góc nhìn của Minh trong khoảng 2 đến 3 giây cho đến khi màn hình tối đen hoàn toàn.
13. IF Player không thực hiện hành động "Quay lại" trong 8 giây sau khi lời nhắc xuất hiện, THEN THE Game SHALL ẩn lời nhắc và tự động thực hiện hành động "Quay lại" với cùng diễn biến như tiêu chí 4, và nhánh rẽ được xác định theo tiêu chí 5 và 16.
14. IF Player chuyển Active_Camera khỏi CAM 5 sau khi lời nhắc "Quay lại" đã xuất hiện, THEN THE Game SHALL giữ lời nhắc hiển thị và tiếp tục đếm thời gian 8 giây của tiêu chí 13 mà không đặt lại.
15. WHILE góc nhìn của Minh đang xoay ra sau ghế, đang hướng ra sau ghế hoặc đang xoay trở lại CRT_Console, THE Game SHALL bỏ qua mọi đầu vào chuyển camera, hành động và phím R của Player, và tiếp tục nhận phím F theo Requirement 20.
16. WHEN góc nhìn của Minh xoay ra phía sau ghế xong, Shutdown_Code đã được nhập đúng trong Stage_CAM5 và Fly_Brain đang kích hoạt tại thời điểm đó, THE Game SHALL nghiêng góc nhìn của Minh lên trần trong khoảng 0,3 đến 0,6 giây, hiển thị Creature đang bám trên trần ngay phía trên Minh, rồi bắt đầu Dodge_Window.
17. WHILE Dodge_Window đang diễn ra, THE Game SHALL hiển thị cảnh ở chế độ chậm với tốc độ hoạt ảnh bằng 25% tốc độ bình thường, hiển thị lời nhắc "Né" kèm phím Space, và giữ Dodge_Window trong đúng 1,5 giây thực.
18. WHEN Player nhấn phím Space trong Dodge_Window, THE Game SHALL kết thúc Dodge_Window, hiển thị Minh lao người né khỏi ghế trong lúc Creature rơi xuống ghế trống, và Story_Director SHALL chuyển sang Escape theo Requirement 5 tiêu chí 15.
19. IF Dodge_Window kết thúc mà Player không nhấn phím Space, THEN THE Game SHALL hiển thị Creature từ trần rơi xuống phía Minh và bắt đầu Jumpscare_Sequence trong vòng 0,5 giây, sau đó tiếp tục nhánh kết thúc thường theo tiêu chí 11, 12 và Requirement 5 tiêu chí 7.
20. IF Player nhấn phím Space ngoài Dodge_Window, THEN THE Game SHALL bỏ qua thao tác đó và không tính thao tác đó cho Dodge_Window.

### Requirement 11: Twist – Minh trở thành Creature

**User Story:** Là Player, tôi muốn thấy số phận của Minh sau cú jumpscare, để câu chuyện có một kết thúc gây ám ảnh.

#### Acceptance Criteria

1. WHEN Jumpscare_Sequence kết thúc, THE Game SHALL bắt đầu Twist_Sequence và hiển thị màn hình đen hoàn toàn (không có hình ảnh, chữ hay giao diện nào) trong một khoảng thời gian cố định nằm trong khoảng 3 đến 5 giây, với cùng một giá trị ở mọi lượt chơi.
2. WHEN Twist_Sequence bắt đầu, THE Audio_System SHALL phát liên tục trong suốt thời gian màn hình đen một tiếng rè cơ học và một tiếng vô tuyến lặp lại với chu kỳ cố định, không ngắt quãng quá 0,5 giây.
3. WHEN màn hình đen kết thúc, THE Game SHALL hiển thị góc nhìn thứ nhất của Minh từ một vị trí và hướng nhìn cố định trong phòng thí nghiệm hồi sinh CAM 4, với lớp nhựa trắng ngà che phủ vùng rìa tầm nhìn ở cả bốn cạnh màn hình, không che phần trung tâm có ô cửa kính phòng bảo vệ.
4. WHILE Twist_Sequence đang diễn ra, THE Game SHALL bỏ qua mọi thao tác bàn phím, chuột và chạm của Player, để vị trí, hướng nhìn và trạng thái các đối tượng trong cảnh không thay đổi theo thao tác đó.
5. WHILE Twist_Sequence đang diễn ra, THE Game SHALL hiển thị qua ô cửa kính phòng bảo vệ cảnh một thanh niên bước vào nhận ca trực đêm, bắt đầu trong vòng 5 giây kể từ khi góc nhìn của Minh xuất hiện, và thanh niên này nằm trong khung nhìn cho đến khi góc nhìn của Minh bắt đầu nhìn xuống theo tiêu chí 9.
6. WHILE Twist_Sequence đang diễn ra, THE Game SHALL quét ánh đèn đỏ của camera an ninh qua mặt Minh đúng 1 lần mỗi giây, và THE Audio_System SHALL phát một tiếng tích tắc cho mỗi lần quét, lệch không quá 100 mili giây so với thời điểm ánh đèn đi qua mặt Minh.
7. WHEN Twist_Sequence đã chạy được một khoảng thời gian cố định nằm trong khoảng 15 đến 25 giây (tính từ lúc màn hình đen bắt đầu), THE Game SHALL làm tối dần màn hình đến đen hoàn toàn trong 2 giây, sau đó chuyển sang End_Screen.
8. IF Audio_System không phát được âm thanh trong Twist_Sequence (ví dụ trình duyệt chặn phát âm thanh), THEN THE Game SHALL vẫn chạy phần hình ảnh của Twist_Sequence với đúng các thời lượng trên và vẫn chuyển sang End_Screen, không dừng lại và không hiện thông báo lỗi.
9. WHEN Twist_Sequence còn đúng 5 giây trước thời điểm bắt đầu tối dần ở tiêu chí 7, THE Game SHALL nghiêng góc nhìn của Minh xuống cổ tay trong 1 đến 1,5 giây và hiển thị đường khâu trên cổ tay cùng một thẻ ghi rõ "Mẫu vật #47", giữ cổ tay trong khung nhìn đến khi màn hình tối dần.

### Requirement 12: Màn hình kết thúc và chơi lại

**User Story:** Là Player, tôi muốn chơi lại hoặc thoát sau khi kết thúc và biết mình đã đạt bao nhiêu kết thúc, để chia sẻ hoặc trải nghiệm lại để tìm kết thúc còn lại.

#### Acceptance Criteria

1. WHEN Story_Director chuyển sang Story_Stage End, THE End_Screen SHALL hiển thị tên game "Ca Trực Đêm Kinh Hoàng", phần credit, Ending_Counter, nút "Chơi lại" và nút "Về màn hình chính". Cả hai nút SHALL nhận thao tác chuột ngay khi màn hình đã tối hẳn sau Twist_Sequence hoặc Hidden_Ending_Sequence.
2. WHEN Player chọn "Chơi lại", THE Story_Director SHALL đặt lại toàn bộ trạng thái về giá trị lúc bắt đầu lần đầu, gồm: Story_Stage, Active_Camera, trạng thái đã xem/đã tương tác của mọi Interactable, các Event_Feed đã phát, bộ đếm thời gian nhìn CAM 4, bộ đếm của Hint_System, Fallback_Timer, Alarm_Light (tắt), Fly_Brain (không kích hoạt, Mana_Bar 100%), Vial_Counter (0), cả 4 Serum_Vial (trở lại vị trí giấu ban đầu), Code_Notebook (không có Code_Fragment nào đã thu thập), Keypad (đóng, không có chữ số đã nhập, Shutdown_Code chưa được nhập đúng), Tesla_Generator (đang hoạt động) và mọi âm thanh hoặc phụ đề đang phát (dừng). Sau đó Story_Director SHALL bắt đầu Stage Intro trong vòng 2 giây kể từ lúc chọn, không hiển thị lại Content_Warning_Screen và không tải lại tài nguyên.
3. WHEN Player chọn "Về màn hình chính", THE Game SHALL dừng mọi âm thanh và phụ đề của lượt chơi vừa kết thúc, đặt lại trạng thái giống tiêu chí 2, và hiển thị Start_Screen trong vòng 2 giây mà không hiển thị lại Content_Warning_Screen.
4. WHEN quá trình đặt lại ở tiêu chí 2 hoặc 3 hoàn tất, THE Game SHALL có trạng thái tương đương trạng thái ngay sau khi Player chọn "Bắt đầu" từ Start_Screen lần đầu. Hai trạng thái tương đương khi có cùng Story_Stage, Active_Camera, trạng thái Interactable, giá trị mọi bộ đếm, trạng thái Alarm_Light, trạng thái Fly_Brain và Mana_Bar, Vial_Counter, vị trí các Serum_Vial, Code_Notebook, trạng thái Keypad và trạng thái Tesla_Generator. Điều này SHALL đúng với mọi số lượt chơi lại liên tiếp, kiểm tra tối thiểu 5 lượt, ở cả hai nhánh kết thúc.
5. WHEN Player chơi lại hoặc về Start_Screen, THE Game SHALL giữ nguyên các thiết lập âm lượng, trạng thái Reduced_Flash_Mode và Ending_Counter của phiên trang hiện tại.
6. IF Player nhấn "Chơi lại" hoặc "Về màn hình chính" nhiều lần, hoặc nhấn cả hai nút, trước khi lần chuyển đầu tiên hoàn tất, THEN THE Game SHALL chỉ thực hiện thao tác đầu tiên và bỏ qua các lần nhấn sau, để chỉ một lượt chơi Intro được khởi động.
7. WHEN Story_Director chuyển sang End, THE Ending_Counter SHALL ghi nhận kết thúc vừa đạt (thường hoặc ẩn) và hiển thị "Kết thúc: X/2", trong đó X là số kết thúc khác nhau đã đạt trong phiên trang hiện tại, từ 1 đến 2; đạt lại một kết thúc đã ghi nhận không làm tăng X.
8. WHEN trang của Game được tải mới, THE Ending_Counter SHALL bắt đầu với 0 kết thúc đã đạt, và THE Game SHALL không lưu Ending_Counter vào bộ nhớ lâu dài của trình duyệt.
9. WHEN End_Screen hiển thị sau Twist_Sequence, THE End_Screen SHALL hiển thị dòng kết thúc "KẾT THÚC THƯỜNG – Mẫu vật #47: ĐỒNG HÓA HOÀN TẤT"; WHEN End_Screen hiển thị sau Hidden_Ending_Sequence, THE End_Screen SHALL hiển thị dòng kết thúc "KẾT THÚC ẨN – Mẫu vật #47: CHƯA HOÀN TẤT".
10. THE End_Screen SHALL hiển thị trong phần credit các dòng: game lấy cảm hứng từ tiểu thuyết Frankenstein (Mary Shelley, 1818); game lấy cảm hứng từ dự án FlyWire (flywire.ai); và công ty, dự án "The Matrix in the Fly" trong game là hư cấu.

### Requirement 13: Hiệu ứng hình ảnh

**User Story:** Là Player, tôi muốn hình ảnh mang phong cách CRT cũ và u ám, để không khí kinh dị chân thực hơn.

#### Acceptance Criteria

1. WHILE Game đang hiển thị cảnh chơi, THE CRT_Effect SHALL được áp dụng lên toàn bộ khung hình, bao gồm đồng thời: scanline ngang nhìn thấy được, độ cong viền màn hình, vignette làm tối bốn góc màn hình, lệch màu với độ lệch kênh màu không vượt quá 3 pixel ở độ phân giải 1920×1080, và nhấp nháy độ sáng với biên độ không vượt quá 10% độ sáng nền.
2. THE Static_Effect SHALL nhận giá trị cường độ trong khoảng từ 0 đến 1 do Story_Director đặt cho từng sự kiện, trong đó giá trị 0 nghĩa là không có nhiễu nhìn thấy được, giá trị 1 là mức nhiễu tối đa, và cường độ nhiễu hiển thị tăng dần theo giá trị cường độ.
3. WHILE Alarm_Light đang hoạt động, THE Game SHALL phủ ánh sáng đỏ lên Control_Room, nhấp nháy theo chu kỳ từ 1 đến 2 lần mỗi giây.
4. WHERE Reduced_Flash_Mode được bật, THE Game SHALL giới hạn mọi hiệu ứng nhấp nháy toàn màn hình, gồm ánh sáng đỏ của Alarm_Light, màn hình chớp đỏ của Jumpscare_Sequence, nhấp nháy độ sáng của CRT_Effect, chớp sáng của Lightning_Effect và chớp mất điện ở Requirement 10 tiêu chí 9, ở tối đa 3 lần mỗi giây, và giảm chênh lệch độ sáng của mỗi lần chớp xuống tối đa 50% so với khi Reduced_Flash_Mode tắt.
5. IF Story_Director đặt cho Static_Effect một giá trị cường độ nằm ngoài khoảng từ 0 đến 1, THEN THE Static_Effect SHALL kẹp giá trị về giới hạn gần nhất (nhỏ hơn 0 thành 0, lớn hơn 1 thành 1) và Game SHALL tiếp tục chạy mà không bị gián đoạn.
6. WHEN Alarm_Light chuyển từ trạng thái hoạt động sang tắt, THE Game SHALL gỡ bỏ hoàn toàn lớp ánh sáng đỏ khỏi Control_Room trong vòng 0,5 giây.
7. WHERE Reduced_Flash_Mode được bật, THE Compound_Eye_Effect SHALL hiển thị lớp phủ với độ mờ đục không quá 50% so với khi Reduced_Flash_Mode tắt, không nhấp nháy, và chuyển vào hoặc ra bằng hiệu ứng mờ dần kéo dài ít nhất 0,3 giây.

### Requirement 14: Âm thanh

**User Story:** Là Player, tôi muốn âm thanh tạo cảm giác căng thẳng tăng dần, để nỗi sợ được dẫn dắt qua tai.

#### Acceptance Criteria

1. WHILE Story_Stage nằm trong khoảng từ Intro đến Stage_CAM5, THE Audio_System SHALL phát liên tục, không ngắt quãng quá 200 mili giây giữa hai lần lặp, vòng lặp âm thanh nền gồm tiếng vo ve vô tuyến, tiếng rè CRT và tiếng mưa giông trên kênh nhạc nền.
2. WHEN Story_Stage chuyển sang một giai đoạn mới trong khoảng từ Stage_CAM1 đến Stage_CAM5, THE Audio_System SHALL tăng âm lượng tiếng thở gấp và nhịp tim của Minh trên kênh hiệu ứng, bắt đầu từ 20% ở Stage_CAM1 và tăng thêm 15 điểm phần trăm ở mỗi giai đoạn tiếp theo, đến 80% ở Stage_CAM5, với mức chuyển đổi hoàn tất trong vòng 2 giây kể từ lúc chuyển giai đoạn.
3. WHEN Story_Stage chuyển sang một giai đoạn mới trong khoảng từ Stage_CAM1 đến Stage_CAM5, THE Audio_System SHALL tăng nhịp tim của Minh từ 80 nhịp/phút ở Stage_CAM1 thêm 15 nhịp/phút ở mỗi giai đoạn tiếp theo, đến 140 nhịp/phút ở Stage_CAM5.
4. WHILE Creature di chuyển trong một Event_Feed đang hiển thị, THE Audio_System SHALL phát tiếng bước chân nhựa cứng trên sàn gạch ("cạch... cạch...") và tiếng rè cơ học robot trên kênh hiệu ứng, và SHALL dừng cả hai âm thanh trong vòng 200 mili giây sau khi Creature ngừng di chuyển hoặc Event_Feed không còn hiển thị.
5. THE Settings_Menu SHALL cho phép Player chỉnh âm lượng tổng, âm lượng hiệu ứng và âm lượng nhạc nền theo số nguyên trong khoảng 0 đến 100 với bước 1, giá trị mặc định là 80 cho cả ba mức, trong đó giá trị 0 tắt hoàn toàn âm thanh của kênh tương ứng.
6. WHEN Player thay đổi âm lượng trong Settings_Menu, THE Audio_System SHALL áp dụng âm lượng mới trong vòng 100 mili giây, với âm lượng thực tế của mỗi âm thanh bằng tích của âm lượng tổng, âm lượng kênh tương ứng và mức âm lượng của âm thanh đó theo Story_Stage.
7. IF trình duyệt chặn phát âm thanh trước khi Player tương tác với trang, THEN THE Audio_System SHALL bắt đầu phát âm thanh tương ứng với Story_Stage hiện tại trong vòng 500 mili giây sau lần nhấp chuột, chạm hoặc nhấn phím đầu tiên của Player, mà không khởi động lại Story_Stage.
8. IF một tệp âm thanh không tải được, THEN THE Audio_System SHALL bỏ qua âm thanh đó, tiếp tục phát các âm thanh còn lại và không làm dừng hoặc chặn tiến trình của Story_Stage.
9. WHILE âm lượng hiệu ứng hoặc âm lượng tổng bằng 0, THE Audio_System SHALL tiếp tục tính mức âm lượng và nhịp tim theo Story_Stage ở tiêu chí 2, 3 và 10, để khi Player tăng âm lượng trở lại, âm thanh phát ở đúng mức của thời điểm hiện tại.
10. WHILE Fly_Brain đang kích hoạt, THE Audio_System SHALL phát tiếng vo ve của bộ não ruồi trên kênh hiệu ứng với mức âm lượng gấp 1,5 lần mức khi Fly_Brain không kích hoạt (giới hạn ở 100%) và tăng nhịp tim của Minh thêm 20 nhịp/phút so với mức của Story_Stage hiện tại, với cả hai thay đổi hoàn tất trong vòng 0,5 giây kể từ khi Fly_Brain bắt đầu kích hoạt và trở về mức của Story_Stage hiện tại trong vòng 1 giây kể từ khi Fly_Brain hết kích hoạt.
11. WHEN Lightning_Effect xảy ra, THE Audio_System SHALL phát tiếng sấm trên kênh hiệu ứng, bắt đầu trong khoảng từ 0,2 đến 2 giây sau chớp sáng của Lightning_Effect.

### Requirement 15: Phụ đề

**User Story:** Là Player, tôi muốn đọc phụ đề cho lời thoại và âm thanh quan trọng, để không bỏ lỡ nội dung truyện.

#### Acceptance Criteria

1. WHEN Minh có độc thoại nội tâm hoặc loa nội bộ phát giọng nói, THE Subtitle_System SHALL hiển thị phụ đề tiếng Việt có dấu, nội dung khớp từng từ với lời thoại tương ứng, trong vòng 200 ms kể từ thời điểm âm thanh bắt đầu phát.
2. THE Subtitle_System SHALL hiển thị mỗi dòng phụ đề trong thời gian bằng giá trị lớn hơn giữa 2 giây và thời lượng âm thanh tương ứng, và SHALL ẩn dòng phụ đề đó trong vòng 200 ms sau khi hết thời gian hiển thị; WHILE trò chơi ở trạng thái tạm dừng, thời gian hiển thị phụ đề SHALL được giữ nguyên và không bị đếm.
3. THE Subtitle_System SHALL hiển thị phụ đề căn giữa theo chiều ngang trong vùng 20% phía dưới màn hình, mỗi dòng tối đa 42 ký tự, chiều cao chữ tối thiểu 3% chiều cao khung nhìn, dùng chữ màu sáng trên nền tối bán trong suốt để đọc được trên mọi cảnh trong game.
4. WHEN một âm thanh được đánh dấu là âm thanh quan trọng trong kịch bản game (tiếng động gợi ý cốt truyện hoặc báo hiệu nguy hiểm) bắt đầu phát, THE Subtitle_System SHALL hiển thị mô tả âm thanh đó bằng tiếng Việt đặt trong ngoặc vuông (ví dụ: [tiếng bước chân]), áp dụng cùng quy tắc thời gian ở tiêu chí 2.
5. IF một phụ đề mới được kích hoạt trong khi đã có 2 dòng phụ đề đang hiển thị, THEN THE Subtitle_System SHALL gỡ dòng hiển thị lâu nhất và thêm dòng mới vào bên dưới, để không bao giờ có quá 2 dòng phụ đề trên màn hình cùng lúc.

### Requirement 16: Tạm dừng

**User Story:** Là Player, tôi muốn tạm dừng game khi cần, để không bị gián đoạn trải nghiệm.

#### Acceptance Criteria

1. WHEN Player nhấn phím Esc trong Story_Stage từ Intro đến Stage_CAM5 và Game chưa ở trạng thái tạm dừng, THE Game SHALL trong vòng 100 ms dừng toàn bộ logic, bộ đếm, hoạt ảnh và âm thanh (giá trị bộ đếm không thay đổi trong suốt thời gian tạm dừng), và hiển thị menu tạm dừng gồm đúng 3 lựa chọn theo thứ tự "Tiếp tục", "Cài đặt", "Về màn hình chính", với "Tiếp tục" được chọn sẵn.
2. WHILE menu tạm dừng đang hiển thị, THE Game SHALL bỏ qua mọi thao tác điều khiển gameplay (di chuyển camera, tương tác, phím tắt màn hình, phím F, phím R, phím Space và nhập Keypad) và chỉ phản hồi thao tác trên menu tạm dừng và phím Esc.
3. WHEN Player chọn "Tiếp tục" hoặc nhấn phím Esc trong khi menu tạm dừng đang hiển thị, THE Game SHALL đóng menu tạm dừng và trong vòng 200 ms khôi phục logic, hoạt ảnh, mọi bộ đếm và âm thanh từ đúng vị trí đã tạm dừng, với sai lệch bộ đếm không quá 100 ms so với giá trị lúc tạm dừng.
4. WHILE Jumpscare_Sequence, Twist_Sequence, Dodge_Window, Escape_Sequence hoặc Hidden_Ending_Sequence đang diễn ra, THE Game SHALL bỏ qua thao tác nhấn phím Esc và không lưu lại thao tác đó để tạm dừng sau khi sequence kết thúc.
5. WHEN Player chọn "Cài đặt" trong menu tạm dừng, THE Game SHALL mở Settings_Menu, giữ Game ở trạng thái tạm dừng, và quay lại menu tạm dừng khi Player đóng Settings_Menu.
6. WHEN Player chọn "Về màn hình chính" trong menu tạm dừng, THE Game SHALL dừng toàn bộ âm thanh, hủy tiến trình của lượt chơi hiện tại, đặt lại trạng thái theo Requirement 12 tiêu chí 2 và hiển thị Start_Screen trong vòng 1 giây.
7. IF tab trình duyệt bị ẩn hoặc cửa sổ Game mất focus trong Story_Stage từ Intro đến Stage_CAM5 và không có Jumpscare_Sequence, Twist_Sequence hay Dodge_Window nào đang diễn ra, THEN THE Game SHALL tự động tạm dừng và hiển thị menu tạm dừng như khi Player nhấn phím Esc.
8. WHILE Game ở trạng thái tạm dừng, THE Fly_Brain SHALL giữ nguyên thời gian kích hoạt còn lại và giá trị Mana_Bar, và tiếp tục giảm từ đúng giá trị đó khi Game được khôi phục theo tiêu chí 3.

### Requirement 17: Hiệu năng

**User Story:** Là Player, tôi muốn game chạy mượt, để jumpscare có thời điểm chính xác.

#### Acceptance Criteria

1. WHILE Player đang chơi (từ lúc rời Start_Screen đến khi End_Screen hiển thị), THE Game SHALL duy trì tốc độ khung hình trung bình tối thiểu 30 FPS trong mỗi khoảng đo 1 giây và không có khung hình nào kéo dài quá 100 mili giây, trên bản ổn định mới nhất của Chrome, Edge hoặc Firefox chạy trên máy desktop có GPU tích hợp, ở độ phân giải 1920x1080, kể cả khi Compound_Eye_Effect đang hiển thị.
2. IF trình duyệt không hỗ trợ WebGL khi trang được mở, THEN THE Game SHALL không tải tài nguyên, không hiển thị Start_Screen, và hiển thị thông báo lỗi nêu rõ game yêu cầu WebGL kèm danh sách trình duyệt được hỗ trợ (Chrome, Edge, Firefox).
3. WHEN trang được mở trên trình duyệt hỗ trợ WebGL, THE Game SHALL tải toàn bộ tài nguyên (mô hình 3D, texture, âm thanh) và chỉ hiển thị Start_Screen sau khi 100% tài nguyên đã tải xong.
4. WHILE tài nguyên đang được tải, THE Game SHALL hiển thị thanh tiến trình tải kèm phần trăm hoàn thành từ 0% đến 100%, cập nhật mỗi khi một tài nguyên tải xong.
5. IF một tài nguyên hình ảnh hoặc mô hình tải thất bại, hoặc quá trình tải kéo dài quá 60 giây, THEN THE Game SHALL dừng tải, không hiển thị Start_Screen, và hiển thị thông báo lỗi cho biết tải thất bại kèm nút "Thử lại" để tải lại các tài nguyên chưa tải xong. Tệp âm thanh tải thất bại được xử lý theo Requirement 14 tiêu chí 8.
6. WHEN Story_Director kích hoạt một sự kiện có cả âm thanh và hình ảnh, THE Story_Director SHALL bắt đầu phát âm thanh và hiển thị thay đổi hình ảnh của sự kiện đó với độ lệch tối đa 100 mili giây giữa hai thời điểm bắt đầu.

### Requirement 18: Ghi nhận lỗi trong quá trình phát triển

**User Story:** Là nhà phát triển, tôi muốn lỗi phát hiện trong quá trình phát triển được ghi tự động vào một file bugfix, để theo dõi và sửa lỗi có hệ thống.

#### Acceptance Criteria

1. THE Bug_Log SHALL là file Markdown duy nhất tại đường dẫn cố định `.kiro/bugfix-spec/bugfix.md` trong repo, tồn tại trước khi bắt đầu triển khai Story_Stage đầu tiên, và chứa một phần tiêu đề mô tả định dạng mục lỗi trước mục lỗi đầu tiên.
2. WHEN một lỗi được phát hiện trong quá trình phát triển, thuộc một trong ba loại: test thất bại, lỗi build, hoặc lỗi runtime ghi nhận trong debug mode, THE Dev_Workflow SHALL thêm một mục mới vào cuối Bug_Log trong cùng phiên làm việc mà lỗi được phát hiện, không sửa đổi hay xóa bất kỳ mục nào đã có.
3. THE Bug_Log SHALL lưu mỗi mục với đủ 7 trường: mã lỗi dạng `BUG-` theo sau là số thứ tự 3 chữ số tăng dần từ `BUG-001` và không tái sử dụng; ngày phát hiện định dạng YYYY-MM-DD; Story_Stage hoặc thành phần liên quan; mô tả từ 1 đến 500 ký tự; bước tái hiện gồm ít nhất 1 bước đánh số; mức độ nghiêm trọng là một trong Critical, High, Medium, Low; và trạng thái là một trong Open, Fixed, Won't Fix, mặc định là Open khi tạo.
4. WHEN một lỗi được sửa và test hoặc build liên quan chạy thành công, THE Dev_Workflow SHALL cập nhật trạng thái của mục có mã lỗi tương ứng trong Bug_Log từ Open thành Fixed, thêm ngày sửa định dạng YYYY-MM-DD và mô tả cách sửa từ 1 đến 500 ký tự, đồng thời giữ nguyên các trường còn lại của mục đó.
5. WHERE debug mode được bật, WHEN Game gặp lỗi runtime (exception không được bắt hoặc promise bị từ chối mà không được xử lý), THE Game SHALL ghi một dòng lỗi ra console của trình duyệt chứa thông điệp lỗi, Story_Stage hiện tại và dấu thời gian định dạng ISO 8601, rồi tiếp tục chạy Story_Stage hiện tại mà không dừng Game do bước ghi lỗi.
6. IF một lỗi mới có cùng loại, cùng Story_Stage hoặc thành phần và cùng thông điệp lỗi với một mục đang ở trạng thái Open trong Bug_Log, THEN THE Dev_Workflow SHALL không tạo mục mới mà ghi thêm ngày tái xuất hiện vào mục Open đã có.
7. IF Bug_Log không tồn tại hoặc không ghi được tại thời điểm cần thêm mục, THEN THE Dev_Workflow SHALL báo cho nhà phát triển một thông báo lỗi cho biết Bug_Log không ghi được kèm nội dung mục lỗi chưa được ghi, và không tạo file Bug_Log ở đường dẫn khác.
8. WHILE debug mode tắt, THE Game SHALL không ghi lỗi runtime kèm Story_Stage và dấu thời gian ra console của trình duyệt.

### Requirement 19: Chủ đề Halloween và tạo hình Creature

**User Story:** Là Player, tôi muốn bối cảnh mang không khí đêm Halloween với triển lãm Frankenstein, để câu chuyện có chủ đề rõ ràng và các ma-nơ-canh có lý do tồn tại.

#### Acceptance Criteria

1. WHEN Story_Stage Intro bắt đầu, THE Subtitle_System SHALL bắt đầu hiển thị, trong vòng 3 giây kể từ khi Intro bắt đầu, dòng giới thiệu chứa chuỗi "31/10 – Đêm Halloween" và nêu việc bảo tàng đang chuẩn bị triển lãm Halloween về Frankenstein và "khoa học hồi sinh", và giữ dòng giới thiệu này trên màn hình liên tục trong ít nhất 4 giây.
2. WHILE Story_Stage nằm trong khoảng từ Intro đến Stage_CAM5 (bao gồm cả hai đầu), THE Game SHALL phát Lightning_Effect (gồm chớp sáng đồng thời trong Control_Room và trên Camera_Feed của CAM 1, kèm tiếng sấm), với lần đầu tiên bắt đầu trong vòng 40 giây kể từ khi Intro bắt đầu và khoảng cách từ lúc bắt đầu một lần đến lúc bắt đầu lần kế tiếp của tiêu chí này nằm trong khoảng từ 15 đến 40 giây; các lần Lightning_Effect của Requirement 9 tiêu chí 2 và Requirement 10 tiêu chí 9 được phát thêm và không tính vào khoảng cách này.
3. WHEN một Creature hiện trong khung hình (trong Control_Room hoặc trên bất kỳ Camera_Feed nào), THE Game SHALL hiển thị Creature đó với đủ cả 3 đặc điểm: đường khâu nhìn thấy được ở cổ và ở các khớp không bị quần áo che, điện cực gắn ở cả hai thái dương, và da màu bầm đen và tím có nhiều lỗ với ít nhất 2 kích thước khác nhau kèm máu màu đỏ.
4. THE Game SHALL tạo hình mọi Creature khác với quái vật trong phim Universal năm 1931, cụ thể: không có đỉnh đầu phẳng, không có da màu xanh lá (sắc độ từ 75° đến 165°) ở bất kỳ vùng da nào, và không có khuôn mặt mô phỏng diễn viên Boris Karloff.
5. WHILE Story_Stage nằm trong khoảng từ Intro đến Stage_CAM5 (bao gồm cả hai đầu), THE Control_Room SHALL hiển thị Fly_Brain là lọ thủy tinh chứa bộ não ruồi ngâm trong dung dịch đặt trên bàn của Minh, kèm nhãn "Mẫu vật số 0" đọc được, sao cho cả lọ và nhãn nằm trọn trong khung hình khi góc nhìn ở hướng chính diện CRT_Console.
6. THE Game SHALL thể hiện Incognito chỉ qua ba hình thức: biệt danh "Incognito", bức chân dung ở CAM 3 có vùng mặt bị làm mờ đến mức không nhận ra mắt, mũi và miệng (chỉ chừa lại đôi con ngươi theo Requirement 8 tiêu chí 1), và chữ viết trong Logbook hoặc News_Board.
7. THE Game SHALL không hiển thị khuôn mặt không bị làm mờ của Incognito ở bất kỳ Story_Stage, Camera_Feed, Event_Feed hay End_Screen nào.

### Requirement 20: Kích hoạt bộ não ruồi (Fly_Brain)

**User Story:** Là Player, tôi muốn kích hoạt bộ não ruồi trong một khoảng thời gian ngắn, để phát hiện sự kiện và nhìn thấy những thứ mắt thường không thấy, với cái giá là áp lực tăng lên.

#### Acceptance Criteria

1. WHEN Player nhấn phím F trong khi Fly_Brain không kích hoạt, Mana_Bar ở 100% và Fly_Brain không bị khóa theo tiêu chí 11, THE Fly_Brain SHALL kích hoạt trong vòng 100 mili giây và duy trì kích hoạt trong đúng 10 giây thời gian chơi (không tính thời gian tạm dừng), với sai lệch không quá 0,1 giây.
2. WHILE Fly_Brain đang kích hoạt, THE Mana_Bar SHALL giảm tuyến tính từ 100% xuống 0% trong 10 giây kích hoạt, sao cho giá trị Mana_Bar bằng 100% × (thời gian kích hoạt còn lại / 10 giây) với sai lệch không quá 2 điểm phần trăm, và giữ nguyên giá trị trong suốt thời gian Game ở trạng thái tạm dừng.
3. WHEN 10 giây kích hoạt kết thúc, THE Fly_Brain SHALL hết kích hoạt, đặt Mana_Bar về 0% và gỡ toàn bộ hiệu ứng của tiêu chí 6, 7 và 8 trong vòng 0,5 giây.
4. IF Player nhấn phím F trong khi Fly_Brain đang kích hoạt, THEN THE Fly_Brain SHALL bỏ qua thao tác đó, tiếp tục kích hoạt, giữ nguyên thời gian kích hoạt còn lại và không phát âm thanh báo "rỗng" của tiêu chí 5.
5. IF Player nhấn phím F trong khi Fly_Brain không kích hoạt, Mana_Bar ở 0% và Fly_Brain không bị khóa theo tiêu chí 11, THEN THE Game SHALL giữ Fly_Brain ở trạng thái không kích hoạt, giữ Mana_Bar ở 0%, trong vòng 100 mili giây phát một âm thanh báo "rỗng" dài không quá 0,5 giây trên kênh hiệu ứng, và làm lọ Mana_Bar rung trong 0,3 đến 0,5 giây.
6. WHILE Fly_Brain đang kích hoạt, THE Camera_System SHALL hiển thị viền nổi bật trên màn hình CRT của mỗi camera có sự kiện đang chờ (camera liên quan đến Story_Stage hiện tại mà Event_Feed chưa phát xong) hoặc có Event_Feed đang phát, không hiển thị viền nổi bật trên các camera còn lại, và cập nhật viền (thêm khi Fly_Brain vừa kích hoạt hoặc sự kiện mới xuất hiện, gỡ khi Event_Feed của camera đó phát xong) trong vòng 0,5 giây kể từ khi trạng thái thay đổi.
7. WHILE Fly_Brain đang kích hoạt, THE Game SHALL hiển thị nội dung mực UV, gồm các UV_Passage theo Requirement 3 tiêu chí 11 và các Code_Fragment theo Requirement 22, với nội dung xuất hiện trong vòng 0,5 giây kể từ khi Fly_Brain kích hoạt.
8. WHILE Fly_Brain đang kích hoạt, THE Game SHALL hiển thị Compound_Eye_Effect lên toàn khung hình chơi, gồm lưới ô lục giác nhìn thấy được, độ bão hòa của cảnh giảm ít nhất 30% so với khi Fly_Brain không kích hoạt và lớp phủ sắc tím, tuân theo Requirement 13 tiêu chí 4 và 7, đồng thời hiển thị các chữ số Code_Fragment, UV_Passage, phụ đề và lời nhắc hành động phía trên lớp Compound_Eye_Effect, sao cho lưới lục giác và lớp phủ tím không che bất kỳ ký tự nào của các nội dung này.
9. THE Game SHALL hiển thị Mana_Bar trên HUD trong suốt các Story_Stage từ Intro đến Stage_CAM5 dưới dạng lọ thủy tinh chứa bộ não ruồi ngâm trong dung dịch, với chiều cao mực dung dịch bằng giá trị Mana_Bar nhân với chiều cao đầy của lọ, sai lệch không quá 5 điểm phần trăm.
10. THE Fly_Brain SHALL bắt đầu mỗi lượt chơi ở trạng thái không kích hoạt với Mana_Bar 100%, và Mana_Bar SHALL chỉ tăng khi Player tiêm Serum_Vial theo Requirement 21, không tự tăng theo thời gian trong bất kỳ trạng thái nào của Fly_Brain hay Game.
11. WHILE Game ở trạng thái tạm dừng, cảnh lộ khuôn mặt ở Requirement 3 tiêu chí 5 đang phát, Jumpscare_Sequence, Twist_Sequence, Escape_Sequence hoặc Hidden_Ending_Sequence đang diễn ra, hoặc Story_Stage là End, THE Fly_Brain SHALL bỏ qua thao tác phím F và phím R mà không thay đổi trạng thái Fly_Brain, giá trị Mana_Bar, Vial_Counter, không phát âm thanh báo "rỗng" và không lưu lại thao tác đó để thực hiện sau khi trạng thái khóa kết thúc.
12. WHEN Jumpscare_Sequence, Twist_Sequence hoặc Escape_Sequence bắt đầu trong khi Fly_Brain đang kích hoạt, THE Fly_Brain SHALL hết kích hoạt và đặt Mana_Bar về 0% trong vòng 100 mili giây, và gỡ toàn bộ hiệu ứng của tiêu chí 6, 7 và 8 trong vòng 0,5 giây.
13. WHEN cảnh lộ khuôn mặt ở Requirement 3 tiêu chí 5 bắt đầu trong khi Fly_Brain đang kích hoạt, THE Fly_Brain SHALL tiếp tục kích hoạt và tiếp tục giảm Mana_Bar theo tiêu chí 2.
14. WHERE Player không kích hoạt Fly_Brain lần nào trong lượt chơi, THE Story_Director SHALL vẫn đưa Player đi hết nhánh kết thúc thường từ Intro đến End thông qua các Trigger_Condition, Hint_System và Fallback_Timer của Requirement 5.
15. WHEN Mana_Bar đạt 0%, THE Game SHALL chuyển lọ Mana_Bar sang trạng thái "cháy cầu chì" có khói bốc lên trong vòng 0,5 giây và giữ trạng thái này cho đến khi Mana_Bar được nạp lại theo Requirement 21; WHEN Mana_Bar được nạp lại, THE Game SHALL gỡ trạng thái "cháy cầu chì" và khói trong vòng 0,5 giây.

### Requirement 21: Serum_Vial và nạp năng lượng

**User Story:** Là Player, tôi muốn tìm các lọ huyết thanh giấu trong phòng để nạp lại bộ não ruồi, để có đủ năng lượng tìm mã tắt nếu tôi khám phá kỹ.

#### Acceptance Criteria

1. WHEN một lượt chơi bắt đầu, THE Control_Room SHALL đặt đúng 4 Serum_Vial ở 4 vị trí giấu cố định: trong ngăn kéo bàn của Minh, phía sau Staff_Photo, bên dưới Logbook và ghim phía sau News_Board, mỗi Serum_Vial có một phần nhỏ lộ ra (nắp lọ hoặc góc lọ) nhìn thấy được mà không cần mở chế độ xem cận cảnh của bất kỳ Interactable nào, để có thể được làm nổi bật như một Interactable riêng theo Requirement 2 tiêu chí 4.
2. WHEN Player tương tác với một Serum_Vial chưa được nhặt, THE Game SHALL gỡ Serum_Vial đó khỏi vị trí giấu, tăng Vial_Counter thêm 1 trong vòng 0,5 giây, phát âm thanh nhặt đồ trên kênh hiệu ứng và ngừng làm nổi bật vị trí giấu đó như một Interactable.
3. THE Game SHALL hiển thị Vial_Counter bằng số nguyên từ 0 đến 4 ngay cạnh Mana_Bar trên HUD, với giá trị 0 khi bắt đầu mỗi lượt chơi, và cập nhật số hiển thị trong vòng 0,5 giây sau mỗi lần Vial_Counter thay đổi.
4. WHEN Player nhấn phím R trong khi Fly_Brain không kích hoạt, Mana_Bar ở 0%, Vial_Counter lớn hơn 0, không có lần tiêm Serum_Vial nào đang diễn ra và Fly_Brain không bị khóa theo Requirement 20 tiêu chí 11, THE Game SHALL giảm Vial_Counter đi đúng 1, phát hoạt ảnh và âm thanh tiêm huyết thanh, và nạp Mana_Bar từ 0% lên 100% trong vòng 1 giây kể từ lúc nhấn phím.
5. IF Player nhấn phím R trong khi Fly_Brain đang kích hoạt hoặc Mana_Bar lớn hơn 0%, THEN THE Game SHALL bỏ qua thao tác đó, giữ nguyên Vial_Counter và Mana_Bar, và không phát hoạt ảnh hay âm thanh tiêm huyết thanh.
6. THE Game SHALL cung cấp trong mỗi lượt chơi tổng cộng tối đa đúng 5 lần kích hoạt Fly_Brain đầy đủ (mỗi lần kéo dài 10 giây theo Requirement 20 tiêu chí 1): 1 lần từ Mana_Bar 100% lúc bắt đầu và 4 lần từ 4 Serum_Vial, và Mana_Bar SHALL không tăng theo bất kỳ cách nào khác trong lượt chơi.
7. IF Player tương tác với vị trí giấu của một Serum_Vial đã được nhặt, THEN THE Game SHALL giữ nguyên Vial_Counter, không tạo thêm Serum_Vial và không phát âm thanh nhặt đồ.
8. IF Player nhấn phím R trong khi Fly_Brain không kích hoạt, Mana_Bar ở 0% và Vial_Counter bằng 0, THEN THE Game SHALL bỏ qua thao tác đó, giữ nguyên Vial_Counter và Mana_Bar, và phát âm thanh báo "rỗng" ngắn trên kênh hiệu ứng.
9. WHILE một lần tiêm Serum_Vial đang diễn ra (từ lúc nhấn phím R hợp lệ đến khi Mana_Bar đạt 100%), THE Game SHALL bỏ qua mọi lần nhấn phím R tiếp theo, giữ nguyên Vial_Counter và không bắt đầu lần tiêm thứ hai.

### Requirement 22: Code_Fragment trên các camera

**User Story:** Là Player, tôi muốn phát hiện các chữ số bí mật trên Creature bằng bộ não ruồi, để ghép thành mã tắt hệ thống đồng hóa.

#### Acceptance Criteria

1. THE Game SHALL định nghĩa Shutdown_Code gồm 4 chữ số, mỗi chữ số từ 0 đến 9, cố định trong mỗi bản build, trong đó chữ số thứ 1 đến thứ 4 lần lượt là Code_Fragment của CAM 1, CAM 2, CAM 3 và CAM 4.
2. WHILE Fly_Brain đang kích hoạt và Event_Feed của CAM 1, CAM 2 hoặc CAM 3 đang phát, hoặc Fly_Brain đang kích hoạt và CAM 4 là Active_Camera trong Stage_CAM4 trước khi sự kiện quay đầu bắt đầu, THE Camera_System SHALL hiển thị Code_Fragment của camera đó tại vị trí quy định (CAM 1: cổ tay cánh tay Creature; CAM 2: bảng tên của người bảo vệ tiền nhiệm; CAM 3: bên dưới lớp sơn bức chân dung Incognito; CAM 4: lưng của một Creature), với chữ số không bị vật thể khác trong khung hình che khuất và có chiều cao tối thiểu 5% chiều cao khung hình camera khi xem trên Active_Camera.
3. WHILE Fly_Brain không kích hoạt, THE Camera_System SHALL không hiển thị Code_Fragment của bất kỳ camera nào, kể cả khi Event_Feed của camera đó đang phát.
4. WHEN Code_Fragment của một camera đã được hiển thị liên tục trên Active_Camera theo tiêu chí 2 trong tối thiểu 1 giây, THE Game SHALL ghi nhận Code_Fragment đó là đã thu thập và hiển thị chữ số đó tại vị trí tương ứng của camera trong Code_Notebook trong vòng 0,5 giây sau mốc 1 giây đó.
5. IF Code_Fragment ngừng hiển thị trên Active_Camera trước khi đủ 1 giây liên tục (do Fly_Brain tắt, Player chuyển sang camera khác, Event_Feed kết thúc hoặc sự kiện quay đầu của CAM 4 bắt đầu), THEN THE Game SHALL không ghi nhận Code_Fragment đó là đã thu thập và SHALL tính lại thời gian hiển thị từ 0 ở lần hiển thị tiếp theo.
6. THE Code_Notebook SHALL hiển thị 4 ô theo thứ tự CAM 1, CAM 2, CAM 3, CAM 4, mỗi ô hiển thị chữ số của Code_Fragment đã thu thập hoặc dấu "_" khi Code_Fragment của camera đó chưa được thu thập.
7. IF Code_Fragment của một camera chỉ được hiển thị trên một màn hình CRT không phải Active_Camera, THEN THE Game SHALL không ghi nhận Code_Fragment đó là đã thu thập, bất kể thời gian hiển thị trên màn hình đó.
8. WHEN Fallback_Timer kích hoạt sự kiện của Stage_CAM1, Stage_CAM2, Stage_CAM3 hoặc Stage_CAM4, THE Camera_System SHALL áp dụng tiêu chí 2, 3, 4 và 5 cho Event_Feed được kích hoạt, để Player vẫn thu thập được Code_Fragment nếu Fly_Brain đang kích hoạt.
9. WHEN một Code_Fragment đã được ghi nhận là đã thu thập, THE Game SHALL giữ nguyên chữ số đó trong Code_Notebook, không thay đổi khi Code_Fragment đó được hiển thị lại, cho đến khi lượt chơi được đặt lại theo Requirement 12 tiêu chí 2 hoặc 3.

### Requirement 23: Keypad và mã tắt

**User Story:** Là Player, tôi muốn nhập mã tắt trên bàn điều khiển trước khi quay lại, để vô hiệu hóa máy phát Tesla và có cơ hội sống sót.

#### Acceptance Criteria

1. WHILE Story_Stage là Stage_CAM5 và hành động "Quay lại" chưa diễn ra, WHEN Player tương tác (chuột trái hoặc phím E) lên Keypad, THE CRT_Console SHALL mở Keypad trong vòng 0,5 giây, hiển thị các phím số 0 đến 9, phím xóa, phím xác nhận, nút đóng và ô hiển thị tối đa 4 chữ số đã nhập. Ô hiển thị SHALL hiện các chữ số còn giữ lại từ lần mở trước, hoặc hiện "ĐỒNG HÓA: ĐÃ HỦY" nếu Shutdown_Code đã được nhập đúng.
2. IF Player tương tác với Keypad khi Story_Stage không phải Stage_CAM5 hoặc sau khi hành động "Quay lại" đã diễn ra, THEN THE CRT_Console SHALL giữ Keypad đóng, hiển thị chữ "KHÓA" trên Keypad trong 1 giây, và không thay đổi các chữ số đã nhập hay trạng thái Shutdown_Code.
3. WHILE Keypad đang mở, THE Keypad SHALL nhận chữ số từ phím số 0 đến 9 (hàng phím số hoặc bàn phím số) hoặc từ click chuột lên phím số của Keypad, thêm mỗi chữ số vào cuối ô hiển thị theo đúng thứ tự nhập, bỏ qua chữ số thứ 5 trở đi, và xóa đúng 1 chữ số cuối mỗi lần Player nhấn phím Backspace hoặc phím xóa (không thay đổi gì khi ô hiển thị đang trống). Trong lúc đó Camera_System SHALL không đổi Active_Camera theo phím số.
4. WHEN Player xác nhận (phím Enter hoặc phím xác nhận của Keypad) một dãy 4 chữ số trùng với Shutdown_Code ở cả 4 vị trí theo thứ tự nhập, THE CRT_Console SHALL hiển thị "ĐỒNG HÓA: ĐÃ HỦY" trong vòng 0,5 giây và ghi nhận Shutdown_Code đã được nhập đúng. Đồng thời THE Tesla_Generator SHALL ngừng hoạt động: cuộn Tesla trên CAM 4 tắt sáng và tiếng ù điện của Tesla_Generator dừng trong vòng 1 giây.
5. IF Player xác nhận một dãy 4 chữ số khác Shutdown_Code ở ít nhất 1 vị trí, THEN THE Keypad SHALL phát tiếng còi báo lỗi, hiển thị trạng thái lỗi trong 0,5 đến 1 giây (ô hiển thị nhấp nháy kèm chữ "SAI"), bỏ qua mọi chữ số và lệnh xác nhận nhập trong thời gian hiển thị lỗi, sau đó xóa dãy đã nhập về trống. Keypad SHALL cho phép Player nhập lại không giới hạn số lần cho đến khi hành động "Quay lại" diễn ra.
6. IF Player xác nhận khi đã nhập 0 đến 3 chữ số, THEN THE Keypad SHALL giữ nguyên dãy đã nhập, không kiểm tra mã, không hiển thị trạng thái lỗi của tiêu chí 5, và phát một tiếng bíp báo lỗi dài không quá 0,3 giây, khác với tiếng còi báo lỗi của tiêu chí 5.
7. THE Keypad SHALL chấp nhận Shutdown_Code đúng bất kể Player đã thu thập bao nhiêu Code_Fragment (từ 0 đến 4), bao gồm trường hợp Player đoán đúng mã mà không thu thập Code_Fragment nào.
8. WHILE Shutdown_Code đã được nhập đúng trong lượt chơi hiện tại, THE Keypad SHALL giữ hiển thị "ĐỒNG HÓA: ĐÃ HỦY", bỏ qua mọi chữ số, lệnh xóa và lệnh xác nhận, và giữ Tesla_Generator ở trạng thái ngừng hoạt động cho đến khi trạng thái được đặt lại theo Requirement 12 tiêu chí 2 hoặc 3.
9. WHILE Keypad đang mở, THE Game SHALL tiếp tục đếm thời gian 8 giây của Requirement 10 tiêu chí 13 và đếm thời gian của Hint_System và Fallback_Timer mà không dừng hay đặt lại, và SHALL tiếp tục nhận thao tác "Quay lại" của Player, xử lý theo Requirement 10 tiêu chí 4.
10. WHEN Player bấm nút đóng của Keypad, THE Game SHALL đóng Keypad trong vòng 0,5 giây, giữ các chữ số đã nhập và trạng thái Shutdown_Code, và đưa Player về đúng góc nhìn Control_Room trước khi mở Keypad.

### Requirement 24: Thoát khỏi phòng bảo vệ (Escape_Sequence)

**User Story:** Là Player, tôi muốn Minh chạy thoát ra khỏi phòng bảo vệ sau khi né được Creature, để chiến thắng chỉ đến khi thực sự rời khỏi nơi nguy hiểm.

#### Acceptance Criteria

1. WHEN Story_Director chuyển sang Escape, THE Game SHALL bắt đầu Escape_Sequence trong vòng 0,5 giây, với tổng thời lượng cố định 8 giây (sai lệch không quá 0,1 giây), tính từ khung hình đầu tiên đến khung hình cuối cùng của Escape_Sequence, giống nhau ở mọi lượt chơi.
2. WHILE Escape_Sequence đang diễn ra, THE Game SHALL hiển thị từ góc nhìn thứ nhất của Minh bốn đoạn theo đúng thứ tự sau, không chồng lấn và không bỏ đoạn nào, mỗi đoạn hiển thị ít nhất 1 giây: (a) Minh chạy ra khỏi cửa phòng bảo vệ, (b) Creature bò theo phía sau trong khung nhìn ngoảnh lại, (c) Minh chạy qua hành lang CAM 2, (d) Minh đi qua cổng ra của triển lãm.
3. WHILE Escape_Sequence đang diễn ra, THE Game SHALL hiển thị Creature luôn ở phía sau Minh và không chạm vào Minh trong bất kỳ khung hình nào.
4. WHILE Escape_Sequence đang diễn ra, THE Game SHALL bỏ qua mọi thao tác bàn phím (kể cả phím Space), chuột và chạm của Player; các thao tác này không bỏ qua, không tạm dừng, không làm thay đổi thứ tự hay thời lượng của Escape_Sequence.
5. THE Game SHALL bắt đầu Hidden_Ending_Sequence chỉ sau khi Escape_Sequence đã hiển thị đủ đoạn (a) Minh chạy ra khỏi cửa phòng bảo vệ và đoạn (d) Minh đi qua cổng ra của triển lãm theo tiêu chí 2, và THE Game SHALL không bắt đầu Jumpscare_Sequence hay Twist_Sequence trong lượt chơi đó kể từ khi Story_Director chuyển sang Escape.
6. WHEN Escape_Sequence kết thúc, THE Game SHALL bắt đầu Hidden_Ending_Sequence trong vòng 0,5 giây, trong khi Story_Director giữ Story_Stage Escape theo Requirement 5 tiêu chí 16.

### Requirement 25: Kết thúc ẩn – "Mẫu vật #47: Chưa hoàn tất"

**User Story:** Là Player, tôi muốn kết thúc ẩn là một chiến thắng chỉ được một nửa với dấu hiệu rùng rợn, để phần thưởng cho việc khám phá vẫn giữ được chất kinh dị.

#### Acceptance Criteria

1. THE Hidden_Ending_Sequence SHALL có tổng thời lượng cố định 20 giây (sai lệch không quá ±0,5 giây) ở mọi lượt chơi, tính từ thời điểm 0 giây khi Hidden_Ending_Sequence bắt đầu đến thời điểm màn hình đen hoàn toàn trước khi chuyển sang End_Screen; mọi mốc thời gian trong Requirement này được tính từ thời điểm 0 giây đó.
2. WHEN Hidden_Ending_Sequence bắt đầu, THE Game SHALL hiển thị ngay từ giây 0 cảnh bình minh ngày 1/11 tại cổng bảo tàng từ góc nhìn của CAM 1, với dấu thời gian trên lớp phủ camera thuộc khoảng từ 05:30:00 đến 06:30:00, không có hạt mưa hay âm thanh mưa, và giữ góc nhìn CAM 1 này cho đến khi màn hình bắt đầu tối dần theo tiêu chí 6.
3. WHILE Hidden_Ending_Sequence đang ở khoảng từ giây 2 đến giây 7, THE Game SHALL hiển thị cánh tay Creature trong bụi cây chậm rãi vẫy chào tạm biệt, gồm ít nhất 2 lần vẫy qua lại trong thời gian ít nhất 3 giây, và cánh tay Creature SHALL không xuất hiện trước giây 2.
4. WHILE Hidden_Ending_Sequence đang diễn ra, THE Audio_System SHALL phát tiếng vo ve của bộ não ruồi liên tục, được xử lý để nghe như phát ra từ bên trong đầu Minh (âm lượng bằng nhau ở kênh trái và kênh phải, có lọc trầm), bắt đầu trong vòng 1 giây kể từ giây 0, kéo dài không ngắt quãng cho đến khi màn hình đen hoàn toàn, và dừng trước hoặc đúng lúc End_Screen hiển thị.
5. WHILE Hidden_Ending_Sequence đang diễn ra, kể cả trong 2 giây tối dần ở tiêu chí 6, THE Game SHALL bỏ qua mọi thao tác bàn phím, chuột và chạm của Player, gồm cả phím chuyển camera và phím mở Settings_Menu, và không thay đổi góc nhìn hay trạng thái Story_Stage vì các thao tác đó.
6. WHEN Hidden_Ending_Sequence đạt giây 18, THE Game SHALL làm tối dần màn hình đến đen hoàn toàn trong 2 giây (kết thúc ở giây 20); WHEN màn hình đã đen hoàn toàn, THE Story_Director SHALL coi Hidden_Ending_Sequence là đã kết thúc và chuyển sang End theo Requirement 5 tiêu chí 8 trong vòng 1 giây.
7. IF Audio_System không phát được âm thanh trong Hidden_Ending_Sequence (ví dụ trình duyệt chặn phát âm thanh), THEN THE Game SHALL vẫn chạy phần hình ảnh với đúng các mốc thời gian ở tiêu chí 1 đến 6 và 8 đến 9, vẫn chuyển sang End_Screen, không dừng lại và không hiện thông báo lỗi.
8. WHILE Hidden_Ending_Sequence đang ở khoảng từ giây 7 đến giây 12, THE Game SHALL hiển thị Minh gãi cổ tay đang ngứa và sau đó một lỗ nhỏ xuất hiện trên da cổ tay của Minh, với lỗ nhỏ nằm trong khung nhìn liên tục ít nhất 2 giây; cảnh gãi cổ tay SHALL bắt đầu sau khi cánh tay Creature ở tiêu chí 3 đã ngừng vẫy.
9. WHEN Hidden_Ending_Sequence đạt giây 12 (sai lệch không quá ±0,5 giây), THE Game SHALL hiển thị dòng chữ "THE MATRIX IN THE FLY – Mẫu vật #47: TRẠNG THÁI CHƯA HOÀN TẤT" và giữ dòng chữ này hiển thị liên tục, đọc được trên nền cảnh, ít nhất 4 giây và cho đến khi màn hình bắt đầu tối dần ở giây 18.

## Open Questions

- Nguồn tài sản (asset) 3D/2D và giọng tổng hợp: tự làm, dùng asset miễn phí, hay dùng hình ảnh 2D/video cho Camera_Feed.

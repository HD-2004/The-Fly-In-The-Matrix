# Automated Rigging Pipeline

Công cụ: Blender 5 (`D:\Blender\blender.exe`, headless), Python + numpy. Không có tool ngoài.

## Chạy
```
blender -b -P tools/rig/analyze.py                      # phân loại A-F -> asset-src/rig/analysis.json
blender -b -P tools/rig/rig_char.py -- c00 --shots      # rig 1 mesh, xuất public/assets/rigged/c00.glb
blender -b -P tools/rig/rig_char.py -- creepy_mannequin --weights rigid
node tools/rig/check_glb.mjs public/assets/rigged/*.glb  # kiểm tra GLB
```
Cấu hình từng mesh: `tools/rig/chars.json` (`_default` + override). Mỗi mesh chạy một lần, tuần tự (RAM).

## Các bước (rig_char.py)
1. Import, join, remove doubles, đếm component và cạnh non-manifold.
2. Landmark theo mặt cắt (neck = chỗ hẹp nhất, cột tay, tâm đầu), có `override`.
3. Armature 19 xương: Root, Pelvis, Spine, Chest, Neck, Head, Clavicle/UpperArm/Forearm/Hand/Thigh/Shin/Foot (L/R).
4. Skin: ARMATURE_AUTO trước; loại nếu >1% vertex chưa có weight, leak L/R >0.08 hoặc legs_cross >0.12. Khi loại, dùng weight geodesic (Dijkstra theo cạnh từ seed 15-85% xương). Lớp C (mannequin): mỗi mảnh rời nhận xương có >=75% phiếu; mảnh nối qua khớp giữ weight mềm. Tối đa 4 influence, chuẩn hóa.
5. Action: Idle(48f), Walk(24f), Reach(24f), Lunge(12f), Turn(24f). `walk_speed` lưu trong armature extras.
6. Đo biến dạng, render ảnh QA (`--shots`), lưu `.blend` + `report.json`, xuất GLB.

## Tích hợp Three.js (src/world3d.js)
- Tải `rigged/<id>.glb` trước, lỗi thì dùng bản tĩnh `chars/` hoặc `props/`.
- `cloneSkinned` (SkeletonUtils) cho mỗi tượng; SkinnedMesh `frustumCulled=false`.
- CAM 4: xương `Head` bám `faceAnchor` (`syncHeadBones`).
- be2: mannequin dùng AnimationMixer; pose Walk theo quãng đường đi (không trượt chân), Reach ở t 3.2-4.

## Rollback
Xóa `public/assets/rigged/` (runtime tự fallback về GLB tĩnh) hoặc `git revert` commit rig. Asset gốc không bị sửa.

## Chưa làm
Tượng 0 (rìu) và 2 (ngựa) vẫn dựng bằng code; Minh (`security_male.glb`, đã có Bip01), tượng sáp CAM 2, knight, Roaming_Scare, Painting_Woman chưa chuyển. Chưa đo perf bằng perf.js.

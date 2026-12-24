---
status: accepted
date: 2026-12-24
---

# 0004: Hồ sơ lưu trên thiết bị, ghép theo mức nới dần

## Bối cảnh

Yêu cầu: người dùng có nickname, slogan, avatar, tuổi, ngôn ngữ, chủ đề, và được ghép theo khoảng tuổi, ngôn ngữ, chủ đề. App vẫn phải ẩn danh, miễn phí, và ghép nhanh khi còn ít người dùng.

## Quyết định

- Hồ sơ lưu trên thiết bị và gửi kèm mỗi lần tìm. Server chỉ giữ trong bộ nhớ.
- Ghép theo mức: 10 giây đầu đòi đủ điều kiện, sau đó bỏ dần chủ đề, rồi tuổi. Ngôn ngữ chỉ bỏ khi người dùng đồng ý.
- Avatar chọn từ bộ emoji có sẵn. Chủ đề chọn từ danh sách cố định.
- Giữ giới hạn 18+. Không lọc từ cấm.

## Đã loại

- **Tài khoản và hồ sơ lưu trên server:** mất tính ẩn danh, phải bảo vệ dữ liệu cá nhân, và cần đăng nhập.
- **Lọc cứng theo mọi điều kiện:** ít người online thì người dùng chờ mãi.
- **Tải ảnh avatar:** rủi ro ảnh nhạy cảm hoặc ảnh người khác, cần nơi lưu và người kiểm duyệt.
- **Chủ đề gõ tự do:** khó so khớp và dễ bị dùng để quảng cáo.
- **Mở cho người dưới 18 tuổi**, kể cả khi tách nhóm riêng: An chọn giữ 18+.
- **Bộ lọc từ cấm cho nickname và slogan:** An không muốn hệ thống quá khắt khe; dựa vào báo cáo.

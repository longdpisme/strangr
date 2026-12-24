---
status: accepted
date: 2026-12-24
---

# 0006: Lọc theo giới tính hai chiều, không bao giờ nới

## Bối cảnh

[spec-profile](spec-profile.md) ban đầu không lọc theo giới tính. An muốn người dùng khai giới tính và chọn gặp Nam, Nữ hay Tất cả.

Ở các app chat ẩn danh, số người chọn gặp Nữ thường nhiều hơn hẳn số nữ đang chờ. Người chọn Nữ vì thế có thể chờ lâu.

## Quyết định

- Hồ sơ có `gender`: `male`, `female` hoặc không khai. Lựa chọn có `meet`: `male`, `female` hoặc `any`, mặc định `any`.
- Ghép hai chiều: mỗi bên phải thỏa `meet` của bên kia. Người không khai và client cũ chỉ gặp người chọn `any`.
- Điều kiện giới tính đúng ở mọi mức, không nới theo thời gian chờ như tuổi và chủ đề.
- Khi đang lọc mà chờ quá 30 giây, màn chờ gợi ý "Gặp tất cả". Người dùng tự quyết.
- Giới tính không gửi cho người kia, giống tuổi.

## Đã loại

- **Nới sau 60 giây** như các điều kiện khác: người chọn Nữ vẫn hay gặp nam, nên bộ lọc mất ý nghĩa và mất lòng tin.
- **Thêm lựa chọn giới tính khác**: để trống đã đủ cho người không muốn khai, và giữ bộ lọc đơn giản.
- **Hiển thị giới tính cho người kia**: bộ lọc đã đảm bảo điều đó; gửi thêm chỉ làm lộ dữ liệu.

## Hệ quả

- Giới tính là tự khai, không kiểm chứng được. Ai khai sai thì người kia báo cáo hoặc rời đi.
- Người chọn Nữ có thể chờ lâu khi ít người online.

## Khi nào xem lại

Khi số liệu cho thấy phần lớn người lọc giới tính bỏ đi trước khi được ghép.

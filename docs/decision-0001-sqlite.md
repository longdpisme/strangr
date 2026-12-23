---
status: accepted
date: 2026-12-24
---

# 0001: Một server, trạng thái trong bộ nhớ, SQLite cho dữ liệu cần giữ

## Bối cảnh

v1 cần ghép cặp và chuyển tin nhắn theo thời gian thực, nhưng rất ít dữ liệu phải giữ lại. Ưu tiên là làm nhanh và vận hành đơn giản.

## Quyết định

- Chạy đúng một server.
- Hàng đợi, phòng chat và danh sách đang online nằm trong bộ nhớ của server.
- SQLite chỉ lưu báo cáo (kèm đoạn chat bị báo cáo), lượt chặn và lệnh cấm.
- Phần ghép cặp và phần lưu trữ nằm sau hai interface riêng, để thay được mà không đổi API.

## Đã loại

- **Redis + PostgreSQL ngay từ đầu:** thêm hai dịch vụ phải vận hành khi chưa có nhu cầu chạy nhiều server.

## Hệ quả

- Khởi động lại hoặc deploy sẽ ngắt mọi cuộc chat đang diễn ra; client phải tự kết nối lại.
- Cần nơi chạy có ổ đĩa cố định. Nền tảng serverless không phù hợp.
- Sức chứa bị giới hạn bởi một máy, chưa đo tải thật.

## Khi nào xem lại

Khi cần chạy từ hai server trở lên. Khi đó cân nhắc Redis cho ghép cặp và PostgreSQL cho lưu trữ, bằng một decision mới thay thế file này.

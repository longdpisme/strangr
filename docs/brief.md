# Brief: strangr

Chat ẩn danh 1-1. Mở lên là chat được ngay với một người lạ được ghép ngẫu nhiên, không cần tài khoản.

File này nói dự án làm gì và không làm gì. Chi tiết từng tính năng nằm trong `spec-*.md`, lý do của các lựa chọn nằm trong `decision-*.md`.

## Người dùng

Người từ 18 tuổi, muốn trò chuyện nhanh với người lạ mà không để lộ danh tính.

## Luồng chính

1. Người dùng bấm "Tìm".
2. Server ghép ngẫu nhiên với một người cũng đang tìm.
3. Hai người nhắn tin văn bản theo thời gian thực.
4. Mỗi người có thể bỏ qua để sang người khác, hoặc rời đi.
5. Khi một bên rời đi hoặc mất kết nối, bên còn lại được báo.

## Phạm vi v1

Chỉ có server và API, chưa có giao diện.

- Phiên ẩn danh, không đăng ký.
- Ghép ngẫu nhiên hoàn toàn.
- Chat văn bản qua WebSocket; các việc còn lại qua REST.
- Bỏ qua, rời đi, báo khi đối phương ngắt kết nối.
- Chặn, báo cáo và giới hạn tần suất.
- Xác nhận từ 18 tuổi trước khi chat.

## Quyền riêng tư

- Tin nhắn chỉ được chuyển tiếp, không lưu lại.
- Ngoại lệ duy nhất: đoạn chat bị báo cáo được lưu để xử lý vi phạm.

## Ngoài phạm vi v1

- Tài khoản, hồ sơ, danh sách bạn bè, lịch sử chat.
- Ghép theo sở thích, giới tính hay vị trí.
- Ảnh, giọng nói, video, chat nhóm.
- Chạy nhiều server.

## Sau v1

Web, iOS và Android nằm cùng repo này và dùng chung API của server.

## Công nghệ

TypeScript, Node.js, Fastify, WebSocket thuần, SQLite, Docker. Xem [decision-0001](decision-0001-sqlite.md).

## Chưa chốt

- Người dùng ở Việt Nam hay toàn cầu? Ảnh hưởng đến ngôn ngữ, nơi đặt server và quy định pháp lý.
- Đoạn chat bị báo cáo gồm bao nhiêu tin nhắn và được giữ bao lâu?

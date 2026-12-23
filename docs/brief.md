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

Server, API và một giao diện web đơn giản bằng tiếng Việt. Chi tiết: [spec-chat](spec-chat.md).

- Phiên ẩn danh, không đăng ký.
- Ghép ngẫu nhiên hoàn toàn.
- Chat văn bản qua WebSocket; các việc còn lại qua REST.
- Bỏ qua, rời đi, báo khi đối phương ngắt kết nối.
- Chặn, báo cáo và giới hạn tần suất.
- Xác nhận từ 18 tuổi trước khi chat.

## Quyền riêng tư

- Tin nhắn chỉ được chuyển tiếp và giữ tạm trong bộ nhớ, không ghi xuống đĩa.
- Ngoại lệ duy nhất: đoạn chat bị báo cáo được lưu để xử lý vi phạm.

## Ngoài phạm vi v1

- Tài khoản, hồ sơ, danh sách bạn bè, lịch sử chat.
- Ghép theo sở thích, giới tính hay vị trí.
- Ảnh, giọng nói, video, chat nhóm.
- Chạy nhiều server.

## Sau v1

iOS và Android nằm cùng repo này và dùng chung API với web.

## Công nghệ

TypeScript, Node.js, Fastify, WebSocket thuần, SQLite, React, Docker. Lý do: [0001](decision-0001-sqlite.md), [0002](decision-0002-web-ui.md), [0003](decision-0003-render-turso.md).

Toàn bộ hệ thống phải chạy miễn phí và đăng ký không cần thẻ trong giai đoạn dùng thử.

## Chưa chốt

- Người dùng ở Việt Nam hay toàn cầu? Đang giả định Việt Nam trước.
- **Pháp lý, cần hỏi luật sư trước khi mở công khai ở Việt Nam.** [Nghị định 147/2024](https://luatvietnam.vn/tin-van-ban-moi/tu-25-12-2024-tai-khoan-mang-xa-hoi-da-xac-thuc-bang-so-dien-thoai-moi-duoc-dang-bai-186-99855-article.html) yêu cầu tài khoản mạng xã hội xác thực số điện thoại mới được đăng và chia sẻ thông tin, và [yêu cầu giấy phép](https://assets.kpmg.com/content/dam/kpmg/vn/pdf/Legal-Update/2025/02/decree-147-on-internet-services-vi.pdf) từ 10.000 lượt truy cập hoặc 1.000 người dùng mỗi tháng. Chưa rõ chat 1-1 ẩn danh có thuộc diện này không. Nếu có, cách làm không cần tài khoản phải thay đổi.

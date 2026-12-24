# Spec: Lưu cuộc chat trên thiết bị

## Yêu cầu

- Người dùng tự bấm lưu một cuộc chat để đọc lại sau. Không tự động lưu.
- Cuộc chat được lưu trên thiết bị của người bấm. Server không lưu gì thêm.
- Người kia được báo là cuộc chat đã bị lưu, vì app hứa tin nhắn không bị lưu lại.
- Xem danh sách cuộc chat đã lưu, mở đọc lại, xóa từng cái hoặc xóa hết.
- Chưa có: đồng bộ qua tài khoản Google. Khi làm sẽ cần spec riêng và mã hóa để server không đọc được.

## Design

### Lưu

- Bấm "Lưu cuộc chat" trong menu `⋮`, khi đang chat hoặc đã kết thúc mà chưa rời màn hình.
- Từ lúc bấm, client giữ cả cuộc chat, kể cả tin trước đó và tin đến sau, cho đến khi cuộc chat kết thúc.
- Mỗi cuộc chat lưu: hồ sơ người kia lúc đó (nickname, slogan, avatar), chủ đề chung, các tin (người gửi, chữ hoặc sticker, cảm xúc, thời điểm), thời điểm bắt đầu và kết thúc.
- Lưu trong IndexedDB của trình duyệt, kho `strangr`, bảng `chats`. Giữ tối đa 200 cuộc chat; quá thì hỏi người dùng xóa bớt trước khi lưu.

### Báo cho người kia

| Thông điệp | Ý nghĩa |
| --- | --- |
| client gửi `saved` | Mình vừa lưu cuộc chat đang mở |
| server gửi `partner_saved {roomId}` | Người kia đã lưu cuộc chat này |

- `saved` khi không ở trong phòng: `error invalid_state`. Gửi lại nhiều lần thì người kia chỉ được báo một lần.
- Chỉ client tự giác gửi `saved`. Người cố ý sửa client hoặc chụp màn hình thì không chặn được; màn hình bắt đầu nói rõ điều này.

### Giao diện

- Người lưu thấy dòng "Đã lưu cuộc chat này." trong khung chat.
- Người kia thấy dòng "Người lạ đã lưu cuộc chat này."
- Màn hình bắt đầu có nút "Đã lưu (n)" khi có ít nhất một cuộc chat.
- Danh sách: avatar, nickname, ngày, dòng đầu tiên. Bấm để mở bản chỉ đọc. Mỗi cuộc chat có nút xóa; cuối danh sách có "Xóa tất cả" (có hỏi lại).
- Câu quy tắc trên màn hình bắt đầu đổi thành: "Server không lưu tin nhắn. Người kia có thể lưu cuộc chat trên máy họ, và bạn sẽ được báo khi điều đó xảy ra."

## Tiêu chí hoàn thành

- [ ] Bấm lưu thì người kia nhận `partner_saved` đúng một lần.
- [ ] `saved` ngoài phòng bị từ chối bằng `invalid_state`.
- [ ] Cuộc chat đã lưu có đủ tin trước và sau lúc bấm, còn nguyên sau khi tải lại trang.
- [ ] Mở, xóa một cuộc chat và xóa tất cả đều đúng.
- [ ] Server không ghi gì vào SQLite khi lưu.
- [ ] Test e2e: lưu, người kia thấy thông báo, tải lại trang, mở lại cuộc chat.

## Quyết định liên quan

- [decision-0004](decision-0004-profile-on-device.md): dữ liệu người dùng nằm trên thiết bị.

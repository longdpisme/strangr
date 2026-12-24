# Spec: Lưu cuộc chat trên thiết bị

## Yêu cầu

- Người dùng bật công tắc "Tự động lưu cuộc chat" trong phần cài đặt. Mặc định tắt. Chỉ khi bật mới lưu, và khi đó mọi cuộc chat từ lúc bật đều được lưu.
- Cuộc chat được lưu trên thiết bị của người dùng và tự xóa sau 30 ngày. Server không lưu gì thêm.
- Người kia được báo là cuộc chat đang được lưu, vì app hứa tin nhắn không bị lưu lại.
- Xem danh sách cuộc chat đã lưu trong một drawer, mở đọc lại, chọn nhiều cuộc chat để xóa cùng lúc.
- Chưa có: đồng bộ qua tài khoản Google. Khi làm sẽ cần spec riêng và mã hóa để server không đọc được.

## Design

### Lưu

- Công tắc lưu trong `localStorage`. Bật hay tắt có hiệu lực từ cuộc chat kế tiếp; cuộc chat đang mở giữ nguyên.
- Khi bật, client lưu cuộc chat từ lúc ghép đến lúc kết thúc, ghi dần sau mỗi tin để không mất khi đóng tab.
- Mỗi cuộc chat lưu: hồ sơ người kia lúc đó (nickname, slogan, avatar), chủ đề chung, các tin (người gửi, chữ hoặc sticker, cảm xúc, thời điểm), thời điểm bắt đầu và kết thúc.
- Lưu trong IndexedDB của trình duyệt, kho `strangr`, bảng `chats`.
- Cuộc chat cũ hơn 30 ngày (tính từ lúc kết thúc) bị xóa mỗi khi mở app. Giữ tối đa 200 cuộc chat; quá thì xóa cuộc chat cũ nhất.
- Cuộc chat không có tin nào thì không lưu.

### Báo cho người kia

| Thông điệp | Ý nghĩa |
| --- | --- |
| client gửi `saved` | Mình đang lưu cuộc chat này; gửi ngay sau `matched` nếu công tắc bật |
| server gửi `partner_saved {roomId}` | Người kia đang lưu cuộc chat này |

- `saved` khi không ở trong phòng: `error invalid_state`. Gửi lại nhiều lần thì người kia chỉ được báo một lần.
- Chỉ client tự giác gửi `saved`. Người cố ý sửa client hoặc chụp màn hình thì không chặn được; màn hình bắt đầu nói rõ điều này.

### Giao diện

```text
Màn hình bắt đầu            Drawer "Đã lưu"
┌──────────────────┐        ┌──────────────────────┐
│ strangr  [≡]     │  ───►  │ Tự động lưu    [ on] │
│                  │        │ Tự xóa sau 30 ngày   │
│                  │        ├──────────────────────┤
│                  │        │ [Chọn]               │
│                  │        │ ☐ 🦊 Cáo   24/12     │
│                  │        │   "Chào bạn..."      │
│                  │        │ ☐ 🐼 Gấu   23/12     │
│                  │        ├──────────────────────┤
│                  │        │ [Chọn tất cả][Xóa 2] │
└──────────────────┘        └──────────────────────┘
```

- Nút `≡` ở màn hình bắt đầu mở drawer. Đầu drawer là công tắc "Tự động lưu cuộc chat" và dòng "Tự xóa sau 30 ngày".
- Danh sách: avatar, nickname, ngày, dòng đầu tiên. Bấm để mở bản chỉ đọc.
- Bấm "Chọn" để hiện ô chọn ở mỗi cuộc chat, cùng "Chọn tất cả" và "Xóa (n)". Xóa có hỏi lại.
- Khi đang lưu, người dùng thấy dòng "Cuộc chat này đang được lưu trên máy bạn." trong khung chat.
- Người kia thấy dòng "Người lạ đang lưu cuộc chat này."
- Câu quy tắc trên màn hình bắt đầu đổi thành: "Server không lưu tin nhắn. Người kia có thể lưu cuộc chat trên máy họ, và bạn sẽ được báo khi điều đó xảy ra."

## Tiêu chí hoàn thành

- [ ] Công tắc tắt thì không lưu gì; bật thì cuộc chat kế tiếp được lưu và người kia nhận `partner_saved` đúng một lần.
- [ ] `saved` ngoài phòng bị từ chối bằng `invalid_state`.
- [ ] Cuộc chat đã lưu còn nguyên sau khi tải lại trang, kể cả khi đóng tab giữa chừng.
- [ ] Cuộc chat quá 30 ngày bị xóa khi mở app; quá 200 thì cuộc chat cũ nhất bị xóa.
- [ ] Chọn nhiều cuộc chat và xóa, chọn tất cả và xóa đều đúng.
- [ ] Server không ghi gì vào SQLite khi lưu.
- [ ] Test e2e: bật công tắc, chat, người kia thấy thông báo, tải lại trang, mở lại cuộc chat, xóa.

## Quyết định liên quan

- [decision-0004](decision-0004-profile-on-device.md): dữ liệu người dùng nằm trên thiết bị.

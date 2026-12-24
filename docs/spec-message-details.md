# Spec: Chi tiết tin nhắn

## Yêu cầu

- Mỗi tin có thời gian, hiện kiểu tương đối như các app chat khác ("Vừa xong", "5 phút").
- Thấy người kia đang gõ.
- Khi đang ở tab khác, biết có tin mới.
- Trả lời một tin cụ thể, kể cả sticker.
- Biết người kia đã xem tin cuối của mình chưa.
- Không có: sửa tin, thu hồi tin. Kẻ quấy rối có thể xóa tin trước khi bị báo cáo, nên tin đã gửi giữ nguyên.
- Không có trạng thái "đã nhận" riêng: server chuyển tin ngay, nên "đã gửi" đã là "đã đến".

## Design

### Thời gian

Thời gian lấy theo đồng hồ của máy: tin của mình là lúc bấm gửi, tin của người kia là lúc nhận. Dưới mỗi cụm tin hiện một dòng thời gian. Một cụm là các tin liền nhau của cùng một người, cách nhau dưới 5 phút.

| Đã qua | Hiện |
| --- | --- |
| Dưới 1 phút | Vừa xong |
| Dưới 1 giờ | 5 phút |
| Cùng ngày | 13:49 |
| Hôm qua | Hôm qua 13:49 |
| Cũ hơn | 24/12 13:49 |

- Dòng thời gian tự cập nhật mỗi 30 giây.
- Rê chuột hoặc dùng trình đọc màn hình thì thấy giờ đầy đủ, ví dụ "13:49:05, 24/12/2026".
- Cuộc chat đã lưu dùng cùng cách hiện.

### Đang gõ

- Khi ô nhập có chữ và người dùng đang gõ, client gửi `typing`, tối đa 3 giây một lần.
- Server chuyển `typing` cho người kia và không ghi lại. Quá 20 lần mỗi phút thì server bỏ qua mà không báo lỗi.
- Bên nhận hiện "Người lạ đang gõ..." ở cuối khung chat. Dòng này ẩn sau 5 giây không nhận thêm `typing`, hoặc ngay khi có tin của người kia.

### Báo tin mới khi đổi tab

- Khi tab bị ẩn mà có tin mới, tiêu đề tab đổi thành "(2) strangr". Về lại tab thì trở lại "strangr".
- Kèm một tiếng "ting" ngắn khi tab bị ẩn. Menu ⋮ có mục "Âm thanh tin mới" để bật hoặc tắt, mặc định bật, lưu trên máy.
- Không dùng thông báo của hệ điều hành, vì cần hỏi quyền và dễ làm người dùng khó chịu.

### Trả lời

- `message` và `sticker` của client có thêm `replyTo?: seq`. Server kiểm tra `seq` như với thả cảm xúc; không có thì trả `error invalid_message` kèm `id`.
- `message` và `sticker` của server có thêm `replyTo?`.
- Phòng lưu cho báo cáo ghi `replyTo`, để biết tin nào trả lời tin nào.
- Giao diện: thanh cảm xúc khi chạm vào một tin có thêm nút "Trả lời". Trên ô nhập hiện đoạn trích của tin được trả lời, kèm nút ✕ để bỏ. Tin trả lời hiện đoạn trích ở phía trên, tối đa 60 ký tự, sticker thì hiện emoji. Chạm vào đoạn trích thì cuộn tới tin gốc.

```text
┌──────────────────────┐
│ Bạn thích phim gì?   │
│     ┌ Bạn thích phim │  ← đoạn trích
│     │ Interstellar   │
│     Vừa xong · Đã xem│
│ Người lạ đang gõ...  │
├──────────────────────┤
│ ↩ Interstellar     ✕ │  ← đang trả lời
│ [Khác][😊][____][>]  │
└──────────────────────┘
```

### Đã xem

- Client gửi `read {seq}` với `seq` lớn nhất của người kia mà mình đã thấy. Chỉ gửi khi tab đang hiện, đang ở màn hình chat, và khi `seq` tăng.
- Server kiểm tra `seq` có trong phòng rồi chuyển `read {seq}` cho người kia. Không ghi lại.
- Bên nhận hiện "Đã xem" cạnh thời gian của tin cuối cùng của mình, nếu tin đó có `seq` không lớn hơn `seq` đã xem. Không hiện ở từng tin.

### Giao thức

Client gửi thêm:

| Thông điệp | Ý nghĩa |
| --- | --- |
| `typing` | Đang gõ |
| `read {seq}` | Đã xem tới tin `seq` của người kia |
| `message {id, text, replyTo?}`, `sticker {id, sticker, replyTo?}` | Thêm `replyTo` |

Server gửi thêm:

| Thông điệp | Ý nghĩa |
| --- | --- |
| `typing` | Người kia đang gõ |
| `read {seq}` | Người kia đã xem tới tin `seq` của mình |
| `message {seq, text, at, replyTo?}`, `sticker {seq, sticker, at, replyTo?}` | Thêm `replyTo` |

- `typing` và `read` ngoài phòng chat: server bỏ qua, không báo lỗi, vì chúng có thể đến ngay sau khi phòng đóng.
- Client bỏ qua thông điệp có `type` mà nó không biết. Nhờ vậy, một tab mở từ bản cũ không bị hỏng khi server lên bản mới.

### Thứ tự làm

1. Thời gian, đang gõ, báo tin mới khi đổi tab.
2. Trả lời, đã xem.

## Tiêu chí hoàn thành

- [x] Thời gian hiện đúng theo bảng trên, và tự đổi từ "Vừa xong" sang "1 phút".
- [x] Người kia thấy "đang gõ" khi mình gõ, và dòng đó ẩn sau 5 giây hoặc khi tin đến.
- [x] `typing` không được ghi vào phòng lưu cho báo cáo, và quá giới hạn thì bị bỏ qua.
- [x] Tab ẩn có tin mới thì tiêu đề có số tin; về tab thì mất số.
- [ ] Trả lời một tin: người kia thấy đoạn trích; `replyTo` không tồn tại bị từ chối bằng `invalid_message`.
- [ ] Báo cáo ghi `replyTo`.
- [ ] "Đã xem" chỉ hiện khi người kia đang mở tab chat, và chỉ ở tin cuối.
- [x] Client bỏ qua thông điệp lạ mà không lỗi.
- [ ] Test e2e: gõ, trả lời, đã xem giữa hai người.

## Quyết định liên quan

- [spec-stickers](spec-stickers.md): `seq` của mỗi tin.
- [decision-0005](decision-0005-adt-functional-core.md): thông điệp mới đi qua `reduce` ở web và `route` ở server.

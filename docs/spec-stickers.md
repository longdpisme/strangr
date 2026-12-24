# Spec: Sticker và thả cảm xúc

## Yêu cầu

- Trong lúc chat, người dùng gửi được sticker và thả cảm xúc vào một tin nhắn, để không chỉ có chữ.
- Sticker và cảm xúc chọn từ bộ cố định. Không tải ảnh lên, không gõ tự do.
- Mỗi người thả tối đa một cảm xúc cho một tin. Thả lại cảm xúc cũ thì gỡ, thả cảm xúc khác thì thay.
- Thả được vào tin của cả hai bên, kể cả sticker.
- Không có: GIF, ảnh, tin thoại (để spec sau).

## Design

### Bộ sticker và cảm xúc

- Sticker: 32 emoji hiển thị cỡ lớn, mã nằm trong `STICKERS` của `protocol.ts` (ví dụ `wave`, `laugh`, `heart`, `cry`, `cool`, `party`...). Dùng emoji của hệ điều hành nên không cần ảnh hay giấy phép.
- Cảm xúc: `like` 👍, `love` ❤️, `haha` 😂, `wow` 😮, `sad` 😢, `angry` 😡, trong `REACTIONS`.
- Mã không biết thì client bỏ qua, nên thêm mục mới không làm hỏng client cũ.

### Mã tin nhắn

Để thả cảm xúc, mỗi tin cần một mã chung cho hai bên. Server cấp mã `seq`, là số thứ tự trong phòng bắt đầu từ 1.

- `sent {id, seq}`: thêm `seq` cho tin của mình.
- `message {seq, text, at}`: thêm `seq` cho tin của người kia.

### Giao thức

Client gửi:

| Thông điệp | Ý nghĩa |
| --- | --- |
| `sticker {id, sticker}` | Gửi sticker; `id` do client tạo, như tin nhắn |
| `react {seq, reaction}` | Thả cảm xúc vào tin `seq`; `reaction: null` để gỡ |

Server gửi:

| Thông điệp | Ý nghĩa |
| --- | --- |
| `sent {id, seq}` | Đã nhận sticker, như tin nhắn |
| `sticker {seq, sticker, at}` | Sticker của người kia |
| `reaction {seq, reaction}` | Người kia thả hoặc gỡ (`null`) cảm xúc ở tin `seq` |

- `seq` không có trong phòng, hoặc mã sticker và cảm xúc không có trong bộ: `error invalid_message`.
- Sticker tính chung giới hạn với tin nhắn (5 tin mỗi 5 giây). Thả cảm xúc: 20 lần mỗi 10 giây.
- Phòng lưu cho báo cáo ghi sticker dưới dạng `[sticker:wave]`. Cảm xúc không được lưu.

### Giao diện

```text
┌──────────────────────┐
│ 🦊 Cáo            ⋮  │
├──────────────────────┤
│ Chào bạn             │
│  ❤️                  │  ← cảm xúc hiện dưới tin
│                 👋   │  ← sticker cỡ lớn, không có khung
├──────────────────────┤
│ [Khác][😊][____][>]  │  ← nút 😊 mở bảng sticker
└──────────────────────┘
```

- Chạm vào một tin để hiện thanh 6 cảm xúc, chạm lần nữa để ẩn. Cảm xúc của hai bên hiện trong một ô nhỏ dưới tin.
- Nút 😊 cạnh ô nhập mở bảng 32 sticker. Bấm một sticker là gửi luôn.
- Dùng được bằng bàn phím: mỗi tin có nút "Thả cảm xúc" cho trình đọc màn hình.

## Tiêu chí hoàn thành

- [ ] Hai bên nhận cùng `seq` cho mỗi tin và sticker.
- [ ] Sticker gửi đi, người kia thấy; mã lạ bị từ chối bằng `invalid_message`.
- [ ] Thả, thay và gỡ cảm xúc, người kia thấy đúng trạng thái.
- [ ] Thả vào `seq` không tồn tại thì bị từ chối.
- [ ] Sticker tính vào giới hạn tin nhắn; thả cảm xúc có giới hạn riêng.
- [ ] Báo cáo ghi sticker; không ghi cảm xúc.
- [ ] Test e2e: gửi sticker, thả cảm xúc, người kia thấy.

## Quyết định liên quan

- [decision-0004](decision-0004-profile-on-device.md): không tải ảnh lên.

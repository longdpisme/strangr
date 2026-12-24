# Spec: Hồ sơ và ghép theo sở thích

## Yêu cầu

- Lần đầu mở app, người dùng tạo hồ sơ: nickname, slogan, avatar, tuổi, ngôn ngữ, chủ đề. Mọi mục đều có giá trị mặc định nên có thể bấm Tiếp tục ngay. Sửa lại được bất cứ lúc nào.
- Người dùng chọn khoảng tuổi muốn gặp, trong 18 đến 99.
- Hệ thống ưu tiên ghép người hợp nhau, rồi nới dần điều kiện để không ai phải chờ lâu.
- Khi ghép xong, mỗi bên thấy nickname, slogan, avatar và các chủ đề chung của người kia. Tuổi và ngôn ngữ không hiển thị.
- Vẫn ẩn danh và không cần tài khoản: hồ sơ chỉ lưu trên thiết bị, server không ghi hồ sơ vào SQLite (trừ khi có báo cáo).
- Vẫn chỉ dành cho người từ 18 tuổi. Không lọc từ cấm: nickname và slogan chỉ bị giới hạn độ dài, ai lạm dụng thì người kia báo cáo.
- Không có: tải ảnh lên, gõ chủ đề tự do, lọc theo giới tính hay vị trí.

## Design

### Hồ sơ

| Mục | Giá trị | Mặc định |
| --- | --- | --- |
| `nickname` | 1 đến 20 ký tự | `Người lạ` (client tự điền) |
| `slogan` | 0 đến 60 ký tự | rỗng |
| `avatar` | một mã trong danh sách 24 emoji con vật | chọn ngẫu nhiên |
| `age` | số nguyên 18 đến 99, hoặc không khai | không khai |
| `languages` | 1 đến 3 mã: `vi`, `en` | `vi` |
| `topics` | 0 đến 5 mã trong danh sách cố định | rỗng |

- Chủ đề: `music`, `movies`, `games`, `sports`, `travel`, `books`, `tech`, `study`, `work`, `love`, `food`, `pets`, `art`, `anime`, `talk` (tâm sự). Tên hiển thị nằm trong `vi.ts`.
- Danh sách avatar, ngôn ngữ và chủ đề nằm trong `protocol.ts` để mọi client dùng chung. Thêm mục mới không làm hỏng client cũ: server bỏ qua mã không biết.
- Text bị cắt khoảng trắng hai đầu và bỏ ký tự điều khiển. Hiển thị dạng chữ thuần như tin nhắn.

### Giao thức

`find` nhận thêm hai trường, cả hai đều không bắt buộc:

```json
{
  "type": "find",
  "profile": { "nickname": "Mèo", "slogan": "Thích nghe nhạc đêm", "avatar": "cat", "age": 24, "languages": ["vi"], "topics": ["music", "movies"] },
  "prefs": { "ageMin": 20, "ageMax": 30, "anyLanguage": false }
}
```

- `find` không kèm `profile` (client cũ) được coi là hồ sơ mặc định không có điều kiện, chỉ ghép ở mức 3 bên dưới.
- Trường sai kiểu hoặc vượt giới hạn: `error invalid_message`, không vào hàng đợi.
- `matched` thêm `partner`:

```json
{ "type": "matched", "roomId": "…", "partner": { "nickname": "Cáo", "slogan": "", "avatar": "fox", "commonTopics": ["music"] } }
```

- Không có `partner` khi người kia dùng client cũ, không gửi hồ sơ. Client hiện "Người lạ".
- Server giữ hồ sơ trong bộ nhớ khi người dùng đang chờ hoặc đang chat, rồi bỏ đi.

### Ghép cặp

Mỗi người đang chờ có một mức, tăng theo thời gian chờ:

| Mức | Từ giây | Điều kiện với người kia |
| --- | --- | --- |
| 1 | 0 | Chung ngôn ngữ, tuổi người kia trong khoảng mình chọn, có ít nhất một chủ đề chung |
| 2 | 10 | Chung ngôn ngữ, tuổi trong khoảng |
| 3 | 20 | Chung ngôn ngữ |
| 4 | 30 | Bất kỳ ai, chỉ khi bật `anyLanguage` |

- Hai người được ghép khi mỗi bên thỏa điều kiện ở mức hiện tại **của chính mình**. Người chưa khai tuổi chỉ thỏa điều kiện tuổi từ mức 3, trừ khi người kia để khoảng tuổi đầy đủ 18 đến 99 (không có yêu cầu về tuổi).
- Người không chọn chủ đề nào thì bỏ qua điều kiện chủ đề của chính mình (bắt đầu từ mức 2).
- Trong số người hợp lệ, chọn ngẫu nhiên một người có nhiều chủ đề chung nhất.
- Giữ nguyên các luật của [spec-chat](spec-chat.md#ghép-cặp): không ghép người đã chặn nhau, không ghép lại người vừa chat trong 30 giây.
- Server thử ghép lại mỗi giây để mức tăng đúng giờ. Với vài trăm người chờ, mỗi lượt là phép so từng cặp, đủ nhanh.
- `skip` hay `find` lại thì mức quay về 1.

### Báo cáo

Bảng `reports` thêm cột `profiles` (JSON): nickname, slogan và avatar của hai bên lúc báo cáo. Lệnh `npm run admin -- show` hiện cột này.

### Giao diện

```text
 0. Hồ sơ (lần đầu)     2. Đang tìm            3. Đang chat
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│ 🐱 [đổi avatar]  │  │                  │  │ 🦊 Cáo         ⋮ │
│ Nickname [_____] │  │ Đang tìm người   │  │ "Thích đi phượt" │
│ Slogan   [_____] │  │ hợp với bạn...   │  ├──────────────────┤
│ Tuổi     [__]    │  │                  │  │ Cùng thích: Nhạc │
│ Ngôn ngữ [vi][en]│  │ Sau 10 giây sẽ   │  │ Chào bạn         │
│ Chủ đề (tối đa 5)│  │ mở rộng tìm kiếm │  │                  │
│ Muốn gặp 18 - 99 │  │                  │  ├──────────────────┤
│ [ ] Ngôn ngữ bất │  │      [Hủy]       │  │ [Bỏ qua][____][>]│
│     kỳ           │  │                  │  │                  │
│ [Tiếp tục]       │  │                  │  │                  │
└──────────────────┘  └──────────────────┘  └──────────────────┘
```

- Màn hình 0 hiện sau màn hình bắt đầu ở lần đầu tiên. Màn hình bắt đầu có thêm nút "Hồ sơ" để sửa.
- Hồ sơ và lựa chọn lưu trong `localStorage`.
- Màn hình đang tìm đổi dòng phụ theo mức: "Đang tìm người hợp với bạn", rồi "Đang mở rộng tìm kiếm".

## Tiêu chí hoàn thành

- [ ] Hồ sơ hợp lệ được nhận; mỗi trường vượt giới hạn bị từ chối bằng `invalid_message`.
- [ ] `find` không kèm hồ sơ vẫn ghép được (client cũ không hỏng).
- [ ] Hai người chung ngôn ngữ, tuổi và chủ đề được ghép ngay; khác chủ đề thì ghép sau khoảng 10 giây; ngoài khoảng tuổi thì sau khoảng 20 giây.
- [ ] Khác ngôn ngữ thì không ghép, trừ khi cả hai bật `anyLanguage` và chờ quá 30 giây.
- [ ] Người có nhiều chủ đề chung hơn được ưu tiên.
- [ ] `matched` gửi đúng `partner`, không có tuổi và ngôn ngữ.
- [ ] Báo cáo lưu hồ sơ hai bên; SQLite không có hồ sơ khi không có báo cáo.
- [ ] Hồ sơ còn nguyên sau khi tải lại trang; người dùng mới thấy màn hình hồ sơ một lần.
- [ ] Test e2e: tạo hồ sơ, ghép, thấy nickname và chủ đề chung của người kia.

## Quyết định liên quan

- [decision-0004](decision-0004-profile-on-device.md): hồ sơ lưu trên thiết bị, ghép theo mức nới dần.

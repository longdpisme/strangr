# Spec: Hồ sơ và ghép theo sở thích

## Yêu cầu

- Lần đầu mở app, người dùng tạo hồ sơ: nickname, slogan, avatar, tuổi, ngôn ngữ, chủ đề. Mọi mục đều có giá trị mặc định nên có thể bấm Tiếp tục ngay. Sửa lại được bất cứ lúc nào.
- Người dùng chọn khoảng tuổi muốn gặp, trong 18 đến 99.
- Người dùng có thể khai giới tính (Nam, Nữ) và chọn muốn gặp Nam, Nữ hay Tất cả. Điều kiện giới tính không bao giờ bị nới ([decision-0006](decision-0006-gender-filter.md)).
- Hệ thống ưu tiên ghép người hợp nhau, rồi nới dần điều kiện để không ai phải chờ lâu.
- Khi ghép xong, mỗi bên thấy nickname, slogan, avatar và các chủ đề chung của người kia. Tuổi, giới tính và ngôn ngữ không hiển thị.
- Vẫn ẩn danh và không cần tài khoản: hồ sơ chỉ lưu trên thiết bị, server không ghi hồ sơ vào SQLite (trừ khi có báo cáo).
- Vẫn chỉ dành cho người từ 18 tuổi. Không lọc từ cấm: nickname và slogan chỉ bị giới hạn độ dài, ai lạm dụng thì người kia báo cáo.
- Không có: tải ảnh lên, gõ chủ đề tự do, lọc theo vị trí, giới tính khác ngoài Nam và Nữ (ai không muốn khai thì để trống).

## Design

### Hồ sơ

| Mục | Giá trị | Mặc định |
| --- | --- | --- |
| `nickname` | 1 đến 20 ký tự | `Người lạ` (client tự điền) |
| `slogan` | 0 đến 60 ký tự | rỗng |
| `avatar` | một mã trong danh sách 24 emoji con vật | chọn ngẫu nhiên |
| `age` | số nguyên 18 đến 99, hoặc không khai | không khai |
| `gender` | `male`, `female`, hoặc không khai | không khai |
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
  "prefs": { "ageMin": 20, "ageMax": 30, "anyLanguage": false, "meet": "female" }
}
```

- `profile.gender` không bắt buộc. `prefs.meet` là `male`, `female` hoặc `any`; thiếu thì coi là `any` (client cũ).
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

- **Giới tính** là điều kiện ở mọi mức, kể cả mức 4: nếu mình chọn `meet` là `male` hay `female` thì người kia phải khai đúng giới tính đó. Người không khai giới tính chỉ gặp người chọn `any`. Client cũ (không gửi hồ sơ) cũng chỉ gặp người chọn `any`.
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
 0. Hồ sơ                1. Bắt đầu             2. Đang tìm
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│ Hồ sơ của bạn    │  │ strangr   Hồ sơ ≡│  │                  │
│┌ Về bạn ────────┐│  │                  │  │ Đang tìm người   │
││ 🐱 avatar      ││  │ Nói chuyện với   │  │ hợp với bạn...   │
││ Nickname [___] ││  │ một người lạ     │  │                  │
││ Slogan   [___] ││  │                  │  │ Ít người phù hợp.│
││ Tuổi [__]      ││  │ Muốn gặp         │  │ [Gặp tất cả]     │
││ Giới tính      ││  │ [Tất cả][Nam][Nữ]│  │  (sau 30 giây,   │
││ [Nam][Nữ][Ẩn]  ││  │                  │  │  khi đang lọc)   │
││ Ngôn ngữ, Chủ đề│ │ [   Bắt đầu    ] │  │      [Hủy]       │
│└────────────────┘│  │                  │  │                  │
│┌ Bạn muốn gặp ──┐│  │                  │  │                  │
││ [Tất cả][Nam][Nữ]│ │                  │  │                  │
││ Tuổi 18 ●───● 99│ │                  │  │                  │
││ [ ] Ngôn ngữ khác│ │                  │  │                  │
│└────────────────┘│  │                  │  │                  │
│ [Tiếp tục]       │  │                  │  │                  │
└──────────────────┘  └──────────────────┘  └──────────────────┘
```

- Màn hình hồ sơ hiện sau màn hình bắt đầu ở lần đầu tiên. Màn hình bắt đầu có nút "Hồ sơ" để sửa.
- Màn hồ sơ chia hai khối: "Về bạn" (người kia thấy một phần) và "Bạn muốn gặp" (chỉ dùng để ghép). Giới tính chọn bằng nút; khoảng tuổi dùng thanh kéo hai đầu.
- Màn hình bắt đầu có nút chọn nhanh "Muốn gặp: Tất cả / Nam / Nữ", đổi ngay `prefs.meet` mà không cần mở hồ sơ.
- Hồ sơ và lựa chọn lưu trong `localStorage`.
- Màn hình đang tìm đổi dòng phụ theo mức: "Đang tìm người hợp với bạn", rồi "Đang mở rộng tìm kiếm". Nếu đang lọc giới tính và chờ quá 30 giây, hiện "Ít người phù hợp" và nút "Gặp tất cả" (đổi `meet` thành `any` rồi tìm lại).

## Tiêu chí hoàn thành

- [ ] Hồ sơ hợp lệ được nhận; mỗi trường vượt giới hạn bị từ chối bằng `invalid_message`.
- [ ] `find` không kèm hồ sơ vẫn ghép được (client cũ không hỏng).
- [ ] Hai người chung ngôn ngữ, tuổi và chủ đề được ghép ngay; khác chủ đề thì ghép sau khoảng 10 giây; ngoài khoảng tuổi thì sau khoảng 20 giây.
- [ ] Khác ngôn ngữ thì không ghép, trừ khi cả hai bật `anyLanguage` và chờ quá 30 giây.
- [ ] Người có nhiều chủ đề chung hơn được ưu tiên.
- [ ] Hai người chọn đúng giới tính của nhau thì được ghép; lệch một bên thì không bao giờ ghép, kể cả sau 30 giây.
- [ ] Người không khai giới tính và client cũ chỉ gặp người chọn `any`.
- [ ] Màn bắt đầu đổi được "Muốn gặp" và giữ lại sau khi tải lại trang; nút "Gặp tất cả" hiện sau 30 giây khi đang lọc.
- [ ] `matched` gửi đúng `partner`, không có tuổi, giới tính và ngôn ngữ.
- [ ] Báo cáo lưu hồ sơ hai bên; SQLite không có hồ sơ khi không có báo cáo.
- [ ] Hồ sơ còn nguyên sau khi tải lại trang; người dùng mới thấy màn hình hồ sơ một lần.
- [ ] Test e2e: tạo hồ sơ, ghép, thấy nickname và chủ đề chung của người kia.

## Quyết định liên quan

- [decision-0004](decision-0004-profile-on-device.md): hồ sơ lưu trên thiết bị, ghép theo mức nới dần.
- [decision-0006](decision-0006-gender-filter.md): lọc theo giới tính, không nới.

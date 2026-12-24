# Spec: Chat ngẫu nhiên 1-1 (MVP)

## Yêu cầu

Người dùng mở trang web, xác nhận đủ 18 tuổi, bấm "Tìm người lạ" và chat văn bản với một người được ghép ngẫu nhiên. Không cần tài khoản.

- Bỏ qua để sang người khác, hoặc rời đi, bất cứ lúc nào.
- Được báo khi đối phương rời đi hoặc mất kết nối.
- Chặn hoặc báo cáo đối phương, kể cả trong 5 phút sau khi cuộc chat kết thúc.
- Giao diện tiếng Việt, dùng tốt trên điện thoại. **Đây là giả định** vì chưa chốt Việt Nam hay toàn cầu; chuỗi hiển thị nằm riêng một file để thêm tiếng Anh sau.

Không làm trong MVP: ảnh, lọc theo sở thích, số người online, nối lại cuộc chat cũ sau khi mất mạng, trang quản trị.

## Design

### Tổng quan

Một container chạy một server Fastify, phục vụ cả API, WebSocket và file tĩnh của web trên cùng một tên miền.

- `apps/server`: API. `src/protocol.ts` chứa kiểu của mọi thông điệp.
- `apps/web`: giao diện, import kiểu từ `protocol.ts` để hai bên không lệch nhau.
- Hai app dùng chung npm workspaces và một lockfile ở gốc repo.

Hai interface theo [decision-0001](decision-0001-sqlite.md): `Matchmaker` (hàng đợi, phòng; trong bộ nhớ) và `SafetyStore` (báo cáo, chặn, cấm; SQLite qua thư viện `@libsql/client`, dùng file khi chạy trên máy và Turso khi deploy). `SafetyStore` là bất đồng bộ; danh sách chặn của một phiên được nạp khi kết nối, còn danh sách cấm được nạp lại mỗi phút, nên ghép cặp và nhắn tin không phải chờ mạng. Không đọc được dữ liệu thì không cho kết nối mới (mã đóng `1011`).

### Phiên ẩn danh

Server cấp một token gồm ID ngẫu nhiên, thời hạn 30 ngày và chữ ký HMAC (khóa `SESSION_SECRET`). Server không lưu phiên. Client giữ token trong `localStorage`, hoặc nơi tương đương trên iOS và Android.

Mỗi phiên chỉ có một kết nối. Mở tab thứ hai thì kết nối cũ bị đóng với mã `4001`.

### REST

Trừ hai endpoint đầu, mọi request cần header `Authorization: Bearer <token>`.

| Endpoint | Body | Kết quả |
| --- | --- | --- |
| `GET /health` | | `200 {status}` |
| `POST /api/sessions` | `{ageConfirmed: true}` | `201 {token, expiresAt}` |
| `POST /api/blocks` | `{roomId}` | `204` |
| `POST /api/reports` | `{roomId, reason, note?}` | `204` |

- `reason`: `minor`, `sexual`, `harassment`, `spam`, `other`. `note` tối đa 500 ký tự.
- Server tự suy ra đối phương từ `roomId`, nên client không bao giờ thấy ID của người kia.
- Chặn và báo cáo đều kết thúc cuộc chat. Báo cáo cũng chặn luôn. Đối phương chỉ thấy lý do `left`.
- Lỗi có dạng `{error: {code, message}}`. Mã: `invalid_request` 400, `unauthorized` 401, `banned` 403, `forbidden_origin` 403, `not_found` 404, `room_not_found` 404, `rate_limited` 429, `internal` 500.

### WebSocket `/ws`

Mỗi thông điệp là một JSON có `type`. Thông điệp đầu tiên phải là `hello`, trong vòng 5 giây.

| Client gửi | Ý nghĩa |
| --- | --- |
| `hello {token}` | Xác thực |
| `find` | Vào hàng đợi |
| `message {id, text}` | Gửi tin; `id` do client tạo |
| `skip` | Kết thúc phòng và tìm người mới; đang `idle` thì giống `find`, vì đối phương có thể vừa rời đi trước đó |
| `leave` | Rời phòng hoặc hàng đợi |

| Server gửi | Ý nghĩa |
| --- | --- |
| `ready` | Đã xác thực |
| `waiting` | Đang trong hàng đợi |
| `matched {roomId}` | Đã ghép |
| `sent {id}` | Đã chuyển tin cho đối phương |
| `message {text, at}` | Tin từ đối phương |
| `ended {roomId, reason}` | `left` hoặc `disconnected` |
| `error {code, id?}` | `invalid_message`, `invalid_state`, `rate_limited`; `id` là tin bị từ chối |

Vượt giới hạn khi `find` hoặc `skip`: nhận `error` không có `id`, và client tự tìm lại sau 5 giây.

Mã đóng kết nối: `1011` lỗi server, `4001` bị thay bởi kết nối khác, `4003` token sai, hết hạn hoặc không gửi `hello` kịp, `4004` bị cấm, `1012` server khởi động lại.

Trạng thái của một kết nối:

```mermaid
stateDiagram-v2
  [*] --> idle: hello
  idle --> waiting: find
  waiting --> chatting: matched
  waiting --> idle: leave
  chatting --> waiting: skip
  idle --> waiting: skip
  chatting --> idle: leave / ended
```

### Ghép cặp

- Chọn ngẫu nhiên một người trong số người đang chờ và hợp lệ. Thứ tự ưu tiên theo hồ sơ: xem [spec-profile](spec-profile.md#ghép-cặp).
- Không ghép hai người đã chặn nhau (một chiều là đủ).
- Không ghép lại hai người vừa chat với nhau trong 30 giây. Server thử lại định kỳ để người chờ không bị kẹt.

### Mất kết nối

- Server ping mỗi 20 giây; hai lần liên tiếp không có trả lời thì ngắt kết nối ở lượt kế tiếp (chậm nhất khoảng 60 giây).
- Đối phương nhận `ended` với `disconnected`. Phòng không được khôi phục.
- Client chỉ kết nối khi người dùng bấm tìm, và chỉ tự kết nối lại khi đang tìm: giãn dần đến tối đa 15 giây kèm độ trễ ngẫu nhiên, nối được thì tìm tiếp. Tab để không vì vậy không giữ server miễn phí thức.
- Đang chat mà mất kết nối thì cuộc chat kết thúc, tin cũ vẫn đọc được. Client coi là mất kết nối khi trình duyệt báo mất mạng, hoặc khi một tin không có `sent` sau 10 giây.
- `4003` thì xin token mới ở lần kết nối sau. `4001` và `4004` thì không tự nối lại.

### Tin nhắn và quyền riêng tư

- Tin dài 1 đến 1.000 ký tự, hiển thị dạng chữ thuần. Link không bấm được, để giảm lừa đảo.
- Server giữ 50 tin gần nhất của mỗi phòng **trong bộ nhớ**, đến 5 phút sau khi phòng kết thúc, để làm bằng chứng nếu có báo cáo.
- Khi có báo cáo, 50 tin đó được ghi vào SQLite và tự xóa sau 30 ngày.
- Màn hình bắt đầu nói rõ hai điều trên.
- Log không chứa nội dung tin nhắn, token hay địa chỉ IP.

### Chống lạm dụng

| Giới hạn | Mức |
| --- | --- |
| Tạo phiên | 20 lần/phút mỗi IP |
| Kết nối cùng lúc | 20 mỗi IP |
| Tin nhắn và sticker | 5 mỗi 5 giây |
| Thả cảm xúc | 20 lần mỗi 10 giây |
| Báo đang gõ | 20 lần/phút, quá thì bỏ qua |
| `find` và `skip` | 20 lần/phút |
| Chặn và báo cáo | 10 lần/giờ mỗi loại |
| Kích thước một thông điệp | 8 KB |

- WebSocket chỉ nhận `Origin` trùng tên miền của server hoặc nằm trong `ALLOWED_ORIGINS`, hoặc không có `Origin` (app di động).
- Ba báo cáo từ ba IP khác nhau trong 24 giờ thì phiên bị cấm 24 giờ và bị ngắt kết nối ngay.
- Quản trị viên xem báo cáo, cấm và gỡ cấm bằng lệnh `npm run admin`, chạy từ máy của mình và nối thẳng tới Turso. Lệnh cấm này áp dụng cho phiên và có thể kèm IP, có hiệu lực trong vòng một phút.
- IP lấy từ header ghi trong `CLIENT_IP_HEADER`, vì phía trước server có proxy của nơi deploy. Một dải IPv6 /64 tính là một IP.
- IP chỉ được lưu dưới dạng băm HMAC, cùng thời hạn với báo cáo hoặc lệnh cấm.

Giới hạn đã biết: xóa dữ liệu trình duyệt sẽ tạo ID mới, nên chặn và cấm theo phiên có thể bị né. Cấm theo IP chặt hơn nhưng có thể ảnh hưởng người dùng chung mạng, vì vậy không tự động.

### Dữ liệu SQLite

- `reports`: phòng, ID và IP băm của hai bên, lý do, ghi chú, đoạn chat (JSON), thời điểm.
- `blocks`: người chặn, người bị chặn, thời điểm. Tự xóa sau 30 ngày, vì phiên cũng chỉ dài 30 ngày.
- `bans`: loại (`session` hoặc `ip`), giá trị, lý do, hết hạn.

### Giao diện

Một trang, bốn trạng thái. Công nghệ: xem [decision-0002](decision-0002-web-ui.md).

```text
 1. Bắt đầu            2. Đang tìm           3. Đang chat          4. Kết thúc
┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐  ┌──────────────────┐
│     strangr      │  │                  │  │ Người lạ      ⋮  │  │ Người lạ      ⋮  │
│ Chat với người   │  │                  │  ├──────────────────┤  ├──────────────────┤
│ lạ, ẩn danh      │  │ Đang tìm người   │  │ Chào bạn         │  │ Chào bạn         │
│                  │  │ lạ...            │  │         Hi, chào │  │         Hi, chào │
│ [ ] Tôi đủ 18    │  │                  │  │                  │  │ Người lạ đã rời  │
│     tuổi         │  │                  │  ├──────────────────┤  ├──────────────────┤
│ [Tìm người lạ]   │  │      [Hủy]       │  │ [Khác][______][>]│  │ [Tìm người mới]  │
└──────────────────┘  └──────────────────┘  └──────────────────┘  └──────────────────┘
```

- Menu `⋮`: Chặn, Báo cáo (hộp thoại chọn lý do), Rời đi (về màn hình bắt đầu).
- Nút "Người khác" kết thúc cuộc chat và tìm người mới. Nút nằm sát ô nhập nên phải bấm hai lần: lần đầu đổi thành "Chắc chưa?" trong 3 giây.
- Màn hình 1 có quy tắc ngắn và cách xử lý tin nhắn. Lựa chọn 18+ được nhớ trên thiết bị.
- Tin của mình hiện mờ đến khi có `sent`; bị từ chối thì báo ngay tại tin đó.
- Đang tìm mà chưa kết nối được thì hiện "Đang kết nối...".
- Enter để gửi, Shift+Enter để xuống dòng. Dùng được bằng bàn phím và trình đọc màn hình.

### Deploy

Render và Turso, đều miễn phí và không cần thẻ. Xem [decision-0003](decision-0003-render-turso.md).

Biến môi trường: `SESSION_SECRET`, `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `CLIENT_IP_HEADER`, `ALLOWED_ORIGINS`, `HOST`, `PORT`. `SESSION_SECRET` dài ít nhất 32 ký tự và bắt buộc khi `NODE_ENV=production`; khi chạy trên máy mà bỏ trống thì server tự tạo, và phiên mất sau mỗi lần khởi động lại. `DATABASE_URL` cũng bắt buộc khi `NODE_ENV=production`; trên máy thì mặc định là file `apps/server/strangr.sqlite`.

Server ngủ sau 15 phút không có ai dùng. Người đầu tiên vào lại sẽ thấy trang chờ của Render khoảng một phút. Nếu trang đang mở sẵn thì sau 4 giây chờ sẽ hiện "Đang khởi động server, có thể mất một phút...".

## Tiêu chí hoàn thành

Chat:

- [x] Hai client bấm tìm thì cùng nhận `matched` và nhắn được cho nhau.
- [x] Client thứ ba không nhận được tin của phòng đó.
- [x] `skip` đưa người bấm về hàng đợi và báo `ended` cho người kia.
- [x] Đóng kết nối đột ngột thì người kia nhận `ended` với `disconnected`.
- [x] Hai người vừa chat xong không bị ghép lại trong 30 giây, sau đó thì được.
- [x] Token sai, thông điệp sai định dạng hoặc sai trạng thái đều bị từ chối mà không làm sập server.

An toàn:

- [x] Người đã chặn nhau không bao giờ được ghép, kể cả sau khi server khởi động lại.
- [x] Báo cáo lưu đúng 50 tin gần nhất và tự xóa sau 30 ngày.
- [x] Không có báo cáo thì không có tin nhắn nào trong SQLite hay trong log.
- [x] Phiên bị cấm không kết nối được; hết hạn cấm thì kết nối lại được.
- [x] Vượt mỗi giới hạn ở bảng trên thì nhận `rate_limited` hoặc bị từ chối kết nối.

Giao diện và deploy:

- [x] Test trình duyệt với hai cửa sổ đi hết luồng: tìm, chat, bỏ qua, báo cáo.
- [x] Dùng được ở màn hình rộng 360 px.
- [ ] Bàn phím ảo không che ô nhập, thử trên điện thoại thật.
- [ ] Deploy bản mới hoặc server ngủ rồi thức dậy không làm mất báo cáo, chặn và cấm; client tự nối lại.
- [ ] Đăng ký và chạy toàn bộ mà không khai báo thẻ ở đâu.

## Quyết định liên quan

- [0001: Một server, SQLite](decision-0001-sqlite.md)
- [0002: Giao diện web](decision-0002-web-ui.md)
- [0003: Deploy lên Render và Turso](decision-0003-render-turso.md)

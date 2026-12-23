---
status: accepted
date: 2026-12-24
---

# 0003: Bản dùng thử chạy trên Render và Turso, miễn phí và không cần thẻ

## Bối cảnh

Yêu cầu: toàn bộ hệ thống miễn phí, kể cả lúc dùng thử, và đăng ký không cần thẻ visa. Server cần chạy một container giữ được WebSocket. Gói miễn phí không cần thẻ thường không kèm ổ đĩa cố định, nên dữ liệu SQLite phải nằm ở nơi khác.

## Quyết định

- **Server và web:** Render, gói Free, vùng Singapore. Merge vào `main` thì tự deploy từ Dockerfile.
- **Dữ liệu cần giữ** (báo cáo, chặn, cấm): Turso, gói Free. Turso dùng SQLite qua mạng; khi chạy trên máy và khi test thì dùng file SQLite với cùng thư viện `@libsql/client`.
- Không khai báo thẻ ở cả hai nơi, nên không thể phát sinh hóa đơn.

Giới hạn, xem ngày 2026-12-24:

| Nơi | Miễn phí | Khi vượt |
| --- | --- | --- |
| [Render](https://render.com/docs/free) | 750 giờ chạy, [5 GB băng thông](https://render.com/pricing) mỗi tháng; 512 MB RAM | Tạm ngưng đến tháng sau |
| [Turso](https://turso.tech/pricing) | 5 GB, 10 triệu dòng ghi mỗi tháng | Chưa kiểm tra |

## Đã loại

- **Railway:** dùng thử không cần thẻ nhưng [chỉ có 5 USD một lần](https://docs.railway.com/pricing/plans); sau đó [chỉ còn khoảng 1 USD mỗi tháng](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026), không đủ chạy cả tháng.
- **Fly.io, Koyeb, Oracle Cloud, Google Cloud Run:** [cần thẻ khi đăng ký](https://snapdeploy.dev/blog/free-cloud-deployment-platforms-2026-comparison).
- **Cloudflare Workers + Durable Objects:** miễn phí, không cần thẻ và không phải chờ server thức dậy. Đổi lại phải bỏ Fastify và Docker, viết server theo cách riêng của Cloudflare và khó chuyển đi. Đây là phương án thay thế tốt nhất nếu thời gian chờ của Render gây khó chịu.
- **Postgres miễn phí của Render:** bị xóa sau 30 ngày.

## Hệ quả

- **Server ngủ sau 15 phút không có ai dùng.** Người đầu tiên vào lại phải chờ khoảng một phút.
- Render có thể khởi động lại server bất cứ lúc nào, làm ngắt các cuộc chat đang diễn ra.
- Render khuyên không dùng gói Free cho sản phẩm thật. Gói này đủ cho dùng thử, chưa đủ để ra mắt rộng.
- Turso vừa [được Supabase mua lại](https://supabase.com/blog/supabase-is-acquiring-turso). Họ nói người dùng hiện tại không bị ảnh hưởng, nhưng gói Free có thể đổi về sau.
- Turso có thể chưa có vùng Singapore. Vì chỉ đọc ghi khi kết nối, chặn và báo cáo nên không làm chậm tin nhắn.
- Không còn cần ổ đĩa cố định như decision 0001 nêu. Phần còn lại của 0001 giữ nguyên.

## Khi nào xem lại

Khi có người dùng thật đều đặn, khi chạm giới hạn miễn phí, hoặc khi một trong hai gói Free bị thay đổi. Bước nâng cấp đơn giản nhất là gói trả phí của Render, từ 7 USD/tháng, không cần sửa code.

---
status: accepted
date: 2026-12-24
---

# 0003: Deploy MVP lên Railway, vùng Singapore

## Bối cảnh

Theo [decision-0001](decision-0001-sqlite.md), cần nơi chạy đúng một container, có ổ đĩa cố định và giữ được kết nối WebSocket lâu. Giả định người dùng chủ yếu ở Việt Nam, nên server cần ở gần.

## Quyết định

Railway, gói Hobby, vùng Singapore, một bản chạy, một volume cho file SQLite. Merge vào `main` thì tự deploy từ Dockerfile.

- [Có vùng Singapore](https://docs.railway.com/deployments/regions).
- [WebSocket không bị giới hạn thời gian](https://docs.railway.com/networking/public-networking/specs-and-limits).
- [5 USD/tháng, đã gồm 5 USD tài nguyên](https://docs.railway.com/pricing/plans); RAM 10 USD/GB/tháng, volume 0,15 USD/GB/tháng. Một server nhỏ dự kiến nằm trong mức này, chưa đo thật.

Giá xem ngày 2026-12-23.

## Đã loại

- **Fly.io:** phù hợp về kỹ thuật và có thể rẻ hơn, nhưng cần dùng công cụ dòng lệnh và cấu hình nhiều hơn.
- **Render:** 7 USD/tháng cho 512 MB cộng 0,25 USD/GB ổ đĩa, đắt hơn với cùng nhu cầu.
- **VPS tự quản:** chi phí cố định và toàn quyền, nhưng phải tự lo HTTPS, cập nhật và deploy.
- **Vercel, Netlify và các nền tảng serverless:** không chạy được một server giữ trạng thái trong bộ nhớ.

## Hệ quả

- Mỗi lần deploy làm ngắt các cuộc chat đang diễn ra.
- Phải đặt giới hạn chi tiêu và sao lưu volume.
- Dữ liệu nằm ngoài Việt Nam.
- Ít bị khóa vào nhà cung cấp: chỉ cần Docker và một ổ đĩa là chuyển được.

## Khi nào xem lại

Khi hóa đơn vượt 20 USD/tháng, khi kết nối WebSocket hay bị ngắt, hoặc khi yêu cầu pháp lý buộc đặt server ở nơi khác.

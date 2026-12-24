# strangr

Chat ẩn danh 1-1, ghép ngẫu nhiên với người lạ.

- [Brief dự án](docs/brief.md)
- [Quy trình làm việc và các lệnh](CLAUDE.md)

## Chạy thử

Cần Node 24.

```sh
npm ci
npm run dev
```

Mở http://localhost:5173 ở một cửa sổ thường và một cửa sổ ẩn danh để chat với chính mình. Hai tab trong cùng một cửa sổ được tính là một người, nên tab sau sẽ thay tab trước.

## Deploy

Chạy trên Render và Turso, đều miễn phí ([lý do](docs/decision-0003-render-turso.md)). Chỉ cần làm một lần:

1. Trên [Turso](https://app.turso.tech): mở database, lấy URL (dạng `libsql://...`) và tạo một token có quyền đọc và ghi.
2. Trên [Render](https://dashboard.render.com): chọn New > Blueprint, chọn repo này. Render đọc `render.yaml`.
3. Dán URL vào `DATABASE_URL`, token vào `DATABASE_AUTH_TOKEN`, rồi bấm Deploy Blueprint.

Sau đó mỗi lần merge vào `main` và CI qua thì Render tự deploy.

Để xem báo cáo trên bản đã deploy, đặt `DATABASE_URL` và `DATABASE_AUTH_TOKEN` vào file `apps/server/.env` trên máy (file này không được commit), rồi chạy `npm run admin -- reports`.

# strangr

Chat ẩn danh 1-1, ghép ngẫu nhiên với người lạ. Hiện có server/API (`apps/server`) và web (`apps/web`); iOS, Android thêm sau trong cùng repo. Phạm vi: `docs/brief.md`.

## Nguồn sự thật

- Hiện trạng: code và `docs/spec-*.md` (sửa thẳng khi yêu cầu đổi).
- Lý do: `docs/decision-NNNN-*.md` và `git log`.
- Bỏ qua decision có `status: superseded`. Không viết lại decision cũ, tạo file mới thay thế.
- Việc cần làm nằm ở issue và checklist trong PR, không nằm trong `docs/`.

## Quy trình

1. Đọc issue, spec và decision liên quan trước khi làm.
2. Tính năng mới: viết spec từ `docs/template-spec.md`, mở PR chờ duyệt, rồi mới code.
3. Việc nhỏ: bỏ qua spec, chỉ cần `Why` trong PR.
4. Mọi thay đổi đi qua branch và PR. Không push `main`, không tự merge.
5. Chạy lint, type check và test trước khi push.
6. Review làm đổi hướng: sửa docs trước, code sau.
7. Trước khi merge: cập nhật mô tả PR theo bản cuối.

## Mô tả PR

PR được squash merge, nên tiêu đề và mô tả trở thành commit trên `main`.

- Tiêu đề: `feat(server): ...`, `fix(web): ...`, `docs: ...`
- Mô tả: theo mẫu `Why` / `Rejected` / `Decision` / `Closes`. Bỏ dòng không dùng.

## Lệnh

Chạy ở thư mục gốc, cần Node 24 (`.nvmrc`):

```sh
npm ci              # cài đặt
npm run dev         # chạy server và web, mở http://localhost:5173
npm run lint        # kiểm tra; npm run format để tự sửa
npm run typecheck
npm test
npm run build       # biên dịch cả hai app ra dist/
npm start           # chạy bản build, mở http://localhost:3000
npm run test:e2e    # test trình duyệt trên bản build; lần đầu cần: npx playwright install chromium
npm run admin -- reports   # xem báo cáo; chạy không tham số để xem các lệnh khác
```

## Quy ước

- Docs viết tiếng Việt; code, tên biến và comment viết tiếng Anh.
- Component trong `apps/web/src/components/ui` lấy từ shadcn/ui, giữ gần bản gốc.
- Mọi chuỗi hiển thị nằm trong `apps/web/src/vi.ts`.
- Không ghi nội dung tin nhắn vào log.
- Trạng thái là union có `kind` và `switch` đủ nhánh; logic là hàm thuần, class chỉ để giữ tài nguyên; interface chỉ khi có hai cài đặt. Xem `docs/decision-0005-adt-functional-core.md`.

## Khi chưa rõ

Hỏi, không tự đoán yêu cầu. Không sửa test chỉ để cho qua.

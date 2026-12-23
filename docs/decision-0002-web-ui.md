---
status: accepted
date: 2026-12-24
---

# 0002: Web dùng React, Vite, Tailwind và shadcn/ui, do Fastify phục vụ

## Bối cảnh

Cần một giao diện đơn giản để đưa MVP ra người dùng nhanh nhất. App chỉ có một trang với bốn trạng thái, không cần SEO cho nội dung chat. iOS và Android sẽ làm sau.

## Quyết định

- React + Vite + TypeScript, build ra file tĩnh.
- Tailwind CSS và shadcn/ui cho nút, hộp thoại, menu. Mã của component nằm trong repo nên sửa tự do.
- Fastify phục vụ luôn các file tĩnh: một lần deploy, một tên miền, không cần cấu hình CORS.
- Chuỗi hiển thị nằm trong một file `vi.ts`, chưa dùng thư viện đa ngôn ngữ.

## Đã loại

- **Next.js:** render phía server không có ích cho màn hình chat, mà thêm một server phải chạy cạnh Fastify.
- **HTML và JavaScript thuần:** ít phụ thuộc nhất, nhưng phải tự làm hộp thoại, menu và quản lý trạng thái, dễ thiếu phần hỗ trợ bàn phím và trình đọc màn hình.
- **React Native / Expo cho cả web và mobile:** dùng chung được nhiều code hơn, nhưng làm bản web đầu tiên chậm hơn.
- **Bộ giao diện chat có sẵn:** thường gắn với dịch vụ chat trả phí hoặc với mô hình có tài khoản và lịch sử.

## Hệ quả

- Giao diện và API được deploy cùng nhau.
- iOS và Android dùng lại API và giao thức, không dùng lại component web.

## Khi nào xem lại

Khi cần trang nội dung phục vụ SEO, hoặc khi bắt đầu làm iOS và Android.

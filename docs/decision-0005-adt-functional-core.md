---
status: accepted
date: 2026-12-24
---

# 0005: Trạng thái là ADT, logic là hàm thuần, class chỉ để giữ tài nguyên

## Bối cảnh

Sau v0.1.0, An muốn code theo clean code, dùng ADT (kiểu dữ liệu đại số: union có trường `kind`) và pattern matching thay vì OOP, và chỉ thêm abstraction khi thật sự cần.

Rà code lúc đó thấy hai chỗ đau nhất đều cùng một gốc: trạng thái được mô tả bằng nhiều trường rời và cờ, nên có những tổ hợp vô nghĩa mà kiểu vẫn cho phép, còn logic đổi trạng thái nằm lẫn với gửi socket, hẹn giờ và lưu dữ liệu.

## Quyết định

- **Trạng thái là union có `kind`** (hoặc `phase`, `type`), mỗi nhánh chỉ có trường dùng được ở nhánh đó. Xử lý bằng `switch` trên `kind`, có kiểm tra đủ nhánh (`assertNever`).
- **Logic là hàm thuần**: nhận trạng thái và sự kiện, trả trạng thái mới và danh sách việc cần làm (gửi gì, hẹn giờ gì, lưu gì). Không đọc giờ, không gọi mạng.
- **Lớp vỏ làm I/O**: phần giữ socket, timer, database thực hiện danh sách việc đó. Chỉ chỗ này được dùng `class`, vì nó giữ tài nguyên cần đóng.
- **Interface chỉ khi có hai cài đặt thật**, hoặc ở ranh giới đã ghi trong [decision-0001](decision-0001-sqlite.md) (`Matchmaker`, `SafetyStore`).
- **Lỗi đoán trước được** (dữ liệu sai, sai trạng thái) trả về dưới dạng giá trị `{ ok: false, ... }`. `throw` chỉ cho lỗi không lường trước.
- Không thêm thư viện cho việc này: TypeScript đủ dùng.

## Đã loại

- **Viết lại toàn bộ theo một thư viện FP** (Effect, fp-ts): mạnh nhưng nặng, khó đọc với người mới, và đổi cả cách viết test.
- **Giữ nguyên OOP, chỉ tách file**: không bỏ được các tổ hợp trạng thái vô nghĩa, là nguồn lỗi chính.
- **Bỏ mọi class**: những chỗ giữ socket, timer và kết nối database vẫn cần một chỗ sở hữu và đóng chúng; thay bằng closure cũng là class trá hình.

# Stress Test đồng thời (Concurrency Control)

Hai kịch bản này dùng `fetch` có sẵn của Node.js (không cài thêm thư viện ngoài) để bắn đồng thời ~27–28 request vào Backend API đang chạy tại `http://localhost:5000`.

## Cách chạy

1. Đảm bảo đã có dữ liệu mẫu đầy đủ trong `gym_booking_app`:
   ```powershell
   cd backend
   npm run seed:reset
   ```
2. Bật Backend ở terminal 1:
   ```powershell
   cd backend
   npm run dev
   ```
3. Chạy kiểm thử tải ở terminal 2:
   ```powershell
   cd backend
   npm run stress:pt
   npm run stress:class
   ```

## Kỳ vọng kết quả
- **`stress:pt` (`test-pt-double-booking.ts`)**: 27 hội viên cùng đặt 1 khung giờ trống của PT #1 → **đúng `1` request `201 Created`**, `26` request `409 Conflict` (`PG_EXCLUSION_VIOLATION`), `0` lỗi `5xx`. Script tự hủy slot test sau khi kiểm chứng.
- **`stress:class` (`test-class-overbooking.ts`)**: Tạo 1 lớp `max_capacity = 2`, giữ trước `1/2` chỗ, 27 hội viên (thẻ Monthly còn hạn) cùng tranh chỗ cuối `2/2` → **đúng `1` request `201 Created`**, `26` request `409 Conflict` (`PG_BUSINESS_RULE`), `0` lỗi `5xx`, sĩ số thực tế trên `v_class_fill_rate` = **`2/2`**.

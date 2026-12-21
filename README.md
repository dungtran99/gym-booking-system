# Hệ thống Quản lý và Đặt lịch Phòng Gym (Gym & Fitness Booking System)

Đồ án môn Cơ sở dữ liệu — Trường ĐH Công nghệ Giao thông Vận tải (UTT).

## Công nghệ cốt lõi
- **CSDL:** PostgreSQL (9 bảng chuẩn 3NF, Exclusion Constraint `btree_gist`, Pessimistic Locking `FOR UPDATE`, Triggers, Partial/Composite Indexes, SQL Views)
- **Backend:** Node.js, ExpressJS, TypeScript, Prisma ORM + Raw SQL
- **Frontend:** ReactJS (Vite), TypeScript, TailwindCSS

## Quy ước nhánh Git
- `main`: Bản ổn định để báo cáo và demo (không push trực tiếp).
- `dev`: Nhánh tích hợp chung của cả nhóm.
- `feat/<ten>-<chuc-nang>`: Nhánh code tính năng (VD: `feat/minh-auth`, `feat/tuyen-gym-classes`). Code xong tạo Pull Request (PR) vào `dev`.
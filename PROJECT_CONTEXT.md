# PROJECT CONTEXT — Hệ thống Quản lý và Đặt lịch Phòng Gym (Gym & Fitness Booking System)

---

## 1. Thông tin chung & Bối cảnh dự án

- **Đề tài:** Xây dựng Hệ thống Quản lý và Đặt lịch Phòng Gym (Gym & Fitness Booking System)
- **Môn học:** Đồ án Cơ sở dữ liệu — Trường ĐH Công nghệ Giao thông Vận tải (UTT)
- **Giảng viên hướng dẫn:** ThS. Trần Đức Thắng
- **Nhóm:** Nhóm 11 (5 thành viên)
- **Người đang trực tiếp làm việc:** Trần Văn Dũng (Nhóm trưởng)
- **Môi trường phát triển:** Windows, PostgreSQL 19 (pgAdmin 4), VS Code + Google Antigravity, Node.js + npm

---

## 2. Công nghệ đã chốt (Tech Stack)

| Tầng                     | Công nghệ                                     | Lưu ý kỹ thuật bắt buộc                                                                                                                                                                                  |
| :----------------------- | :-------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Database (Trọng tâm)** | **PostgreSQL 19** (`btree_gist`)              | 9 bảng chuẩn 3NF, tên bảng & cột **100% `snake_case` viết thường**. Dùng `TIMESTAMPTZ` (múi giờ `Asia/Ho_Chi_Minh`) và `NUMERIC(12,2)` cho tiền tệ.                                                      |
| **Backend**              | **Node.js + ExpressJS + TypeScript**          | Dùng **Prisma ORM v6** (`prisma@6`, `@prisma/client@6`) cho Schema/CRUD kết hợp **Raw SQL** (`$queryRaw`, Custom SQL Migration) cho `FOR UPDATE`, `Exclusion Constraint`, `Trigger`, `Function`, `View`. |
| **Xác thực & Bảo mật**   | **JWT + Bcrypt + dotenv**                     | Phân quyền RBAC 3 cấp: `Admin`, `PT`, `Member`.                                                                                                                                                          |
| **Frontend**             | **ReactJS (Vite) + TypeScript + TailwindCSS** | Dùng **FullCalendar** cho lịch đặt PT/Lớp nhóm và **Recharts / Chart.js** cho Admin Dashboard.                                                                                                           |
| **Kiểm thử tải**         | **Node.js Concurrency Script / k6**           | Bắn đồng thời 30–50 request vào 1 slot PT / 1 chỗ cuối lớp nhóm để chứng minh không bị Race Condition.                                                                                                   |

> **QUY TẮC QUAN TRỌNG VỀ PRISMA:**
>
> - Giữ nguyên **Prisma v6** (KHÔNG nâng cấp lên Prisma 7/8).
> - Đang dùng `backend/prisma.config.ts` kết hợp `import "dotenv/config";` (cài gói `dotenv`) để nạp biến môi trường từ `backend/.env`.
> - Tên database cho ứng dụng Backend là **`gym_booking_app`** (database `gym_booking_db` dùng riêng để chạy 4 file SQL thuần & benchmark 45.000 dòng trên pgAdmin 4).

---

## 3. Phân công 5 thành viên (Cắt dọc theo Module — Vertical Slice)

Mỗi thành viên chịu trách nhiệm trọn gói: **CSDL chuyên sâu + API Backend (`backend/src/modules/<module>`) + Giao diện Frontend (`frontend/src/pages/<page>`) + Việc phụ trợ**.

1. **Trần Văn Dũng (Nhóm trưởng):**
   - **Phân hệ:** Kiến trúc hệ thống & Đặt lịch 1-1 với PT (`pt_bookings`).
   - **Lõi CSDL:** ERD 9 bảng 3NF, `Transaction + SELECT ... FOR UPDATE`, `Exclusion Constraint` (`no_overlapping_pt_bookings`), Trigger chống trùng lịch chéo 2 chiều (`pt_bookings` ↔ `gym_classes`).
   - **Backend/Frontend:** Dựng base source BE/FE, `error.middleware.ts`, API đặt/hủy lịch PT (`modules/pt-bookings/`), giao diện FullCalendar chọn slot PT.
   - **Phụ trợ:** Quản lý Git, review PR, quản lý Prisma Migrations.

2. **Hoàng Minh Tuyền (Nhóm phó):**
   - **Phân hệ:** Lớp học nhóm & Kiểm soát sức chứa (`gym_classes`, `class_registrations`).
   - **Lõi CSDL:** Stored Function `fn_register_gym_class` khóa dòng chống vượt `max_capacity`, `Exclusion Constraint` (`no_overlapping_instructor_classes`), Benchmark `EXPLAIN (ANALYZE, BUFFERS)`.
   - **Backend/Frontend:** API CRUD lớp nhóm & đăng ký/hủy lớp (`modules/gym-classes/`), UI danh sách lớp + bộ lọc + đăng ký thời gian thực.
   - **Phụ trợ:** Viết script Stress Test trong `stress-test/`.

3. **Nguyễn Huyền Trang:**
   - **Phân hệ:** Gói tập, Thẻ hội viên & Thanh toán (`packages`, `memberships`, `payments`).
   - **Lõi CSDL:** ACID Transaction mua/gia hạn gói + thanh toán đồng bộ (lỗi thì `ROLLBACK`), Trigger `trg_init_membership_from_package` (tự tính `end_date` & `sessions_left`), View `v_memberships_effective_status`.
   - **Backend/Frontend:** API gói tập & mua/gia hạn thẻ (`modules/packages-memberships/`), dựng layout UI chung (Header/Sidebar), màn hình Bảng giá & Thanh toán.
   - **Phụ trợ:** Chủ biên Báo cáo Word & Slide thuyết trình.

4. **Nguyễn Duy Minh:**
   - **Phân hệ:** Tài khoản, Phân quyền (RBAC), Hồ sơ PT & Điểm danh (`users`, `pt_profiles`, `check_ins`).
   - **Lõi CSDL:** `UNIQUE`, `CHECK`, Trigger `trg_validate_pt_role` (chỉ `role = 'PT'` mới tạo được `pt_profiles`), Trigger `trg_after_check_in` (trừ `sessions_left`, tự đổi thẻ sang `'Expired'` khi về `0`, cập nhật `Completed`/`Attended`).
   - **Backend/Frontend:** API Auth + middleware JWT/RBAC (`modules/auth-users/`), API Check-in/Check-out (`modules/check-ins/`), UI Đăng nhập/Đăng ký & màn hình điểm danh PT.
   - **Phụ trợ:** Script Seed Data lớn & Postman Collection.

5. **Đinh Tuấn Tài:**
   - **Phân hệ:** Thống kê Admin, Quản trị & Kiểm thử (`admin-stats`).
   - **Lõi CSDL:** 3 SQL Views báo cáo (`v_monthly_revenue`, `v_top_pts`, `v_class_fill_rate`), Partial Index tối ưu `GROUP BY`, Backup & Restore bằng `pg_dump`.
   - **Backend/Frontend:** API thống kê & quản trị User/PT (`modules/admin-stats/`), UI Admin Dashboard (biểu đồ doanh thu, Top PT, tỷ lệ lấp đầy).
   - **Phụ trợ:** QA — viết `docs/test_cases.xlsx`, test chéo và theo dõi Bug.

---

## 4. Thiết kế CSDL chuẩn 3NF (9 bảng & Lõi PostgreSQL)

### 4.1. Danh sách 9 bảng (`snake_case`)

1. `users(id, full_name, email[UK], password_hash, phone[UK], role[Admin|PT|Member], created_at)`
2. `pt_profiles(id, user_id[FK->users, UK], specialty, experience_years, bio, is_active)`
3. `packages(id, name[UK], package_type[Monthly|Session|PT_1on1], duration_days, total_sessions, price, is_active)`
4. `memberships(id, user_id[FK], package_id[FK], start_date, end_date, sessions_left, status[Pending|Active|Expired|Cancelled], created_at)`
5. `payments(id, membership_id[FK], amount, payment_method[Cash|BankTransfer|Card|EWallet], status[Pending|Paid|Failed|Refunded], paid_at)` — _Lưu snapshot `amount` tại thời điểm mua để không sai doanh thu khi đổi giá gói._
6. `gym_classes(id, class_name, instructor_id[FK->pt_profiles], max_capacity, start_time, end_time, status[Scheduled|Completed|Cancelled])`
7. `class_registrations(id, class_id[FK], membership_id[FK], status[Confirmed|Cancelled|Attended], registered_at)` — `UNIQUE(class_id, membership_id)`
8. `pt_bookings(id, membership_id[FK], pt_id[FK->pt_profiles], start_time, end_time, status[Pending|Confirmed|Cancelled|Completed], created_at)`
9. `check_ins(id, membership_id[FK], pt_booking_id[FK, UK], class_registration_id[FK, UK], verified_by[FK->users], check_in_time, check_out_time)` — `CHECK(NOT (pt_booking_id IS NOT NULL AND class_registration_id IS NOT NULL))`

### 4.2. Các đối tượng PostgreSQL nâng cao đã thiết kế

- **Extension:** `btree_gist`
- **2 Exclusion Constraints (dùng khoảng nửa mở `tstzrange(start_time, end_time, '[)') WITH &&`):**
  - `no_overlapping_pt_bookings` trên `pt_bookings` (`WHERE status IN ('Pending', 'Confirmed')`)
  - `no_overlapping_instructor_classes` trên `gym_classes` (`WHERE status = 'Scheduled'`)
- **5 Triggers:**
  1. `trg_validate_pt_role` (`pt_profiles`): chỉ `users.role = 'PT'` mới có hồ sơ PT.
  2. `trg_init_membership_from_package` (`memberships`): tự tính `end_date = start_date + duration_days` và `sessions_left = total_sessions`.
  3. `trg_check_pt_booking_rules` (`pt_bookings`): khóa dòng `pt_profiles FOR UPDATE`, kiểm tra thẻ `Active`/đúng loại `PT_1on1`/còn hạn/còn buổi, chặn trùng lịch chéo với `gym_classes`.
  4. `trg_check_gym_class_cross_overlap` (`gym_classes`): khóa dòng `pt_profiles FOR UPDATE`, chặn xếp lớp trùng với `pt_bookings`.
  5. `trg_after_check_in` (`check_ins`): kiểm tra người xác nhận (`PT`/`Admin`), khóa dòng `memberships FOR UPDATE`, trừ 1 buổi nếu `sessions_left IS NOT NULL`, tự đổi `status = 'Expired'` khi về `0`, đồng thời đổi `pt_bookings.status = 'Completed'` hoặc `class_registrations.status = 'Attended'`.
- **1 Stored Function:** `fn_register_gym_class(p_class_id INT, p_membership_id INT) RETURNS INT` — khóa dòng `gym_classes FOR UPDATE`, kiểm tra thẻ hợp lệ, đếm số chỗ `Confirmed`/`Attended`, chặn vượt `max_capacity`, rồi `INSERT` trả về `id`.
- **5 Indexes (không tạo trùng trên PK/UNIQUE):**
  - Composite: `idx_memberships_user_status`, `idx_class_registrations_class_status` (có trong `schema.prisma`)
  - Partial: `idx_pt_bookings_pt_time_active`, `idx_gym_classes_start_time_scheduled`, `idx_payments_paid_at_paid` (tạo trong Custom Migration 2)
- **4 SQL Views:** `v_memberships_effective_status`, `v_monthly_revenue`, `v_top_pts`, `v_class_fill_rate`.

---

## 5. Cấu trúc thư mục Monorepo hiện tại

```text
gym-booking-system/
├── .gitattributes                          # Chuẩn hóa LF/CRLF và file binary (.dump, .docx)
├── .gitignore                              # Đã chặn .env, node_modules/, dist/, file tạm Office
├── README.md                               # Hướng dẫn cài đặt, demo, stress test & backup
├── PROJECT_CONTEXT.md                      # File bộ nhớ này
├── database/
│   ├── backup/
│   │   ├── README.md                       # Hướng dẫn pg_dump & pg_restore
│   │   ├── gym_booking_app_backup.sql      # Bản backup SQL thuần (UTF-8)
│   │   └── gym_booking_app.dump            # Bản backup nén custom format
│   ├── 01_gym_booking_init.sql             # ĐÃ CÓ — Tạo 9 bảng + lõi PG + data mẫu
│   ├── 02_gym_booking_test_and_demo.sql    # ĐÃ CÓ — 8 bài test (gồm test khóa 2 tab)
│   ├── 03_gym_booking_seed_10k.sql         # ĐÃ CÓ — Sinh 45.000+ dòng benchmark
│   └── 04_gym_booking_benchmark.sql        # ĐÃ CÓ — Đo EXPLAIN (ANALYZE, BUFFERS)
├── backend/
│   ├── node_modules/                       # prisma@6, @prisma/client@6, express@4, zod, ...
│   ├── package.json & package-lock.json    # Có scripts dev, typecheck, build, seed:reset, stress:*
│   ├── tsconfig.json                       # Chuẩn TypeScript cho Express
│   ├── .env & .env.example                 # DATABASE_URL, PORT, JWT_SECRET, FRONTEND_URL
│   ├── prisma.config.ts                    # Đã import "dotenv/config"
│   ├── prisma/
│   │   ├── schema.prisma                   # Lược đồ 9 bảng 3NF
│   │   ├── seed.ts                         # Seed 1 Admin, 4 PT, 30 Member, 58 thanh toán (6 tháng)
│   │   └── migrations/                     # 2 Migrations: init_tables & add_pg_advanced
│   └── src/
│       ├── index.ts                        # Entry point Express (port 5000) + /api/health
│       ├── config/prisma.ts                # Singleton PrismaClient
│       ├── utils/app-error.ts              # Class AppError
│       ├── middlewares/                    # auth.middleware.ts, error.middleware.ts
│       └── modules/                        # Hoàn thiện đủ 6/6 phân hệ (routes/controller/service)
├── frontend/
│   ├── .env & .env.example                 # VITE_API_URL
│   ├── package.json & tsconfig.json & vite.config.ts & index.html
│   └── src/
│       ├── App.tsx & main.tsx & index.css
│       ├── types/auth.ts
│       ├── utils/labels.ts                 # Ánh xạ tiếng Việt dùng chung cho 7 nhóm trạng thái
│       ├── services/api.ts                 # Axios instance + Bearer JWT + getApiErrorMessage
│       ├── contexts/AuthContext.tsx        # login, register, logout, /auth/me
│       ├── components/                     # MainLayout.tsx, ProtectedRoute.tsx
│       └── pages/                          # Hoàn thiện đủ 7 trang (gồm FullCalendar v7 & Recharts)
├── stress-test/
│   ├── README.md                           # Hướng dẫn chạy stress test đồng thời
│   ├── test-pt-double-booking.ts           # 27 req đồng thời vào 1 slot PT -> 1 (201) / 26 (409)
│   └── test-class-overbooking.ts           # 27 req tranh 1 chỗ cuối -> 1 (201) / 26 (409)
└── docs/
    ├── diagrams/                           # Chứa ảnh ERD, Use Case, Kiến trúc
    ├── De_cuong_Do_an_CSDL_Nhom_11.docx    # Đề cương nhóm 11
    ├── postman_collection.json             # Postman Collection v2.1 đủ 7 nhóm API
    └── test_cases.csv                      # 20 test case (UTF-8 BOM mở trực tiếp bằng Excel)
```

---

## 6. Trạng thái hiện tại & Các bước làm tiếp theo (Exact Next Steps)

### Đã hoàn thành

- [x] GĐ 1: Chốt đề cương 9 bảng 3NF, Use Case chuẩn UML, phân công 5 người.
- [x] GĐ 2: Hoàn thiện & tinh chỉnh 4 file SQL thuần (`01` → `04`) cho `gym_booking_db`, chạy thành công 2 Prisma Migrations (`init_tables`, `add_pg_advanced`) trên `gym_booking_app`.
- [x] GĐ 3 (100% Backend + Frontend):
  - Dựng lõi Backend (Express v4 + TS + Prisma v6 + JWT/RBAC + `error.middleware.ts` map chuẩn `23P01`, `23505`, `P0001`, `23514`, `23503`).
  - Hoàn thiện cả **6/6 phân hệ API**: `auth-users`, `packages-memberships`, `pt-bookings`, `gym-classes`, `check-ins`, `admin-stats`.
  - Hoàn thiện cả **7/7 trang Frontend**: Login/Register, Dashboard, PT Bookings (**FullCalendar v7**), Gym Classes (đăng ký/hủy/xem học viên/tạo lớp), Packages & Memberships (3 tab + ACID purchase), Check-ins (3 mode + check-out), Admin Stats (**Recharts** 6 tháng doanh thu + Top PT + Quản trị User/PT).
  - Áp dụng tầng ánh xạ nhãn tiếng Việt dùng chung (`frontend/src/utils/labels.ts`), giữ nguyên mã chuẩn tiếng Anh trong CSDL.
- [x] GĐ 4 (Phần kỹ thuật):
  - Mở rộng `backend/prisma/seed.ts` (hỗ trợ `npm run seed:reset`: 1 Admin, 4 PT, 30 Member, 58 thanh toán 6 tháng, 10 lớp, 14 lịch PT, 6 check-in).
  - Viết & chạy PASS 100% cả 2 script kiểm thử tải đồng thời (`stress:pt`: 1/26/0 trong 427 ms; `stress:class`: 1/26/0 trong 261 ms).
  - Sao lưu thực tế `gym_booking_app` bằng `pg_dump` (`.sql` & `.dump`) trong `database/backup/` kèm hướng dẫn `pg_restore`.
  - Hoàn thiện `docs/postman_collection.json`, `docs/test_cases.csv`, `.gitattributes`, và cập nhật đồng bộ `README.md`.

### Phần việc hoàn thiện hồ sơ nộp & bảo vệ cuối kỳ (không còn nợ code lõi)

1. Bổ sung ảnh sơ đồ nét (ERD 9 bảng 3NF, Use Case, Sequence Diagram) vào `docs/diagrams/`.
2. Chạy [04_gym_booking_benchmark.sql](file:///d:/DoAnCSDL/gym-booking-system/database/04_gym_booking_benchmark.sql) trên `gym_booking_db` để chụp ảnh kết quả `EXPLAIN (ANALYZE, BUFFERS)` đưa vào Báo cáo Word & Slide thuyết trình.
3. Chốt `git add .` & `git commit`, rồi đẩy lên GitHub (`main` & `dev`) khi nhóm sẵn sàng.

---

## 7. Quy ước code & nguyên tắc làm việc cho AI Agent

- Luôn giữ đồng bộ 100% giữa `prisma/schema.prisma`, Migration 2 SQL và các câu lệnh Raw SQL trong Service (tên bảng/cột luôn là `snake_case`).
- Khi tạo `Membership` trong Prisma, lưu ý `endDate` là `NOT NULL` trong schema: hoặc tính sẵn từ `package.durationDays` ở Service, hoặc dùng `$queryRaw` để Trigger `trg_init_membership_from_package` tự điền `end_date` & `sessions_left` (nên thống nhất cách làm để demo rõ Trigger).
- Không sửa tay các file Migration đã áp dụng lên DB; nếu cần thay đổi cấu trúc DB thì luôn tạo Migration mới.
- Không đẩy `.env` và `node_modules/` lên Git.

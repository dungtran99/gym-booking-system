# PROJECT CONTEXT — Hệ thống Quản lý và Đặt lịch Phòng Gym (Gym & Fitness Booking System)

> **Hướng dẫn cho AI Agent (Google Antigravity):**
> Hãy đọc kỹ file này trước khi đề xuất, sửa code hoặc chạy lệnh terminal. Mọi quyết định về kiến trúc CSDL, phiên bản thư viện, quy ước đặt tên và tiến độ hiện tại đều đã được chốt ở đây. Giao tiếp với người dùng bằng **tiếng Việt**, gọi người dùng là **anh Dũng**, phân tích rõ ràng, thực chiến và đúng trọng tâm môn Đồ án Cơ sở dữ liệu.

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

| Tầng | Công nghệ | Lưu ý kỹ thuật bắt buộc |
| :--- | :--- | :--- |
| **Database (Trọng tâm)** | **PostgreSQL 19** (`btree_gist`) | 9 bảng chuẩn 3NF, tên bảng & cột **100% `snake_case` viết thường**. Dùng `TIMESTAMPTZ` (múi giờ `Asia/Ho_Chi_Minh`) và `NUMERIC(12,2)` cho tiền tệ. |
| **Backend** | **Node.js + ExpressJS + TypeScript** | Dùng **Prisma ORM v6** (`prisma@6`, `@prisma/client@6`) cho Schema/CRUD kết hợp **Raw SQL** (`$queryRaw`, Custom SQL Migration) cho `FOR UPDATE`, `Exclusion Constraint`, `Trigger`, `Function`, `View`. |
| **Xác thực & Bảo mật** | **JWT + Bcrypt + dotenv** | Phân quyền RBAC 3 cấp: `Admin`, `PT`, `Member`. |
| **Frontend** | **ReactJS (Vite) + TypeScript + TailwindCSS** | Dùng **FullCalendar** cho lịch đặt PT/Lớp nhóm và **Recharts / Chart.js** cho Admin Dashboard. |
| **Kiểm thử tải** | **Node.js Concurrency Script / k6** | Bắn đồng thời 30–50 request vào 1 slot PT / 1 chỗ cuối lớp nhóm để chứng minh không bị Race Condition. |

> **QUY TẮC QUAN TRỌNG VỀ PRISMA:**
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
5. `payments(id, membership_id[FK], amount, payment_method[Cash|BankTransfer|Card|EWallet], status[Pending|Paid|Failed|Refunded], paid_at)` — *Lưu snapshot `amount` tại thời điểm mua để không sai doanh thu khi đổi giá gói.*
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
├── .gitignore                              # Đã có
├── README.md                               # Đã có
├── PROJECT_CONTEXT.md                      # File bộ nhớ này
├── database/
│   ├── backup/.gitkeep                     # Chờ Tài backup pg_dump (GĐ 4)
│   ├── 01_gym_booking_init.sql             # ĐÃ CÓ — Tạo 9 bảng + lõi PG + data mẫu
│   ├── 02_gym_booking_test_and_demo.sql    # ĐÃ CÓ — 8 bài test (gồm test khóa 2 tab)
│   ├── 03_gym_booking_seed_10k.sql         # ĐÃ CÓ — Sinh 45.000+ dòng benchmark
│   └── 04_gym_booking_benchmark.sql        # ĐÃ CÓ — Đo EXPLAIN (ANALYZE, BUFFERS)
├── backend/
│   ├── node_modules/                       # Đã cài prisma@6, @prisma/client@6
│   ├── package.json & package-lock.json    # Đã có
│   ├── .env                                # Đã sửa DATABASE_URL với user postgres
│   ├── prisma.config.ts                    # Đang có (cần cài dotenv + import "dotenv/config")
│   └── prisma/
│       └── schema.prisma                   # Đã dán lược đồ 9 bảng
├── frontend/.gitkeep                       # Chưa khởi tạo Vite + React
├── stress-test/.gitkeep                    # Chưa viết (GĐ 4)
└── docs/
    ├── diagrams/                           # Chứa ảnh ERD, Use Case, Kiến trúc
    └── De_cuong_Do_an_CSDL_Nhom_11.docx    # Đã có
```

---

## 6. Trạng thái hiện tại & Các bước làm tiếp theo (Exact Next Steps)

### Đã hoàn thành
- [x] GĐ 1: Chốt đề cương 9 bảng 3NF, Use Case chuẩn UML, phân công 5 người.
- [x] GĐ 2: Hoàn thiện 4 file SQL thuần (`01` → `04`) và file SQL cho Prisma Custom Migration 2 (`prisma_custom_migration_pg_advanced.sql`).
- [x] Dựng cây thư mục Monorepo trên máy; cài xong `prisma@6` và `@prisma/client@6` trong `backend/`; dán `schema.prisma` và cấu hình `.env`.

### Đang dừng tại đây — Việc cần làm NGAY (Mở đầu GĐ 3)
1. **Hoàn tất Prisma + 2 Migrations trong `backend/`:**
   - Cài `dotenv` (`npm install dotenv`), thêm `import "dotenv/config";` vào dòng 1 của `backend/prisma.config.ts`.
   - Tạo `backend/.env.example` và xóa file `backend/.gitignore` bị trùng với file gốc.
   - Chạy Migration 1: `npx prisma migrate dev --name init_tables`.
   - Tạo Migration 2 rỗng: `npx prisma migrate dev --name add_pg_advanced --create-only`, dán toàn bộ SQL nâng cao (`btree_gist`, `CHECK`, `Exclusion Constraint`, 3 Partial Indexes, 5 Triggers, `fn_register_gym_class`, 4 SQL Views) vào file `migration.sql` vừa sinh, rồi chạy `npx prisma migrate dev`.
2. **Dựng khung Backend (Express + TypeScript):**
   - Cài các gói: `express`, `cors`, `bcryptjs`, `jsonwebtoken`, `zod` và devDeps: `typescript`, `tsx`, `@types/node`, `@types/express`, `@types/cors`, `@types/bcryptjs`, `@types/jsonwebtoken`.
   - Tạo `tsconfig.json`, cập nhật scripts trong `package.json` (`"dev": "tsx watch src/index.ts"`).
   - Tạo cấu trúc `src/index.ts`, `src/config/prisma.ts`, `src/middlewares/auth.middleware.ts`, `src/middlewares/error.middleware.ts`.
   - **Yêu cầu cho `error.middleware.ts`:** Phải bắt được lỗi từ PostgreSQL trả qua Prisma (`PrismaClientKnownRequestError` và lỗi Raw SQL) để trả mã HTTP chuẩn & thông báo tiếng Việt dễ hiểu:
     - PostgreSQL `23P01` (Exclusion violation — trùng khung giờ PT/lớp) → `409 Conflict`
     - PostgreSQL `23505` / Prisma `P2002` (Unique violation — trùng email, trùng đăng ký lớp) → `409 Conflict`
     - PostgreSQL `23514` (Check violation) & `P0001` (`RAISE EXCEPTION` từ Trigger/Function như hết chỗ, thẻ hết hạn, sai role PT) → `400 Bad Request` hoặc `409 Conflict`
     - PostgreSQL `23503` / Prisma `P2003` (Foreign key violation) → `400 Bad Request`
   - Tạo sẵn 6 thư mục rỗng/skeleton trong `src/modules/` cho 5 thành viên (`auth-users`, `check-ins`, `packages-memberships`, `gym-classes`, `pt-bookings`, `admin-stats`), mỗi module theo chuẩn 3 file: `*.routes.ts`, `*.controller.ts`, `*.service.ts`.
   - Viết trước API mẫu hoàn chỉnh cho module trọng tâm **`pt-bookings`** (có `prisma.$transaction` + `SELECT ... FOR UPDATE`) và **`gym-classes`** (gọi `SELECT fn_register_gym_class($1, $2)`).
3. **Dựng khung Frontend (ReactJS Vite + TS + TailwindCSS):**
   - Khởi tạo trong `frontend/` bằng Vite React-TS, cấu hình TailwindCSS, React Router, Axios instance tự gắn JWT Bearer token.
4. **Đẩy nhánh `main` và `dev` lên GitHub** để cả 5 thành viên bắt đầu tách nhánh `feat/<ten>-<chuc-nang>` code song song.
5. **GĐ 4 (Sau khi hoàn thiện API):** Viết 2 script Stress Test trong `stress-test/` (`test-pt-double-booking.ts` và `test-class-overbooking.ts`), viết `docs/test_cases.xlsx`, thực hành `pg_dump` backup vào `database/backup/`.

---

## 7. Quy ước code & nguyên tắc làm việc cho AI Agent

- Luôn giữ đồng bộ 100% giữa `prisma/schema.prisma`, Migration 2 SQL và các câu lệnh Raw SQL trong Service (tên bảng/cột luôn là `snake_case`).
- Khi tạo `Membership` trong Prisma, lưu ý `endDate` là `NOT NULL` trong schema: hoặc tính sẵn từ `package.durationDays` ở Service, hoặc dùng `$queryRaw` để Trigger `trg_init_membership_from_package` tự điền `end_date` & `sessions_left` (nên thống nhất cách làm để demo rõ Trigger).
- Không sửa tay các file Migration đã áp dụng lên DB; nếu cần thay đổi cấu trúc DB thì luôn tạo Migration mới.
- Không đẩy `.env` và `node_modules/` lên Git.

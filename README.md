# Hệ thống Quản lý và Đặt lịch Phòng Gym (Gym & Fitness Booking System)

Đồ án môn **Cơ sở dữ liệu** — Trường Đại học Công nghệ Giao thông Vận tải (UTT)  
**Giảng viên hướng dẫn:** ThS. Trần Đức Thắng  
**Nhóm thực hiện:** Nhóm 11 (5 thành viên) — Nhóm trưởng: **Trần Văn Dũng**

---

## 1. Công nghệ cốt lõi

| Tầng | Công nghệ sử dụng | Điểm nhấn kỹ thuật |
| :--- | :--- | :--- |
| **Database (Trọng tâm)** | **PostgreSQL 19** (`btree_gist`) | 9 bảng chuẩn **3NF** (`snake_case`), 2 **Exclusion Constraints** (`tstzrange` nửa mở `[)`), 5 **Triggers**, 1 **Stored Function** (`FOR UPDATE`), 3 **Partial** & 2 **Composite Indexes**, 4 **SQL Views**. |
| **Backend** | **Node.js + ExpressJS v4 + TypeScript** | **Prisma ORM v6** (`^6.19.3`) kết hợp **Raw SQL** (`$queryRaw`, `$transaction`), xác thực **JWT + Bcrypt**, validate **Zod**, RBAC 3 cấp (`Admin`, `PT`, `Member`), map chuẩn SQLSTATE PostgreSQL (`23P01`, `23505`, `P0001`, `23514`, `23503`). |
| **Frontend** | **ReactJS (Vite) + TypeScript + TailwindCSS v4** | **FullCalendar v7** (lịch đặt PT 1-1), **Recharts** (biểu đồ thống kê Admin), **VietQR offline** (`qrcode`), Axios Bearer JWT, RBAC `ProtectedRoute`, ánh xạ nhãn tiếng Việt dùng chung (`src/utils/labels.ts`). |

---

## 2. Cấu trúc thư mục Monorepo

```text
gym-booking-system/
├── .gitattributes                         # Chuẩn hóa xuống dòng LF/CRLF và file nhị phân
├── .gitignore
├── README.md                              # Hướng dẫn cài đặt & sử dụng (file này)
├── database/
│   ├── 01_gym_booking_init.sql            # Khởi tạo 9 bảng 3NF + lõi PG nâng cao + seed mẫu
│   ├── 02_gym_booking_test_and_demo.sql   # 8 kịch bản kiểm thử (gồm demo khóa 2 tab song song)
│   ├── 03_gym_booking_seed_10k.sql        # Sinh 45.000+ bản ghi giả lập phục vụ benchmark
│   ├── 04_gym_booking_benchmark.sql       # Đo EXPLAIN (ANALYZE, BUFFERS) trước & sau Index
│   └── backup/
│       ├── README.md                      # Hướng dẫn pg_dump & pg_restore
│       ├── gym_booking_app_backup.sql     # Bản backup SQL thuần (UTF-8)
│       └── gym_booking_app.dump           # Bản backup nén custom format
├── backend/
│   ├── .env.example
│   ├── package.json                       # dev, typecheck, build, seed, seed:reset, stress:*
│   ├── prisma.config.ts
│   ├── tsconfig.json
│   ├── prisma/
│   │   ├── schema.prisma                  # Lược đồ 9 bảng 3NF
│   │   ├── seed.ts                        # 1 Admin, 4 PT, 30 Member, 58 thanh toán 6 tháng
│   │   └── migrations/                    # 2 Migrations: init_tables & add_pg_advanced
│   └── src/
│       ├── index.ts                       # Entry point Express (port 5000) + /api/health
│       ├── config/prisma.ts
│       ├── utils/                         # app-error.ts, schedule-sync.ts (chốt lớp quá giờ & trừ buổi no-show)
│       ├── middlewares/                   # auth.middleware.ts, error.middleware.ts
│       └── modules/                       # 6 phân hệ hoàn chỉnh (routes/controller/service)
├── frontend/
│   ├── .env.example
│   ├── index.html & package.json & tsconfig.json & vite.config.ts
│   └── src/
│       ├── App.tsx & main.tsx & index.css
│       ├── types/auth.ts
│       ├── utils/                         # labels.ts (nhãn TV) & vietqr.ts (QR NAPAS 247 offline)
│       ├── services/api.ts
│       ├── contexts/AuthContext.tsx
│       ├── components/                    # MainLayout.tsx, ProtectedRoute.tsx
│       └── pages/                         # 10 trang hoàn chỉnh (Guest, Trainers, Profile, FullCalendar v7, Recharts)
├── stress-test/
│   ├── README.md
│   ├── test-pt-double-booking.ts          # 27 req đồng thời đặt 1 slot PT
│   └── test-class-overbooking.ts          # 27 req đồng thời tranh 1 chỗ cuối lớp
└── docs/
    ├── diagrams/.gitkeep                  # Chứa ảnh ERD, Use Case, Sequence Diagram
    ├── De_cuong_Do_an_CSDL_Nhom_11.docx   # Đề cương chi tiết
    ├── postman_collection.json            # Postman Collection v2.1 đủ 7 nhóm API
    └── test_cases.csv                     # 20 test case (UTF-8 BOM mở trực tiếp bằng Excel)
```

---

## 3. Hướng dẫn Phần A — Chạy & Demo lõi CSDL thuần trên pgAdmin 4 (`gym_booking_db`)

Hệ thống tách riêng **2 database**:
- **`gym_booking_db`**: Database thuần dùng để chạy 4 file SQL (`01` → `04`) và benchmark 45.000+ dòng trên pgAdmin 4.
- **`gym_booking_app`**: Database riêng do Prisma quản lý cho ứng dụng Web.

Thứ tự chạy trên Query Tool của `gym_booking_db`:
1. **`database/01_gym_booking_init.sql`** (`F5` cả file) — tạo 9 bảng, `btree_gist`, 2 Exclusion Constraints, 5 Triggers, 5 Indexes, 1 Stored Function, 4 Views và dữ liệu mẫu.
2. **`database/02_gym_booking_test_and_demo.sql`** (bôi đen từng bài `TEST 1 → 8`) — riêng **Test 7** mở 2 tab Query Tool song song để demo khóa dòng `FOR UPDATE`.
3. **`database/03_gym_booking_seed_10k.sql`** (`F5` cả file) — sinh 45.000+ bản ghi giả lập và chạy `ANALYZE`.
4. **`database/04_gym_booking_benchmark.sql`** (bôi đen từng cặp `[A]` / `[B]`) — đo `EXPLAIN (ANALYZE, BUFFERS)`.

---

## 4. Hướng dẫn Phần B — Cài đặt & Chạy ứng dụng Web (`gym_booking_app`)

### Yêu cầu môi trường
- **Node.js** (LTS v20+) & **npm**
- **PostgreSQL 15 – 19** (port `5432`)
- **Git**

### Bước 1: Backend (`backend/`)
```powershell
cd backend
Copy-Item .env.example .env
# Mở backend/.env sửa mật khẩu postgres trong DATABASE_URL và đặt JWT_SECRET
npm install
npx prisma migrate deploy
npm run seed:reset
npm run dev
```
Kiểm tra: `http://localhost:5000/api/health` → `"database": "connected"`.

Scripts tiện ích trong `backend/`:
- `npm run dev` — chạy dev server (`tsx watch`)
- `npm run typecheck` — kiểm tra TypeScript (`tsc --noEmit`)
- `npm run build` — biên dịch ra `dist/`
- `npm run seed` / `npm run seed:reset` — seed mẫu (idempotent) / reset sạch rồi seed lại theo ngày hiện tại
- `npm run stress:pt` / `npm run stress:class` — chạy kiểm thử tải đồng thời

### Bước 2: Frontend (`frontend/`)
```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```
Truy cập ứng dụng tại: **http://localhost:5173**

---

## 5. Tài khoản đăng nhập mẫu (`backend/prisma/seed.ts`)

Toàn bộ tài khoản đều dùng chung mật khẩu **`Password123!`**:

| Vai trò | Số lượng / Email | Ghi chú demo |
| :--- | :--- | :--- |
| **Admin** | `admin@gymutt.vn` | Toàn quyền xem thống kê 6 tháng, quản trị User/PT, tạo lớp, check-in |
| **PT (4 người)** | `pt.khoi@gymutt.vn`, `pt.ha@gymutt.vn`, `pt.nam@gymutt.vn`, `pt.linh@gymutt.vn` | Lịch dạy phủ đều 4 ngày tới & 6 ngày trước |
| **Member (30 người)** | `bao.member@gmail.com` (Monthly + PT 12 buổi)<br>`anh.member@gmail.com` (Session 2 → còn 1 buổi)<br>`huy.member@gmail.com` (PT 1 buổi + Monthly)<br>`yen.member@gmail.com` (Monthly `Expired`)<br>`member5@gmail.com` .. `member30@gmail.com` (mỗi người 1 Monthly + 1 PT 12 buổi) | Đủ 30 tài khoản để demo đặt lịch, check-in và chạy stress test đồng thời |

*(Trên màn hình `/login` có sẵn tab **Đăng ký hội viên** và 3 nút điền nhanh tài khoản demo.)*

---

## 6. Trạng thái 6 Phân hệ & Danh sách API

Tất cả **6/6 phân hệ** đã hoàn thiện cả Backend lẫn Frontend (100% nhãn hiển thị tiếng Việt qua `frontend/src/utils/labels.ts`):

| Phân hệ | Thành viên | Trạng thái | API Endpoints chính |
| :--- | :--- | :---: | :--- |
| **Tài khoản & RBAC** (`auth-users`) | Nguyễn Duy Minh | **Hoàn thiện** | `POST /auth/login`, `POST /auth/register`, `GET/PATCH /auth/me`, `PATCH /auth/change-password`, `PATCH /auth/me/pt-profile`, `GET /auth/pts` (public), `GET/POST /auth/users`, `DELETE /auth/users/:id`, `POST /auth/pt-profiles`, `PATCH /auth/pt-profiles/:id` |
| **Gói tập, Thẻ & Thanh toán** (`packages-memberships`) | Nguyễn Huyền Trang | **Hoàn thiện** | `GET/POST /packages-memberships/packages`, `PATCH /packages/:id`, `POST /purchase` (tự nối ngày gói tháng + VietQR chờ duyệt), `GET /my-memberships`, `GET /payments`, `PATCH /payments/:id/approve`, `PATCH /payments/:id/reject` |
| **Đặt lịch PT 1-1** (`pt-bookings`) | Trần Văn Dũng | **Hoàn thiện** | `GET /pt-bookings`, `GET /pt-bookings/pt/:ptId/schedule`, `POST /pt-bookings`, `PATCH /pt-bookings/:id/cancel` |
| **Lớp học nhóm** (`gym-classes`) | Hoàng Minh Tuyền | **Hoàn thiện** | `GET /gym-classes`, `GET /gym-classes/my-registrations`, `GET /gym-classes/:id`, `POST /gym-classes`, `PATCH /gym-classes/:id/cancel`, `POST /gym-classes/:id/register`, `PATCH /gym-classes/:id/cancel-registration` |
| **Điểm danh** (`check-ins`) | Nguyễn Duy Minh | **Hoàn thiện** | `GET /check-ins`, `GET /check-ins/eligible-options`, `POST /check-ins`, `PATCH /check-ins/:id/check-out` |
| **Thống kê Admin** (`admin-stats`) | Đinh Tuấn Tài | **Hoàn thiện** | `GET /admin-stats/overview`, `/revenue`, `/top-pts`, `/class-fill-rate` |

---

## 7. Stress Test, Backup & Tài liệu kiểm thử

- **Stress Test đồng thời (`stress-test/`):** Bật Backend (`npm run dev`), mở terminal khác tại `backend/` chạy `npm run stress:pt` (27 req đặt 1 slot PT → **1 `201`, 26 `409`, 0 `5xx`**) và `npm run stress:class` (27 req tranh 1 chỗ cuối lớp → **1 `201`, 26 `409`, sĩ số `2/2`**). Xem chi tiết ở `stress-test/README.md`.
- **Backup & Restore (`database/backup/`):** Đã có sẵn `gym_booking_app_backup.sql` và `gym_booking_app.dump`. Xem hướng dẫn `pg_dump` / `pg_restore` tại `database/backup/README.md`.
- **Postman Collection:** Import `docs/postman_collection.json` (tự lưu JWT sau khi gọi request Login).
- **Test Cases:** Mở trực tiếp `docs/test_cases.csv` bằng Microsoft Excel (UTF-8 BOM không lỗi font).

---

## 8. Quy ước Git & Lưu ý kỹ thuật

1. **Nhánh Git:** `main` (ổn định để bảo cáo), `dev` (tích hợp chung), `feat/<ten>-<chuc-nang>` (tính năng).
2. **Giữ nguyên Prisma v6** (`^6.19.3`) — không nâng cấp lên v7/v8.
3. **Chống Prisma Drift (Migration 3+):** Luôn dùng `npx prisma migrate dev --name <ten> --create-only` và kiểm tra file SQL để tránh Prisma tự `DROP INDEX` 3 Partial Index.
4. **Bảo mật:** Không commit `.env`, `node_modules/`, `dist/`.

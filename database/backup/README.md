# Backup & Restore PostgreSQL (`gym_booking_app`)

Thư mục này lưu bản sao lưu đầy đủ (cấu trúc 9 bảng, `btree_gist`, `CHECK`, `Exclusion Constraints`, `Triggers`, `Stored Function`, `Indexes`, `Views` và toàn bộ dữ liệu mẫu) của database **`gym_booking_app`**:

- `gym_booking_app_backup.sql` — bản SQL thuần (`UTF-8`, mở xem trực tiếp được).
- `gym_booking_app.dump` — bản nén nhị phân chuẩn `custom format` của `pg_dump` (phục hồi nhanh bằng `pg_restore`).

---

## 1. Tạo bản Backup mới (`pg_dump`)

Trên Windows PowerShell (thay `<MAT_KHAU>` bằng mật khẩu user `postgres` trên máy của bạn):

```powershell
$env:PGPASSWORD = "<MAT_KHAU>"

# Bản SQL thuần (plain)
& "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" -h localhost -p 5432 -U postgres -d gym_booking_app --format=plain --encoding=UTF8 --no-owner --no-privileges -f "database\backup\gym_booking_app_backup.sql"

# Bản nén chuẩn (custom)
& "C:\Program Files\PostgreSQL\19\bin\pg_dump.exe" -h localhost -p 5432 -U postgres -d gym_booking_app --format=custom --no-owner --no-privileges -f "database\backup\gym_booking_app.dump"

Remove-Item Env:PGPASSWORD
```

---

## 2. Khôi phục lên máy mới (`pg_restore` / `psql`)

### Cách A — Khôi phục từ file `.dump` (khuyên dùng)
```powershell
$env:PGPASSWORD = "<MAT_KHAU>"

# Tạo database mới (ví dụ gym_booking_restore để kiểm thử an toàn)
& "C:\Program Files\PostgreSQL\19\bin\createdb.exe" -h localhost -p 5432 -U postgres gym_booking_restore

# Khôi phục toàn bộ schema + trigger + view + dữ liệu
& "C:\Program Files\PostgreSQL\19\bin\pg_restore.exe" -h localhost -p 5432 -U postgres -d gym_booking_restore --no-owner --no-privileges "database\backup\gym_booking_app.dump"

Remove-Item Env:PGPASSWORD
```

### Cách B — Khôi phục từ file `.sql` thuần
```powershell
$env:PGPASSWORD = "<MAT_KHAU>"
& "C:\Program Files\PostgreSQL\19\bin\psql.exe" -h localhost -p 5432 -U postgres -d gym_booking_restore -f "database\backup\gym_booking_app_backup.sql"
Remove-Item Env:PGPASSWORD
```

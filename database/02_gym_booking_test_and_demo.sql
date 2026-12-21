-- ============================================================================
-- FILE 02: BO KICH BAN KIEM THU & DEMO TRUC TIEP TREN PGADMIN 4
-- Luu y: BOI DEN (SELECT) TUNG DOAN VA NHAN F5 DE CHAY TUNG BAI TEST!
-- (Khong chay ca file mot luc vi co cac test co tinh gay loi de chung minh rang buoc)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- TEST 1: Kiem tra du lieu khoi tao & cac View thong ke Admin
-- ----------------------------------------------------------------------------
SELECT * FROM v_memberships_effective_status;
SELECT * FROM v_monthly_revenue;
SELECT * FROM v_top_pts;
SELECT * FROM v_class_fill_rate;

-- ----------------------------------------------------------------------------
-- TEST 2: Kiem thu Trigger kiem tra vai tro PT (KY VONG: BAO LOI)
-- User ID = 4 (Pham Quoc Bao) co role = 'Member' -> khong duoc tao ho so PT
-- ----------------------------------------------------------------------------
INSERT INTO pt_profiles (user_id, specialty, experience_years)
VALUES (4, 'Boxing', 2);

-- ----------------------------------------------------------------------------
-- TEST 3: Kiem thu Exclusion Constraint chong trung lich PT (KY VONG: BAO LOI)
-- PT Khoi (id=1) da co lich 08:00-09:00 ngay mai.
-- Thu dat chen vao 08:30-09:30 -> PostgreSQL chan ngay o tang Index GiST!
-- ----------------------------------------------------------------------------
INSERT INTO pt_bookings (membership_id, pt_id, start_time, end_time)
VALUES (
    2, 1,
    ((CURRENT_DATE + 1) + TIME '08:30') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    ((CURRENT_DATE + 1) + TIME '09:30') AT TIME ZONE 'Asia/Ho_Chi_Minh'
);

-- ----------------------------------------------------------------------------
-- TEST 4: Kiem thu Trigger chong trung lich cheo giua pt_bookings & gym_classes
-- (KY VONG: BAO LOI)
-- PT Ha (id=2) dang day lop Yoga nhom luc 18:00-19:00 ngay mai.
-- Thu dat lich PT 1-1 voi PT Ha luc 18:15-19:15 -> Trigger chan ngay lap tuc!
-- ----------------------------------------------------------------------------
INSERT INTO pt_bookings (membership_id, pt_id, start_time, end_time)
VALUES (
    2, 2,
    ((CURRENT_DATE + 1) + TIME '18:15') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    ((CURRENT_DATE + 1) + TIME '19:15') AT TIME ZONE 'Asia/Ho_Chi_Minh'
);

-- ----------------------------------------------------------------------------
-- TEST 5: Kiem thu Trigger diem danh tru buoi & tu chuyen the sang Expired
-- The ID = 4 (Do Gia Huy) chi con DUNG 1 buoi PT (pt_booking_id = 2).
-- Sau khi Check-in -> sessions_left ve 0 va status tu dong doi thanh 'Expired'!
-- ----------------------------------------------------------------------------
-- Truoc khi check-in:
SELECT id, sessions_left, status FROM memberships WHERE id = 4;

-- Thuc hien check-in (PT Ha - user_id = 3 xac nhan):
INSERT INTO check_ins (membership_id, pt_booking_id, verified_by)
VALUES (4, 2, 3);

-- Sau khi check-in (sessions_left = 0, status = 'Expired', pt_bookings.status = 'Completed'):
SELECT id, sessions_left, status FROM memberships WHERE id = 4;
SELECT id, status FROM pt_bookings WHERE id = 2;

-- ----------------------------------------------------------------------------
-- TEST 6: Kiem thu Transaction ACID mua goi tap + thanh toan (ROLLBACK khi loi)
-- Mo phong thanh toan that bai -> toan bo thao tac cap the phai bi huy bo!
-- Cach chay: Boi den tu BEGIN den het INSERT INTO payments -> F5 (de thay loi),
--            sau do boi den RIENG lenh ROLLBACK; -> F5 (tranh chay gop COMMIT + ROLLBACK).
-- ----------------------------------------------------------------------------
BEGIN;
    INSERT INTO memberships (user_id, package_id, start_date, status)
    VALUES (7, 1, CURRENT_DATE, 'Active');

    -- Gia lap loi o buoc thanh toan (so tien am vi pham CHECK amount >= 0)
    INSERT INTO payments (membership_id, amount, payment_method, status)
    VALUES (currval('memberships_id_seq'), -500000, 'Card', 'Paid');

-- Sau khi thay loi o lenh INSERT tren, chi chay rieng lenh ROLLBACK duoi day:
ROLLBACK;

-- Kiem tra lai: User ID 7 khong he co them the Active nao!
SELECT * FROM memberships WHERE user_id = 7;

-- ----------------------------------------------------------------------------
-- TEST 7: DEMO KHOA DONG PESSIMISTIC LOCKING (MO 2 TAB QUERY SONG SONG!)
-- Lop Yoga (class_id = 2) co max_capacity = 2, hien da co 1/2 cho (chi con 1 cho).
-- ----------------------------------------------------------------------------
-- >>> CHAY O TAB 1 (chua chay COMMIT voi):
BEGIN;
    -- Khoa doc quyen lop hoc ID = 2
    SELECT id, class_name, max_capacity FROM gym_classes WHERE id = 2 FOR UPDATE;
    -- Luc nay dung lai, chuyen sang TAB 2 chay lenh ben duoi!

-- >>> CHAY O TAB 2 (trong luc TAB 1 chua COMMIT):
--     Ban se thay TAB 2 BI DUNG CHO (quay tron) khong the chen vuot qua!
SELECT fn_register_gym_class(2, 5); -- Do Gia Huy dang ky cho cuoi cung

-- >>> QUAY LAI TAB 1, chiem cho cuoi cung (Pham Quoc Bao, the id=1) roi COMMIT:
    INSERT INTO class_registrations (class_id, membership_id, status)
    VALUES (2, 1, 'Confirmed');
COMMIT;

-- >>> QUAY LAI TAB 2: Ngay khi TAB 1 vua COMMIT xong, TAB 2 lap tuc nhan thong bao:
--     "ERROR: Lop hoc ID 2 da day (2/2 cho)." -> Chong vuot suc chua thanh cong 100%!

-- ----------------------------------------------------------------------------
-- TEST 8: Kiem tra EXPLAIN ANALYZE xem PostgreSQL co su dung Partial Index khong
-- (Luu y: voi it du lieu < 100 dong, Postgres co the chon Seq Scan; khi co 10.000+
--  dong Seed Data, lenh nay se hien ro "Index Scan using idx_pt_bookings_pt_time_active")
-- ----------------------------------------------------------------------------
EXPLAIN ANALYZE
SELECT *
FROM pt_bookings
WHERE pt_id = 1
  AND status IN ('Pending', 'Confirmed')
  AND start_time >= NOW();

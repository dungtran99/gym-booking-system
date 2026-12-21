-- ============================================================================
-- FILE 04: BENCHMARK HIEU NANG EXPLAIN (ANALYZE, BUFFERS) TRUOC & SAU INDEX
-- Yeu cau : Da chay file 01_gym_booking_init.sql va 03_gym_booking_seed_10k.sql
-- Huong dan: BOI DEN TUNG BAI BENCHMARK (1 -> 5) va nhan F5 de chup man hinh
--            Execution Time + Planning/Scan Type dua vao Bao cao Do an!
-- ============================================================================

-- ============================================================================
-- BENCHMARK 1: PARTIAL INDEX TREN pt_bookings (Tai lich PT sap toi len Calendar)
-- ============================================================================

-- [1A] Xoa Index -> Do toc do TRUOC khi danh Index
-- (Luu y: PostgreSQL van co the dung GiST index no_overlapping_pt_bookings thay vi Seq Scan;
--  diem manh cua [1B] la B-Tree idx_pt_bookings_pt_time_active bo duoc buoc Sort va giam doc trang)
DROP INDEX IF EXISTS idx_pt_bookings_pt_time_active;
ANALYZE pt_bookings;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, membership_id, start_time, end_time, status
FROM pt_bookings
WHERE pt_id = 5
  AND status IN ('Pending', 'Confirmed')
  AND start_time >= NOW()
  AND start_time < NOW() + INTERVAL '14 days'
ORDER BY start_time;

-- [1B] Tao lai Partial Index -> Do toc do SAU khi danh Index (Ky vong: Index Scan)
CREATE INDEX idx_pt_bookings_pt_time_active
    ON pt_bookings (pt_id, start_time, end_time)
    WHERE status IN ('Pending', 'Confirmed');
ANALYZE pt_bookings;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, membership_id, start_time, end_time, status
FROM pt_bookings
WHERE pt_id = 5
  AND status IN ('Pending', 'Confirmed')
  AND start_time >= NOW()
  AND start_time < NOW() + INTERVAL '14 days'
ORDER BY start_time;


-- ============================================================================
-- BENCHMARK 2: PARTIAL INDEX TREN payments (Thong ke doanh thu theo quy)
-- ============================================================================

-- [2A] Xoa Index -> Do toc do TRUOC khi danh Index (Ky vong: Seq Scan)
DROP INDEX IF EXISTS idx_payments_paid_at_paid;
ANALYZE payments;

EXPLAIN (ANALYZE, BUFFERS)
SELECT payment_method, COUNT(*) AS tx_count, SUM(amount) AS revenue
FROM payments
WHERE status = 'Paid'
  AND paid_at >= NOW() - INTERVAL '30 days'
GROUP BY payment_method;

-- [2B] Tao lai Partial Index -> Do toc do SAU khi danh Index (Ky vong: Bitmap/Index Scan)
CREATE INDEX idx_payments_paid_at_paid
    ON payments (paid_at)
    WHERE status = 'Paid';
ANALYZE payments;

EXPLAIN (ANALYZE, BUFFERS)
SELECT payment_method, COUNT(*) AS tx_count, SUM(amount) AS revenue
FROM payments
WHERE status = 'Paid'
  AND paid_at >= NOW() - INTERVAL '30 days'
GROUP BY payment_method;


-- ============================================================================
-- BENCHMARK 3: COMPOSITE INDEX TREN class_registrations (Dem suc chua lop hoc)
-- ============================================================================

-- [3A] Xoa Index -> Do toc do TRUOC khi danh Index
-- (Luu y: PostgreSQL co the dung Unique index uq_class_membership vi class_id dung dau khoa;
--  khi co Composite Index o [3B], truy van se len Index Only Scan voi Heap Fetches = 0)
DROP INDEX IF EXISTS idx_class_registrations_class_status;
ANALYZE class_registrations;

EXPLAIN (ANALYZE, BUFFERS)
SELECT COUNT(*)
FROM class_registrations
WHERE class_id = 1500
  AND status IN ('Confirmed', 'Attended');

-- [3B] Tao lai Composite Index & VACUUM ANALYZE -> Do toc do SAU khi danh Index (Ky vong: Index Only Scan, Heap Fetches = 0!)
CREATE INDEX idx_class_registrations_class_status
    ON class_registrations (class_id, status);
VACUUM ANALYZE class_registrations;

EXPLAIN (ANALYZE, BUFFERS)
SELECT COUNT(*)
FROM class_registrations
WHERE class_id = 1500
  AND status IN ('Confirmed', 'Attended');


-- ============================================================================
-- BENCHMARK 4: COMPOSITE INDEX TREN memberships (Kiem tra the Active cua hoi vien)
-- ============================================================================

-- [4A] Xoa Index -> Do toc do TRUOC khi danh Index
DROP INDEX IF EXISTS idx_memberships_user_status;
ANALYZE memberships;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, package_id, end_date, sessions_left
FROM memberships
WHERE user_id = 150
  AND status = 'Active';

-- [4B] Tao lai Composite Index -> Do toc do SAU khi danh Index (Ky vong: Index Scan)
CREATE INDEX idx_memberships_user_status
    ON memberships (user_id, status);
ANALYZE memberships;

EXPLAIN (ANALYZE, BUFFERS)
SELECT id, package_id, end_date, sessions_left
FROM memberships
WHERE user_id = 150
  AND status = 'Active';


-- ============================================================================
-- BENCHMARK 5: SO SANH DUNG LUONG PARTIAL INDEX VS FULL INDEX (DIEM CONG BAO CAO)
-- Cho thay Partial Index tiet kiem dung luong RAM/Disk ro ret tren pt_bookings
-- ============================================================================
CREATE INDEX IF NOT EXISTS idx_temp_full_pt_bookings
    ON pt_bookings (pt_id, start_time, end_time, status);

SELECT
    indexrelname AS index_name,
    pg_size_pretty(pg_relation_size(indexrelid)) AS index_size,
    idx_scan AS times_used
FROM pg_stat_user_indexes
WHERE relname = 'pt_bookings'
ORDER BY pg_relation_size(indexrelid) DESC;

-- Don dep Index thu nghiem sau khi chup bang so sanh
DROP INDEX IF EXISTS idx_temp_full_pt_bookings;

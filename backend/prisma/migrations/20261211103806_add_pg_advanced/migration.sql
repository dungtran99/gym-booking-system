-- ============================================================================
-- PRISMA CUSTOM MIGRATION 2: POSTGRESQL NANG CAO (dong bo voi 01_gym_booking_init.sql)
-- Luu y: Cac bang, PK, FK, UNIQUE va 2 Composite Index (idx_memberships_user_status,
--        idx_class_registrations_class_status) da duoc tao o Migration 1 (init_tables).
-- ============================================================================

-- 1. Extension ho tro Exclusion Constraint ket hop INT (=) va tstzrange (&&)
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- ============================================================================
-- 2. CHECK CONSTRAINTS CHO 9 BANG
-- ============================================================================

-- users
ALTER TABLE "users"
    ADD CONSTRAINT "chk_users_role"
    CHECK ("role" IN ('Admin', 'PT', 'Member'));

-- pt_profiles
ALTER TABLE "pt_profiles"
    ADD CONSTRAINT "chk_pt_profiles_experience_years"
    CHECK ("experience_years" >= 0);

-- packages
ALTER TABLE "packages"
    ADD CONSTRAINT "chk_packages_type"
    CHECK ("package_type" IN ('Monthly', 'Session', 'PT_1on1')),
    ADD CONSTRAINT "chk_packages_duration_days"
    CHECK ("duration_days" > 0),
    ADD CONSTRAINT "chk_packages_total_sessions"
    CHECK ("total_sessions" IS NULL OR "total_sessions" > 0),
    ADD CONSTRAINT "chk_packages_price"
    CHECK ("price" >= 0),
    ADD CONSTRAINT "chk_packages_sessions_by_type"
    CHECK (
        ("package_type" = 'Monthly' AND "total_sessions" IS NULL)
        OR ("package_type" IN ('Session', 'PT_1on1') AND "total_sessions" > 0)
    );

-- memberships
ALTER TABLE "memberships"
    ADD CONSTRAINT "chk_memberships_sessions_left"
    CHECK ("sessions_left" IS NULL OR "sessions_left" >= 0),
    ADD CONSTRAINT "chk_memberships_status"
    CHECK ("status" IN ('Pending', 'Active', 'Expired', 'Cancelled')),
    ADD CONSTRAINT "chk_memberships_dates"
    CHECK ("end_date" >= "start_date");

-- payments
ALTER TABLE "payments"
    ADD CONSTRAINT "chk_payments_amount"
    CHECK ("amount" >= 0),
    ADD CONSTRAINT "chk_payments_method"
    CHECK ("payment_method" IN ('Cash', 'BankTransfer', 'Card', 'EWallet')),
    ADD CONSTRAINT "chk_payments_status"
    CHECK ("status" IN ('Pending', 'Paid', 'Failed', 'Refunded'));

-- gym_classes
ALTER TABLE "gym_classes"
    ADD CONSTRAINT "chk_gym_classes_max_capacity"
    CHECK ("max_capacity" > 0),
    ADD CONSTRAINT "chk_gym_classes_status"
    CHECK ("status" IN ('Scheduled', 'Completed', 'Cancelled')),
    ADD CONSTRAINT "chk_gym_classes_time"
    CHECK ("end_time" > "start_time");

-- class_registrations
ALTER TABLE "class_registrations"
    ADD CONSTRAINT "chk_class_registrations_status"
    CHECK ("status" IN ('Confirmed', 'Cancelled', 'Attended'));

-- pt_bookings
ALTER TABLE "pt_bookings"
    ADD CONSTRAINT "chk_pt_bookings_status"
    CHECK ("status" IN ('Pending', 'Confirmed', 'Cancelled', 'Completed')),
    ADD CONSTRAINT "chk_pt_bookings_time"
    CHECK ("end_time" > "start_time");

-- check_ins
ALTER TABLE "check_ins"
    ADD CONSTRAINT "chk_check_in_out_time"
    CHECK ("check_out_time" IS NULL OR "check_out_time" > "check_in_time"),
    ADD CONSTRAINT "chk_checkin_exclusive_source"
    CHECK (NOT ("pt_booking_id" IS NOT NULL AND "class_registration_id" IS NOT NULL));

-- ============================================================================
-- 3. EXCLUSION CONSTRAINTS (GIST) CHONG TRUNG LICH CAP DO DATABASE
-- ============================================================================

-- Chan 1 PT bi xep day 2 lop nhom trung gio
ALTER TABLE "gym_classes"
    ADD CONSTRAINT "no_overlapping_instructor_classes"
    EXCLUDE USING gist (
        "instructor_id" WITH =,
        tstzrange("start_time", "end_time", '[)') WITH &&
    )
    WHERE ("status" = 'Scheduled');

-- Chan tuyet doi 1 PT nhan 2 lich 1-1 chong cheo thoi gian
ALTER TABLE "pt_bookings"
    ADD CONSTRAINT "no_overlapping_pt_bookings"
    EXCLUDE USING gist (
        "pt_id" WITH =,
        tstzrange("start_time", "end_time", '[)') WITH &&
    )
    WHERE ("status" IN ('Pending', 'Confirmed'));

-- ============================================================================
-- 4. 3 PARTIAL INDEXES (KHONG LAP LAI 2 COMPOSITE INDEX CUA MIGRATION 1)
-- ============================================================================

-- Chi danh chi muc cac lich PT dang hieu luc de tang toc load Calendar
CREATE INDEX idx_pt_bookings_pt_time_active
    ON pt_bookings (pt_id, start_time, end_time)
    WHERE status IN ('Pending', 'Confirmed');

-- Tang toc tai danh sach lop hoc nhom sap dien ra
CREATE INDEX idx_gym_classes_start_time_scheduled
    ON gym_classes (start_time)
    WHERE status = 'Scheduled';

-- Toi uu GROUP BY thong ke doanh thu cho hoa don da thanh toan
CREATE INDEX idx_payments_paid_at_paid
    ON payments (paid_at)
    WHERE status = 'Paid';

-- ============================================================================
-- 5. 5 TRIGGERS DAM BAO TOAN VEN LIEN BANG & TU DONG HOA NGHIEP VU
-- ============================================================================

-- Trigger 1: Chi tai khoan co role = 'PT' moi duoc tao ho so trong pt_profiles
CREATE OR REPLACE FUNCTION fn_validate_pt_role()
RETURNS TRIGGER AS $$
DECLARE
    v_role VARCHAR(20);
BEGIN
    SELECT role INTO v_role FROM users WHERE id = NEW.user_id;
    IF v_role IS DISTINCT FROM 'PT' THEN
        RAISE EXCEPTION 'Loi phan quyen: User ID % co vai tro "%" (bat buoc phai la PT de tao ho so PT).',
            NEW.user_id, COALESCE(v_role, 'NULL');
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_validate_pt_role
BEFORE INSERT OR UPDATE OF user_id ON pt_profiles
FOR EACH ROW
EXECUTE FUNCTION fn_validate_pt_role();

-- Trigger 2: Tu dong tinh end_date & khoi tao sessions_left tu packages khi tao the
CREATE OR REPLACE FUNCTION fn_init_membership_from_package()
RETURNS TRIGGER AS $$
DECLARE
    v_duration_days  INT;
    v_total_sessions INT;
    v_is_active      BOOLEAN;
BEGIN
    SELECT duration_days, total_sessions, is_active
    INTO v_duration_days, v_total_sessions, v_is_active
    FROM packages
    WHERE id = NEW.package_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Khong tim thay goi tap ID %.', NEW.package_id;
    END IF;

    IF NOT v_is_active THEN
        RAISE EXCEPTION 'Goi tap ID % hien da ngung ban.', NEW.package_id;
    END IF;

    IF NEW.start_date IS NULL THEN
        NEW.start_date := CURRENT_DATE;
    END IF;

    -- Neu khong truyen end_date, tu dong cong so ngay hieu luc cua goi
    IF NEW.end_date IS NULL THEN
        NEW.end_date := NEW.start_date + v_duration_days;
    END IF;

    -- Neu khong truyen sessions_left, lay mac dinh theo tong so buoi cua goi
    IF NEW.sessions_left IS NULL THEN
        NEW.sessions_left := v_total_sessions;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_init_membership_from_package
BEFORE INSERT ON memberships
FOR EACH ROW
EXECUTE FUNCTION fn_init_membership_from_package();

-- Trigger 3A: Chan trung lich cheo khi dat pt_bookings (PT dang dung lop gym_classes)
-- Dong thoi kiem tra the hoi vien con hieu luc & khoa dong PT de chong Race Condition
CREATE OR REPLACE FUNCTION fn_check_pt_booking_rules()
RETURNS TRIGGER AS $$
DECLARE
    v_pt_active      BOOLEAN;
    v_mem_status     VARCHAR(20);
    v_mem_start_date DATE;
    v_mem_end_date   DATE;
    v_mem_sessions   INT;
    v_pkg_type       VARCHAR(20);
    v_booking_date   DATE;
    v_booked_count   INT;
    v_has_class      BOOLEAN;
BEGIN
    -- Chi kiem tra khi lich o trang thai Pending hoac Confirmed
    IF NEW.status NOT IN ('Pending', 'Confirmed') THEN
        RETURN NEW;
    END IF;

    -- Khoa dong PT de tuan tu hoa moi thao tac chen vao pt_bookings / gym_classes cua cung PT
    SELECT is_active INTO v_pt_active
    FROM pt_profiles
    WHERE id = NEW.pt_id
    FOR UPDATE;

    IF NOT FOUND OR NOT v_pt_active THEN
        RAISE EXCEPTION 'PT ID % khong ton tai hoac hien da ngung nhan day.', NEW.pt_id;
    END IF;

    -- Khoa dong the hoi vien de kiem tra han the & chong dat vuot so buoi con lai
    SELECT m.status, m.start_date, m.end_date, m.sessions_left, p.package_type
    INTO v_mem_status, v_mem_start_date, v_mem_end_date, v_mem_sessions, v_pkg_type
    FROM memberships m
    JOIN packages p ON p.id = m.package_id
    WHERE m.id = NEW.membership_id
    FOR UPDATE OF m;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Khong tim thay the hoi vien ID %.', NEW.membership_id;
    END IF;

    IF v_mem_status <> 'Active' THEN
        RAISE EXCEPTION 'The hoi vien ID % khong o trang thai Active (hien tai: %).', NEW.membership_id, v_mem_status;
    END IF;

    v_booking_date := (NEW.start_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE;

    IF v_booking_date < v_mem_start_date OR v_booking_date > v_mem_end_date THEN
        RAISE EXCEPTION 'The hoi vien ID % chi co hieu luc tu % den %, khong the dat lich ngay %.',
            NEW.membership_id, v_mem_start_date, v_mem_end_date, v_booking_date;
    END IF;

    IF v_pkg_type <> 'PT_1on1' THEN
        RAISE EXCEPTION 'The hoi vien ID % thuoc loai goi "%", khong co quyen dat lich PT 1-1.',
            NEW.membership_id, v_pkg_type;
    END IF;

    IF v_mem_sessions IS NOT NULL THEN
        IF v_mem_sessions <= 0 THEN
            RAISE EXCEPTION 'The hoi vien ID % da het so buoi tap PT.', NEW.membership_id;
        END IF;

        IF TG_OP = 'UPDATE' THEN
            SELECT COUNT(*) INTO v_booked_count
            FROM pt_bookings
            WHERE membership_id = NEW.membership_id
              AND status IN ('Pending', 'Confirmed')
              AND id <> OLD.id;
        ELSE
            SELECT COUNT(*) INTO v_booked_count
            FROM pt_bookings
            WHERE membership_id = NEW.membership_id
              AND status IN ('Pending', 'Confirmed');
        END IF;

        IF v_booked_count >= v_mem_sessions THEN
            RAISE EXCEPTION 'The hoi vien ID % da dat du %/% buoi cho tap, khong the dat them.',
                NEW.membership_id, v_booked_count, v_mem_sessions;
        END IF;
    END IF;

    -- Kiem tra cheo sang bang gym_classes
    SELECT EXISTS (
        SELECT 1
        FROM gym_classes gc
        WHERE gc.instructor_id = NEW.pt_id
          AND gc.status = 'Scheduled'
          AND tstzrange(gc.start_time, gc.end_time, '[)') && tstzrange(NEW.start_time, NEW.end_time, '[)')
    ) INTO v_has_class;

    IF v_has_class THEN
        RAISE EXCEPTION 'Trung lich cheo: PT ID % dang co lich day lop hoc nhom trong khung gio [% - %].',
            NEW.pt_id, NEW.start_time, NEW.end_time;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_pt_booking_rules
BEFORE INSERT OR UPDATE OF pt_id, start_time, end_time, status, membership_id ON pt_bookings
FOR EACH ROW
EXECUTE FUNCTION fn_check_pt_booking_rules();

-- Trigger 3B: Chan trung lich cheo khi xep gym_classes (PT da co lich 1-1 o pt_bookings)
CREATE OR REPLACE FUNCTION fn_check_gym_class_cross_overlap()
RETURNS TRIGGER AS $$
DECLARE
    v_pt_active     BOOLEAN;
    v_has_booking   BOOLEAN;
BEGIN
    IF NEW.status <> 'Scheduled' THEN
        RETURN NEW;
    END IF;

    -- Khoa dong PT dong bo voi Trigger 3A
    SELECT is_active INTO v_pt_active
    FROM pt_profiles
    WHERE id = NEW.instructor_id
    FOR UPDATE;

    IF NOT FOUND OR NOT v_pt_active THEN
        RAISE EXCEPTION 'PT ID % khong ton tai hoac da ngung nhan day.', NEW.instructor_id;
    END IF;

    SELECT EXISTS (
        SELECT 1
        FROM pt_bookings pb
        WHERE pb.pt_id = NEW.instructor_id
          AND pb.status IN ('Pending', 'Confirmed')
          AND tstzrange(pb.start_time, pb.end_time, '[)') && tstzrange(NEW.start_time, NEW.end_time, '[)')
    ) INTO v_has_booking;

    IF v_has_booking THEN
        RAISE EXCEPTION 'Trung lich cheo: PT ID % da co lich hen 1-1 voi hoi vien trong khung gio [% - %].',
            NEW.instructor_id, NEW.start_time, NEW.end_time;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_check_gym_class_cross_overlap
BEFORE INSERT OR UPDATE OF instructor_id, start_time, end_time, status ON gym_classes
FOR EACH ROW
EXECUTE FUNCTION fn_check_gym_class_cross_overlap();

-- Trigger 4: Khi Check-in -> Kiem tra the, tru sessions_left, tu chuyen Expired khi ve 0
CREATE OR REPLACE FUNCTION fn_after_check_in()
RETURNS TRIGGER AS $$
DECLARE
    v_status        VARCHAR(20);
    v_end_date      DATE;
    v_sessions_left INT;
    v_verifier_role VARCHAR(20);
    v_ref_mem_id    INT;
    v_ref_status    VARCHAR(20);
    v_class_status  VARCHAR(20);
BEGIN
    -- Kiem tra nguoi xac nhan diem danh (neu co) phai la PT hoac Admin
    IF NEW.verified_by IS NOT NULL THEN
        SELECT role INTO v_verifier_role FROM users WHERE id = NEW.verified_by;
        IF v_verifier_role NOT IN ('PT', 'Admin') THEN
            RAISE EXCEPTION 'User ID % khong co quyen xac nhan diem danh (chi PT/Admin).', NEW.verified_by;
        END IF;
    END IF;

    -- Dam bao pt_booking_id / class_registration_id thuoc dung the membership_id nay va chua bi huy
    IF NEW.pt_booking_id IS NOT NULL THEN
        SELECT membership_id, status
        INTO v_ref_mem_id, v_ref_status
        FROM pt_bookings
        WHERE id = NEW.pt_booking_id;

        IF v_ref_mem_id IS DISTINCT FROM NEW.membership_id THEN
            RAISE EXCEPTION 'Lich PT ID % khong thuoc ve the hoi vien ID %.', NEW.pt_booking_id, NEW.membership_id;
        END IF;

        IF v_ref_status <> 'Confirmed' THEN
            RAISE EXCEPTION 'Khong the check-in: Lich PT ID % dang o trang thai "%" (chi cho phep Confirmed).',
                NEW.pt_booking_id, COALESCE(v_ref_status, 'NULL');
        END IF;
    END IF;

    IF NEW.class_registration_id IS NOT NULL THEN
        SELECT cr.membership_id, cr.status, gc.status
        INTO v_ref_mem_id, v_ref_status, v_class_status
        FROM class_registrations cr
        JOIN gym_classes gc ON gc.id = cr.class_id
        WHERE cr.id = NEW.class_registration_id;

        IF v_ref_mem_id IS DISTINCT FROM NEW.membership_id THEN
            RAISE EXCEPTION 'Dang ky lop ID % khong thuoc ve the hoi vien ID %.', NEW.class_registration_id, NEW.membership_id;
        END IF;

        IF v_ref_status <> 'Confirmed' THEN
            RAISE EXCEPTION 'Khong the check-in: Dang ky lop ID % dang o trang thai "%" (chi cho phep Confirmed).',
                NEW.class_registration_id, COALESCE(v_ref_status, 'NULL');
        END IF;

        IF v_class_status = 'Cancelled' THEN
            RAISE EXCEPTION 'Khong the check-in: Lop hoc cua dang ky ID % da bi huy.', NEW.class_registration_id;
        END IF;
    END IF;

    -- Khoa dong the hoi vien de tranh 2 lan quet the cung luc tru sai so buoi
    SELECT status, end_date, sessions_left
    INTO v_status, v_end_date, v_sessions_left
    FROM memberships
    WHERE id = NEW.membership_id
    FOR UPDATE;

    IF v_status <> 'Active' THEN
        RAISE EXCEPTION 'Khong the check-in: The ID % dang o trang thai "%".', NEW.membership_id, v_status;
    END IF;

    IF v_end_date < (NEW.check_in_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE THEN
        RAISE EXCEPTION 'Khong the check-in: The ID % da het han tu ngay %.', NEW.membership_id, v_end_date;
    END IF;

    IF v_sessions_left IS NOT NULL THEN
        IF v_sessions_left <= 0 THEN
            RAISE EXCEPTION 'Khong the check-in: The ID % da het so buoi tap.', NEW.membership_id;
        END IF;

        -- Tru 1 buoi tap; neu ve 0 thi tu dong doi trang thai sang Expired
        UPDATE memberships
        SET sessions_left = sessions_left - 1,
            status = CASE WHEN sessions_left - 1 = 0 THEN 'Expired' ELSE status END
        WHERE id = NEW.membership_id;
    END IF;

    -- Cap nhat trang thai lich hen / lop nhom tuong ung
    IF NEW.pt_booking_id IS NOT NULL THEN
        UPDATE pt_bookings SET status = 'Completed' WHERE id = NEW.pt_booking_id;
    END IF;

    IF NEW.class_registration_id IS NOT NULL THEN
        UPDATE class_registrations SET status = 'Attended' WHERE id = NEW.class_registration_id;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_after_check_in
AFTER INSERT ON check_ins
FOR EACH ROW
EXECUTE FUNCTION fn_after_check_in();

-- ============================================================================
-- 6. STORED FUNCTION XU LY DONG THOI (PESSIMISTIC LOCKING)
-- ============================================================================

CREATE OR REPLACE FUNCTION fn_register_gym_class(
    p_class_id      INT,
    p_membership_id INT
)
RETURNS INT AS $$
DECLARE
    v_max_capacity   INT;
    v_class_start    TIMESTAMPTZ;
    v_class_date     DATE;
    v_class_status   VARCHAR(20);
    v_current_count  INT;
    v_mem_status     VARCHAR(20);
    v_mem_start_date DATE;
    v_mem_end_date   DATE;
    v_mem_sessions   INT;
    v_new_reg_id     INT;
BEGIN
    -- BUOC 1: Khoa doc quyen dong lop hoc de moi request cung lop phai xep hang cho
    SELECT max_capacity, start_time, status
    INTO v_max_capacity, v_class_start, v_class_status
    FROM gym_classes
    WHERE id = p_class_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Lop hoc ID % khong ton tai.', p_class_id;
    END IF;

    IF v_class_status <> 'Scheduled' THEN
        RAISE EXCEPTION 'Lop hoc ID % khong mo dang ky (trang thai: %).', p_class_id, v_class_status;
    END IF;

    -- BUOC 2: Kiem tra the hoi vien con hieu luc
    SELECT status, start_date, end_date, sessions_left
    INTO v_mem_status, v_mem_start_date, v_mem_end_date, v_mem_sessions
    FROM memberships
    WHERE id = p_membership_id;

    v_class_date := (v_class_start AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE;

    IF NOT FOUND OR v_mem_status <> 'Active' OR v_class_date < v_mem_start_date OR v_class_date > v_mem_end_date THEN
        RAISE EXCEPTION 'The hoi vien ID % khong hop le hoac da het han.', p_membership_id;
    END IF;

    IF v_mem_sessions IS NOT NULL AND v_mem_sessions <= 0 THEN
        RAISE EXCEPTION 'The hoi vien ID % da het so buoi tap.', p_membership_id;
    END IF;

    -- BUOC 3: Dem so hoc vien da giu cho trong trang thai da khoa
    SELECT COUNT(*) INTO v_current_count
    FROM class_registrations
    WHERE class_id = p_class_id
      AND status IN ('Confirmed', 'Attended');

    IF v_current_count >= v_max_capacity THEN
        RAISE EXCEPTION 'Lop hoc ID % da day (%/% cho).', p_class_id, v_current_count, v_max_capacity;
    END IF;

    -- BUOC 4: Ghi nhan dang ky (ho tro dang ky lai neu truoc do da Cancelled)
    INSERT INTO class_registrations (class_id, membership_id, status)
    VALUES (p_class_id, p_membership_id, 'Confirmed')
    ON CONFLICT (class_id, membership_id) DO UPDATE
        SET status = 'Confirmed',
            registered_at = NOW()
        WHERE class_registrations.status = 'Cancelled'
    RETURNING id INTO v_new_reg_id;

    IF v_new_reg_id IS NULL THEN
        RAISE EXCEPTION 'The hoi vien ID % da dang ky lop hoc ID % truoc do.', p_membership_id, p_class_id;
    END IF;

    RETURN v_new_reg_id;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- 7. 4 SQL VIEWS PHUC VU KIEM SOAT HAN THE & BAO CAO THONG KE ADMIN
-- ============================================================================

-- View 1: Kiem soat trang thai hieu luc thuc te cua the theo ngay hien tai
CREATE OR REPLACE VIEW v_memberships_effective_status AS
SELECT
    m.id AS membership_id,
    u.id AS user_id,
    u.full_name AS member_name,
    p.name AS package_name,
    p.package_type,
    m.start_date,
    m.end_date,
    m.sessions_left,
    m.status AS stored_status,
    CASE
        WHEN m.status = 'Active' AND (m.end_date < (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE OR COALESCE(m.sessions_left, 1) <= 0)
            THEN 'Expired'
        ELSE m.status
    END AS effective_status
FROM memberships m
JOIN users u ON u.id = m.user_id
JOIN packages p ON p.id = m.package_id;

-- View 2: Thong ke doanh thu theo thang va phuong thuc thanh toan
CREATE OR REPLACE VIEW v_monthly_revenue AS
SELECT
    TO_CHAR(DATE_TRUNC('month', paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM') AS revenue_month,
    payment_method,
    COUNT(*) AS total_transactions,
    SUM(amount) AS total_revenue
FROM payments
WHERE status = 'Paid'
GROUP BY
    DATE_TRUNC('month', paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'),
    payment_method
ORDER BY
    DATE_TRUNC('month', paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh') DESC,
    total_revenue DESC;

-- View 3: Top PT co nhieu buoi day nhat (gom ca lich 1-1 va lop nhom, tranh nhan ban dong)
CREATE OR REPLACE VIEW v_top_pts AS
WITH pt_1on1_stats AS (
    SELECT
        pt_id,
        COUNT(*) FILTER (WHERE status IN ('Confirmed', 'Completed')) AS total_1on1_sessions
    FROM pt_bookings
    GROUP BY pt_id
),
class_stats AS (
    SELECT
        instructor_id AS pt_id,
        COUNT(*) FILTER (WHERE status IN ('Scheduled', 'Completed')) AS total_group_classes
    FROM gym_classes
    GROUP BY instructor_id
)
SELECT
    pp.id AS pt_id,
    u.full_name AS pt_name,
    pp.specialty,
    pp.experience_years,
    COALESCE(b.total_1on1_sessions, 0) AS total_1on1_sessions,
    COALESCE(c.total_group_classes, 0) AS total_group_classes,
    COALESCE(b.total_1on1_sessions, 0) + COALESCE(c.total_group_classes, 0) AS total_teaching_sessions
FROM pt_profiles pp
JOIN users u ON u.id = pp.user_id
LEFT JOIN pt_1on1_stats b ON b.pt_id = pp.id
LEFT JOIN class_stats c ON c.pt_id = pp.id
ORDER BY total_teaching_sessions DESC, pp.experience_years DESC;

-- View 4: Ty le lap day cua cac lop hoc nhom
CREATE OR REPLACE VIEW v_class_fill_rate AS
SELECT
    gc.id AS class_id,
    gc.class_name,
    u.full_name AS instructor_name,
    gc.start_time,
    gc.end_time,
    gc.status,
    gc.max_capacity,
    COUNT(cr.id) FILTER (WHERE cr.status IN ('Confirmed', 'Attended')) AS enrolled_count,
    gc.max_capacity - COUNT(cr.id) FILTER (WHERE cr.status IN ('Confirmed', 'Attended')) AS remaining_slots,
    ROUND(
        COUNT(cr.id) FILTER (WHERE cr.status IN ('Confirmed', 'Attended'))::NUMERIC * 100.0 / gc.max_capacity,
        2
    ) AS fill_rate_percent
FROM gym_classes gc
JOIN pt_profiles pp ON pp.id = gc.instructor_id
JOIN users u ON u.id = pp.user_id
LEFT JOIN class_registrations cr ON cr.class_id = gc.id
GROUP BY gc.id, gc.class_name, u.full_name, gc.start_time, gc.end_time, gc.status, gc.max_capacity
ORDER BY gc.start_time ASC;

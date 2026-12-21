-- ============================================================================
-- DO AN CO SO DU LIEU: HE THONG QUAN LY VA DAT LICH PHONG GYM
-- He QTCSDL : PostgreSQL (Khuyen nghi PG 15 - 19)
-- Chuan hoa : 9 bang dat chuan 3NF
-- File 01   : Khoi tao Schema, Constraints, Triggers, Indexes, Views & Seed Data
-- ============================================================================
-- HUONG DAN CHAY TREN PGADMIN 4:
--   1. Tao database moi ten `gym_booking_db` (chuot phai Databases -> Create -> Database)
--   2. Chuot phai vao `gym_booking_db` -> chon Query Tool
--   3. Mo file nay (Open File) va nhan F5 (Execute)
-- ============================================================================

-- Kich hoat extension ho tro Exclusion Constraint ket hop INT (=) va tstzrange (&&)
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Don dep du lieu cu neu chay lai script nhieu lan
DROP VIEW IF EXISTS v_class_fill_rate CASCADE;
DROP VIEW IF EXISTS v_top_pts CASCADE;
DROP VIEW IF EXISTS v_monthly_revenue CASCADE;
DROP VIEW IF EXISTS v_memberships_effective_status CASCADE;

DROP FUNCTION IF EXISTS fn_register_gym_class(INT, INT) CASCADE;

DROP TABLE IF EXISTS check_ins CASCADE;
DROP TABLE IF EXISTS pt_bookings CASCADE;
DROP TABLE IF EXISTS class_registrations CASCADE;
DROP TABLE IF EXISTS gym_classes CASCADE;
DROP TABLE IF EXISTS payments CASCADE;
DROP TABLE IF EXISTS memberships CASCADE;
DROP TABLE IF EXISTS packages CASCADE;
DROP TABLE IF EXISTS pt_profiles CASCADE;
DROP TABLE IF EXISTS users CASCADE;

-- ============================================================================
-- PHAN 1: TAO 9 BANG CHUAN 3NF & CAC RANG BUOC (PK, FK, UNIQUE, CHECK, EXCLUDE)
-- ============================================================================

-- 1. Bang users: Quan ly tai khoan va phan quyen 3 cap
CREATE TABLE users (
    id              SERIAL PRIMARY KEY,
    full_name       VARCHAR(100) NOT NULL,
    email           VARCHAR(150) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    phone           VARCHAR(15) UNIQUE,
    role            VARCHAR(20) NOT NULL CHECK (role IN ('Admin', 'PT', 'Member')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Bang pt_profiles: Ho so chuyen mon Huan luyen vien (1-1 voi users)
CREATE TABLE pt_profiles (
    id                  SERIAL PRIMARY KEY,
    user_id             INT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    specialty           VARCHAR(100) NOT NULL,
    experience_years    INT NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
    bio                 TEXT,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE
);

-- 3. Bang packages: Danh muc goi tap & bang gia niem yet
CREATE TABLE packages (
    id              SERIAL PRIMARY KEY,
    name            VARCHAR(100) NOT NULL UNIQUE,
    package_type    VARCHAR(20) NOT NULL CHECK (package_type IN ('Monthly', 'Session', 'PT_1on1')),
    duration_days   INT NOT NULL CHECK (duration_days > 0),
    total_sessions  INT CHECK (total_sessions IS NULL OR total_sessions > 0),
    price           NUMERIC(12, 2) NOT NULL CHECK (price >= 0),
    is_active       BOOLEAN NOT NULL DEFAULT TRUE,
    CONSTRAINT chk_packages_sessions_by_type CHECK (
        (package_type = 'Monthly' AND total_sessions IS NULL)
        OR (package_type IN ('Session', 'PT_1on1') AND total_sessions > 0)
    )
);

-- 4. Bang memberships: The hoi vien / Goi tap thuc te da mua
CREATE TABLE memberships (
    id              SERIAL PRIMARY KEY,
    user_id         INT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    package_id      INT NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
    start_date      DATE NOT NULL DEFAULT CURRENT_DATE,
    end_date        DATE NOT NULL,
    sessions_left   INT CHECK (sessions_left IS NULL OR sessions_left >= 0),
    status          VARCHAR(20) NOT NULL DEFAULT 'Pending'
                    CHECK (status IN ('Pending', 'Active', 'Expired', 'Cancelled')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_memberships_dates CHECK (end_date >= start_date)
);

-- 5. Bang payments: Lich su giao dich thanh toan (luu snapshot gia thuc thu)
CREATE TABLE payments (
    id              SERIAL PRIMARY KEY,
    membership_id   INT NOT NULL REFERENCES memberships(id) ON DELETE RESTRICT,
    amount          NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    payment_method  VARCHAR(30) NOT NULL
                    CHECK (payment_method IN ('Cash', 'BankTransfer', 'Card', 'EWallet')),
    status          VARCHAR(20) NOT NULL DEFAULT 'Pending'
                    CHECK (status IN ('Pending', 'Paid', 'Failed', 'Refunded')),
    paid_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Bang gym_classes: Lich cac lop hoc nhom (Yoga, Zumba, HIIT...)
CREATE TABLE gym_classes (
    id              SERIAL PRIMARY KEY,
    class_name      VARCHAR(100) NOT NULL,
    instructor_id   INT NOT NULL REFERENCES pt_profiles(id) ON DELETE RESTRICT,
    max_capacity    INT NOT NULL CHECK (max_capacity > 0),
    start_time      TIMESTAMPTZ NOT NULL,
    end_time        TIMESTAMPTZ NOT NULL,
    status          VARCHAR(20) NOT NULL DEFAULT 'Scheduled'
                    CHECK (status IN ('Scheduled', 'Completed', 'Cancelled')),
    CONSTRAINT chk_gym_classes_time CHECK (end_time > start_time),
    -- Exclusion Constraint: Chan 1 PT bi xep day 2 lop nhom trung gio
    -- Khoang nua mo '[)' cho phep ca 08:00-09:00 va 09:00-10:00 lien ke khong bi bao trung
    CONSTRAINT no_overlapping_instructor_classes
        EXCLUDE USING gist (
            instructor_id WITH =,
            tstzrange(start_time, end_time, '[)') WITH &&
        )
        WHERE (status = 'Scheduled')
);

-- 7. Bang class_registrations: Dang ky lop hoc nhom
CREATE TABLE class_registrations (
    id              SERIAL PRIMARY KEY,
    class_id        INT NOT NULL REFERENCES gym_classes(id) ON DELETE CASCADE,
    membership_id   INT NOT NULL REFERENCES memberships(id) ON DELETE RESTRICT,
    status          VARCHAR(20) NOT NULL DEFAULT 'Confirmed'
                    CHECK (status IN ('Confirmed', 'Cancelled', 'Attended')),
    registered_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_class_membership UNIQUE (class_id, membership_id)
);

-- 8. Bang pt_bookings: Dat lich tap 1-1 voi PT
CREATE TABLE pt_bookings (
    id              SERIAL PRIMARY KEY,
    membership_id   INT NOT NULL REFERENCES memberships(id) ON DELETE RESTRICT,
    pt_id           INT NOT NULL REFERENCES pt_profiles(id) ON DELETE RESTRICT,
    start_time      TIMESTAMPTZ NOT NULL,
    end_time        TIMESTAMPTZ NOT NULL,
    status          VARCHAR(20) NOT NULL DEFAULT 'Confirmed'
                    CHECK (status IN ('Pending', 'Confirmed', 'Cancelled', 'Completed')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_pt_bookings_time CHECK (end_time > start_time),
    -- Exclusion Constraint: Chan tuyet doi 1 PT nhan 2 lich 1-1 chong cheo thoi gian
    CONSTRAINT no_overlapping_pt_bookings
        EXCLUDE USING gist (
            pt_id WITH =,
            tstzrange(start_time, end_time, '[)') WITH &&
        )
        WHERE (status IN ('Pending', 'Confirmed'))
);

-- 9. Bang check_ins: Lich su diem danh Check-in / Check-out
CREATE TABLE check_ins (
    id                      SERIAL PRIMARY KEY,
    membership_id           INT NOT NULL REFERENCES memberships(id) ON DELETE RESTRICT,
    pt_booking_id           INT UNIQUE REFERENCES pt_bookings(id) ON DELETE SET NULL,
    class_registration_id   INT UNIQUE REFERENCES class_registrations(id) ON DELETE SET NULL,
    verified_by             INT REFERENCES users(id) ON DELETE SET NULL,
    check_in_time           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    check_out_time          TIMESTAMPTZ,
    CONSTRAINT chk_check_in_out_time
        CHECK (check_out_time IS NULL OR check_out_time > check_in_time),
    CONSTRAINT chk_checkin_exclusive_source
        CHECK (NOT (pt_booking_id IS NOT NULL AND class_registration_id IS NOT NULL))
);

-- ============================================================================
-- PHAN 2: CAC TRIGGER DAM BAO TOAN VEN LIEN BANG & TU DONG HOA NGHIEP VU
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
-- PHAN 3: CHIEN LUOC DANH INDEX TOI UU TRUY VAN (COMPOSITE & PARTIAL INDEXES)
-- (Luu y: PK va UNIQUE nhu users.email, users.phone da tu co B-Tree Index)
-- ============================================================================

-- 1. Tang toc kiem tra the tap con hieu luc theo hoi vien
CREATE INDEX idx_memberships_user_status
    ON memberships (user_id, status);

-- 2. Partial Index: Chi danh chi muc cac lich PT dang hieu luc de tang toc load Calendar
CREATE INDEX idx_pt_bookings_pt_time_active
    ON pt_bookings (pt_id, start_time, end_time)
    WHERE status IN ('Pending', 'Confirmed');

-- 3. Composite Index: Toi uu COUNT(*) kiem tra suc chua & tinh ty le lap day lop
CREATE INDEX idx_class_registrations_class_status
    ON class_registrations (class_id, status);

-- 4. Partial Index: Tang toc tai danh sach lop hoc nhom sap dien ra
CREATE INDEX idx_gym_classes_start_time_scheduled
    ON gym_classes (start_time)
    WHERE status = 'Scheduled';

-- 5. Partial Index: Toi uu GROUP BY thong ke doanh thu cho hoa don da thanh toan
CREATE INDEX idx_payments_paid_at_paid
    ON payments (paid_at)
    WHERE status = 'Paid';

-- ============================================================================
-- PHAN 4: STORED FUNCTIONS XU LY DONG THOI (PESSIMISTIC LOCKING)
-- ============================================================================

-- Function 1: Dang ky lop hoc nhom co khoa dong (FOR UPDATE) chong vuot max_capacity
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
-- PHAN 5: SQL VIEWS PHUC VU KIEM SOAT HAN THE & BAO CAO THONG KE ADMIN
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

-- ============================================================================
-- PHAN 6: DU LIEU MAU (SEED DATA) DE CHAY THU NGAY
-- (Thoi gian dung CURRENT_DATE de luon hop le bat ky ngay nao chay script)
-- ============================================================================

-- 1. Them nguoi dung: 1 Admin, 2 PT, 4 Member
INSERT INTO users (full_name, email, password_hash, phone, role) VALUES
('Trần Văn Dũng',    'admin@gymutt.vn',    '$2b$10$demoHashAdmin001',  '0901000001', 'Admin'),
('Nguyễn Minh Khôi', 'pt.khoi@gymutt.vn',  '$2b$10$demoHashPT001',     '0901000002', 'PT'),
('Lê Thu Hà',        'pt.ha@gymutt.vn',    '$2b$10$demoHashPT002',     '0901000003', 'PT'),
('Phạm Quốc Bảo',    'bao.member@gmail.com', '$2b$10$demoHashMem001',  '0902000001', 'Member'),
('Vũ Ngọc Anh',      'anh.member@gmail.com', '$2b$10$demoHashMem002',  '0902000002', 'Member'),
('Đỗ Gia Huy',       'huy.member@gmail.com', '$2b$10$demoHashMem003',  '0902000003', 'Member'),
('Hoàng Hải Yến',    'yen.member@gmail.com', '$2b$10$demoHashMem004',  '0902000004', 'Member');

-- 2. Ho so PT (user_id 2 va 3 co role = 'PT')
INSERT INTO pt_profiles (user_id, specialty, experience_years, bio) VALUES
(2, 'Gym & Tăng cơ giảm mỡ', 5, 'Chứng chỉ NASM, chuyên huấn luyện sức mạnh và hình thể.'),
(3, 'Yoga & Pilates',        4, 'Chuyên Yoga trị liệu cột sống và lớp học nhóm năng lượng.');

-- 3. Danh muc goi tap
INSERT INTO packages (name, package_type, duration_days, total_sessions, price) VALUES
('Gym Tự Do 1 Tháng',       'Monthly',  30, NULL,  600000.00),
('Gói Tập Nhóm 2 Buổi Test','Session',  15,    2,  250000.00),
('Gói PT 1-1 (12 Buổi)',    'PT_1on1',  60,   12, 4800000.00),
('Gói PT 1-1 (1 Buổi Test)','PT_1on1',  30,    1,  450000.00);

-- 4. The hoi vien (Luu y: khong can truyen end_date & sessions_left -> Trigger tu tinh!)
-- id=1: Pham Quoc Bao mua Goi Gym 1 Thang (Active)
-- id=2: Pham Quoc Bao mua them Goi PT 1-1 12 Buoi (Active)
-- id=3: Vu Ngoc Anh mua Goi Tap Nhom 2 Buoi (Active)
-- id=4: Do Gia Huy mua Goi PT 1-1 1 Buoi Test (Active - dung de test tru buoi ve 0 -> Expired)
-- id=5: Do Gia Huy mua Goi Gym 1 Thang (Active)
-- id=6: Hoang Hai Yen co the da het han tu 10 ngay truoc (Expired)
INSERT INTO memberships (user_id, package_id, start_date, status) VALUES
(4, 1, CURRENT_DATE,      'Active'),
(4, 3, CURRENT_DATE,      'Active'),
(5, 2, CURRENT_DATE,      'Active'),
(6, 4, CURRENT_DATE,      'Active'),
(6, 1, CURRENT_DATE,      'Active'),
(7, 1, CURRENT_DATE - 40, 'Expired');

-- 5. Giao dich thanh toan (snapshot gia tai thoi diem mua)
INSERT INTO payments (membership_id, amount, payment_method, status, paid_at) VALUES
(1,  600000.00, 'BankTransfer', 'Paid', NOW() - INTERVAL '2 days'),
(2, 4800000.00, 'Card',         'Paid', NOW() - INTERVAL '2 days'),
(3,  250000.00, 'EWallet',      'Paid', NOW() - INTERVAL '1 day'),
(4,  450000.00, 'Cash',         'Paid', NOW() - INTERVAL '1 day'),
(5,  600000.00, 'BankTransfer', 'Paid', NOW() - INTERVAL '1 day'),
(6,  600000.00, 'Cash',         'Paid', NOW() - INTERVAL '40 days');

-- 6. Lop hoc nhom (ngay mai)
-- Lop 1: PT Khoi (id=1) day HIIT 07:00 - 08:00 ngay mai, max 10 nguoi
-- Lop 2: PT Ha   (id=2) day Yoga 18:00 - 19:00 ngay mai, max 2 nguoi (co tinh de nho de de test day cho!)
INSERT INTO gym_classes (class_name, instructor_id, max_capacity, start_time, end_time) VALUES
('HIIT Đốt Mỡ Sáng', 1, 10,
    ((CURRENT_DATE + 1) + TIME '07:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    ((CURRENT_DATE + 1) + TIME '08:00') AT TIME ZONE 'Asia/Ho_Chi_Minh'),
('Yoga Thư Giãn Tối', 2, 2,
    ((CURRENT_DATE + 1) + TIME '18:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    ((CURRENT_DATE + 1) + TIME '19:00') AT TIME ZONE 'Asia/Ho_Chi_Minh');

-- 7. Dang ky lop hoc nhom (dung dung function co FOR UPDATE)
-- Lop Yoga (id=2, max_capacity=2) da co 1 nguoi dang ky -> chi con DUNG 1 cho cuoi cung!
SELECT fn_register_gym_class(1, 1); -- Pham Quoc Bao dang ky HIIT
SELECT fn_register_gym_class(2, 3); -- Vu Ngoc Anh dang ky Yoga (1/2 cho)

-- 8. Dat lich PT 1-1 (ngay mai)
-- PT Khoi (id=1): Day HIIT 07:00-08:00, nhan lich PT lien ke 08:00-09:00 (hop le nho khoang nua mo '[)')
-- PT Ha   (id=2): Nhan lich PT 16:00-17:00
INSERT INTO pt_bookings (membership_id, pt_id, start_time, end_time, status) VALUES
(2, 1,
    ((CURRENT_DATE + 1) + TIME '08:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    ((CURRENT_DATE + 1) + TIME '09:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    'Confirmed'),
(4, 2,
    ((CURRENT_DATE + 1) + TIME '16:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    ((CURRENT_DATE + 1) + TIME '17:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    'Confirmed');

-- 9. Check-in mau: Vu Ngoc Anh (the id=3, 2 buoi) tap tu do 1 buoi -> Trigger tu tru con 1 buoi
INSERT INTO check_ins (membership_id, verified_by, check_in_time, check_out_time)
VALUES (3, 3, NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour');

-- ============================================================================
-- HOAN TAT KHOI TAO! Chay file 02_gym_booking_test_and_demo.sql de kiem thu.
-- ============================================================================

-- ============================================================================
-- ĐỒ ÁN CƠ SỞ DỮ LIỆU: HỆ THỐNG QUẢN LÝ VÀ ĐẶT LỊCH PHÒNG GYM
-- Hệ QTCSDL : PostgreSQL
-- Chuẩn hóa : 9 bảng (chuẩn 3NF)
-- File 01   : Khởi tạo Schema, Constraints, Triggers, Indexes, Views & Seed Data
-- ============================================================================
-- HƯỚNG DẪN CHẠY TRÊN PGADMIN 4:
--   1. Tạo database mới tên `gym_booking_db`
--   2. Chuột phải vào `gym_booking_db` -> chọn Query Tool
--   3. Mở file này và nhấn F5
-- ============================================================================

-- Kích hoạt extension hỗ trợ Exclusion Constraint kết hợp INT (=) và tstzrange (&&)
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Dọn dẹp dữ liệu cũ nếu chạy lại script nhiều lần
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
-- PHAN 1: TẠO 9 BẢNG CHUẨN 3NF & CÁC RÀNG BUỘC (PK, FK, UNIQUE, CHECK, EXCLUDE)
-- ============================================================================

-- 1. Bảng users: Quản lý tài khoản và phân quyền 3 cấp
CREATE TABLE users (
    id              SERIAL PRIMARY KEY,
    full_name       VARCHAR(100) NOT NULL,
    email           VARCHAR(150) NOT NULL UNIQUE,
    password_hash   VARCHAR(255) NOT NULL,
    phone           VARCHAR(15) UNIQUE,
    role            VARCHAR(20) NOT NULL CHECK (role IN ('Admin', 'PT', 'Member')),
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Bảng pt_profiles: Hồ sơ chuyên môn Huấn luyện viên (1-1 với users)
CREATE TABLE pt_profiles (
    id                  SERIAL PRIMARY KEY,
    user_id             INT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
    specialty           VARCHAR(100) NOT NULL,
    experience_years    INT NOT NULL DEFAULT 0 CHECK (experience_years >= 0),
    bio                 TEXT,
    is_active           BOOLEAN NOT NULL DEFAULT TRUE
);

-- 3. Bảng packages: Danh mục gói tập & bảng giá niêm yết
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

-- 4. Bảng memberships: Thẻ hội viên / Gói tập thực tế đã mua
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

-- 5. Bảng payments: Lịch sử giao dịch thanh toán (lưu snapshot giá thực thụ tại thời điểm thanh toán)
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

-- 6. Bảng gym_classes: Lịch các lớp học nhóm (Yoga, Zumba, HIIT...)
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
    -- Exclusion Constraint: Chặn 1 PT bị xếp dạy 2 lớp nhóm trùng giờ
    -- Khoảng nửa mở '[)' cho phép cả 08:00-09:00 và 09:00-10:00 liền kề không bị báo trùng giờ
    CONSTRAINT no_overlapping_instructor_classes
        EXCLUDE USING gist (
            instructor_id WITH =,
            tstzrange(start_time, end_time, '[)') WITH &&
        )
        WHERE (status = 'Scheduled')
);

-- 7. Bảng class_registrations: Đăng ký lớp học nhóm
CREATE TABLE class_registrations (
    id              SERIAL PRIMARY KEY,
    class_id        INT NOT NULL REFERENCES gym_classes(id) ON DELETE CASCADE,
    membership_id   INT NOT NULL REFERENCES memberships(id) ON DELETE RESTRICT,
    status          VARCHAR(20) NOT NULL DEFAULT 'Confirmed'
                    CHECK (status IN ('Confirmed', 'Cancelled', 'Attended')),
    registered_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_class_membership UNIQUE (class_id, membership_id)
);

-- 8. Bảng pt_bookings: Đặt lịch tập 1-1 với PT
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

-- 9. Bảng check_ins: Lịch sử điểm danh Check-in / Check-out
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
-- PHẦN 2: CÁC TRIGGER ĐẢM BẢO TOÀN VẸN LIÊN BẢNG & TỰ ĐỘNG HÓA NGHIỆP VỤ
-- ============================================================================

-- Trigger 1: Chỉ tài khoản có role = 'PT' mới được tạo hồ sơ trong pt_profiles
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

-- Trigger 2: Tự động tính end_date & khởi tạo sessions_left từ packages khi tạo thẻ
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

    -- Nếu không truyền end_date, tự động cộng số ngày hiệu lực của gói
    IF NEW.end_date IS NULL THEN
        NEW.end_date := NEW.start_date + v_duration_days;
    END IF;

    -- Nếu không truyền sessions_left, lấy mặc định theo tổng số buổi của gói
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

-- Trigger 3A: Chặn trùng lịch chéo khi đặt pt_bookings (PT đang đứng lớp gym_classes)
-- Đồng thời kiểm tra thẻ hội viên còn hiệu lực & khóa dòng PT để chống Race Condition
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
    -- Chỉ kiểm tra khi lịch ở trạng thái Pending hoặc Confirmed
    IF NEW.status NOT IN ('Pending', 'Confirmed') THEN
        RETURN NEW;
    END IF;

    -- Khóa dòng PT để tuần tự hóa mọi thao tác chèn vào pt_bookings / gym_classes của cùng PT
    SELECT is_active INTO v_pt_active
    FROM pt_profiles
    WHERE id = NEW.pt_id
    FOR UPDATE;

    IF NOT FOUND OR NOT v_pt_active THEN
        RAISE EXCEPTION 'PT ID % khong ton tai hoac hien da ngung nhan day.', NEW.pt_id;
    END IF;

    -- Khoá dòng thẻ hội viên để kiểm tra hạn thẻ & chống đặt vượt số buổi còn lại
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

    -- Kiểm tra chéo sang bảng gym_classes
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

-- Trigger 3B: Chặn trùng lịch chéo khi xếp gym_classes (PT đã có lịch 1-1 ở pt_bookings)
CREATE OR REPLACE FUNCTION fn_check_gym_class_cross_overlap()
RETURNS TRIGGER AS $$
DECLARE
    v_pt_active     BOOLEAN;
    v_has_booking   BOOLEAN;
BEGIN
    IF NEW.status <> 'Scheduled' THEN
        RETURN NEW;
    END IF;

    -- Khóa dòng PT đồng bộ với Trigger 3A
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

-- Trigger 4: Khi Check-in -> Kiểm tra thẻ, trừ sessions_left, tự chuyển Expired khi về 0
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
    -- Kiểm tra người xác nhận điểm danh (nếu có) phải là PT hoặc Admin
    IF NEW.verified_by IS NOT NULL THEN
        SELECT role INTO v_verifier_role FROM users WHERE id = NEW.verified_by;
        IF v_verifier_role NOT IN ('PT', 'Admin') THEN
            RAISE EXCEPTION 'User ID % khong co quyen xac nhan diem danh (chi PT/Admin).', NEW.verified_by;
        END IF;
    END IF;

    -- Đảm bảo pt_booking_id / class_registration_id thuộc đúng thẻ membership_id này và chưa bị hủy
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

    -- Khóa dòng thẻ hội viên để tránh 2 lần quẹt thẻ cùng lúc trừ sai số buổi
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

        -- Trừ 1 buổi tập; nếu về 0 thì tự động đổi trạng thái sang Expired
        UPDATE memberships
        SET sessions_left = sessions_left - 1,
            status = CASE WHEN sessions_left - 1 = 0 THEN 'Expired' ELSE status END
        WHERE id = NEW.membership_id;
    END IF;

    -- Cập nhật trạng thái lịch hẹn / lớp nhóm tương ứng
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
-- PHẦN 3: CHIẾN LƯỢC ĐÁNH INDEX TỐI ƯU TRUY VẤN (COMPOSITE & PARTIAL INDEXES)
-- (Lưu ý: PK và UNIQUE như users.email, users.phone đã tự có B-Tree Index)
-- ============================================================================

-- 1. Tăng tốc kiểm tra thẻ tập còn hiệu lực theo hội viên
CREATE INDEX idx_memberships_user_status
    ON memberships (user_id, status);

-- 2. Partial Index: Chỉ đánh chỉ mục các lịch PT đang hiệu lực để tăng tốc load Calendar
CREATE INDEX idx_pt_bookings_pt_time_active
    ON pt_bookings (pt_id, start_time, end_time)
    WHERE status IN ('Pending', 'Confirmed');

-- 3. Composite Index: Tối ưu COUNT(*) kiểm tra sức chứa & tính tỷ lệ lấp đầy lớp
CREATE INDEX idx_class_registrations_class_status
    ON class_registrations (class_id, status);

-- 4. Partial Index: Tăng tốc tải danh sách lớp học nhóm sắp diễn ra
CREATE INDEX idx_gym_classes_start_time_scheduled
    ON gym_classes (start_time)
    WHERE status = 'Scheduled';

-- 5. Partial Index: Tối ưu GROUP BY thống kê doanh thu cho hóa đơn đã thanh toán
CREATE INDEX idx_payments_paid_at_paid
    ON payments (paid_at)
    WHERE status = 'Paid';

-- ============================================================================
-- PHẦN 4: STORED FUNCTIONS XỬ LÝ ĐỒNG THỜI (PESSIMISTIC LOCKING)
-- ============================================================================

-- Function 1: Đăng ký lớp học nhóm có khóa đóng (FOR UPDATE) chống vượt max_capacity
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
    -- BƯỚC 1: Khóa độc quyền đóng lớp học để mọi request cùng lớp phải xếp hàng chờ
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

    -- BƯỚC 2: Kiểm tra thẻ hội viên còn hiệu lực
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

    -- BƯỚC 3: Đếm số học viên đã giữ chỗ trong trạng thái đã khóa
    SELECT COUNT(*) INTO v_current_count
    FROM class_registrations
    WHERE class_id = p_class_id
      AND status IN ('Confirmed', 'Attended');

    IF v_current_count >= v_max_capacity THEN
        RAISE EXCEPTION 'Lop hoc ID % da day (%/% cho).', p_class_id, v_current_count, v_max_capacity;
    END IF;

    -- BƯỚC 4: Ghi nhận đăng ký (hỗ trợ đăng ký lại nếu trước đó đã Cancelled)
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
-- PHAN 5: SQL VIEWS PHỤC VỤ KIỂM SOÁT HẠN THẺ & BÁO CÁO THỐNG KÊ ADMIN
-- ============================================================================

-- View 1: Kiểm soát trạng thái hiệu lực thực tế của thẻ theo ngày hiện tại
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

-- View 2: Thống kê doanh thu theo tháng và phương thức thanh toán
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

-- View 4: Tỷ lệ lấp đầy của các lớp học nhóm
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
-- PHẦN 6: DỮ LIỆU MẪU (SEED DATA)
-- (Thời gian dùng CURRENT_DATE để luôn hợp lệ bất kỳ ngày nào chạy script)
-- ============================================================================

-- 1. Thêm người dùng: 1 Admin, 2 PT, 4 Member
INSERT INTO users (full_name, email, password_hash, phone, role) VALUES
('Trần Văn Dũng',    'admin@gymutt.vn',    '$2b$10$demoHashAdmin001',  '0901000001', 'Admin'),
('Nguyễn Minh Khôi', 'pt.khoi@gymutt.vn',  '$2b$10$demoHashPT001',     '0901000002', 'PT'),
('Lê Thu Hà',        'pt.ha@gymutt.vn',    '$2b$10$demoHashPT002',     '0901000003', 'PT'),
('Phạm Quốc Bảo',    'bao.member@gmail.com', '$2b$10$demoHashMem001',  '0902000001', 'Member'),
('Vũ Ngọc Anh',      'anh.member@gmail.com', '$2b$10$demoHashMem002',  '0902000002', 'Member'),
('Đỗ Gia Huy',       'huy.member@gmail.com', '$2b$10$demoHashMem003',  '0902000003', 'Member'),
('Hoàng Hải Yến',    'yen.member@gmail.com', '$2b$10$demoHashMem004',  '0902000004', 'Member');

-- 2. Hồ sơ PT (user_id 2 và 3 có role = 'PT')
INSERT INTO pt_profiles (user_id, specialty, experience_years, bio) VALUES
(2, 'Gym & Tăng cơ giảm mỡ', 5, 'Chứng chỉ NASM, chuyên huấn luyện sức mạnh và hình thể.'),
(3, 'Yoga & Pilates',        4, 'Chuyên Yoga trị liệu cột sống và lớp học nhóm năng lượng.');

-- 3. Danh mục gói tập
INSERT INTO packages (name, package_type, duration_days, total_sessions, price) VALUES
('Gym Tự Do 1 Tháng',       'Monthly',  30, NULL,  600000.00),
('Gói Tập Nhóm 2 Buổi Test','Session',  15,    2,  250000.00),
('Gói PT 1-1 (12 Buổi)',    'PT_1on1',  60,   12, 4800000.00),
('Gói PT 1-1 (1 Buổi Test)','PT_1on1',  30,    1,  450000.00);

-- 4. Thẻ hội viên (Lưu ý: không cần truyền end_date & sessions_left -> Trigger tự tính)
-- id=1: Phạm Quốc Bảo mua Gói Gym 1 Tháng (Active)
-- id=2: Phạm Quốc Bảo mua thêm Gói PT 1-1 12 Buổi (Active)
-- id=3: Vũ Ngọc Anh mua Gói Tập Nhóm 2 Buổi (Active)
-- id=4: Đỗ Gia Huy mua Gói PT 1-1 1 Buổi Test (Active - dùng để test trừ buổi về 0 -> Expired)
-- id=5: Đỗ Gia Huy mua Gói Gym 1 Tháng (Active)
-- id=6: Hoàng Hải Yến có thẻ đã hết hạn từ 10 ngày trước (Expired)
INSERT INTO memberships (user_id, package_id, start_date, status) VALUES
(4, 1, CURRENT_DATE,      'Active'),
(4, 3, CURRENT_DATE,      'Active'),
(5, 2, CURRENT_DATE,      'Active'),
(6, 4, CURRENT_DATE,      'Active'),
(6, 1, CURRENT_DATE,      'Active'),
(7, 1, CURRENT_DATE - 40, 'Expired');

-- 5. Giao dịch thanh toán (snapshot giá tại thời điểm mua)
INSERT INTO payments (membership_id, amount, payment_method, status, paid_at) VALUES
(1,  600000.00, 'BankTransfer', 'Paid', NOW() - INTERVAL '2 days'),
(2, 4800000.00, 'Card',         'Paid', NOW() - INTERVAL '2 days'),
(3,  250000.00, 'EWallet',      'Paid', NOW() - INTERVAL '1 day'),
(4,  450000.00, 'Cash',         'Paid', NOW() - INTERVAL '1 day'),
(5,  600000.00, 'BankTransfer', 'Paid', NOW() - INTERVAL '1 day'),
(6,  600000.00, 'Cash',         'Paid', NOW() - INTERVAL '40 days');

-- 6. Lớp học nhóm (ngày mai)
-- Lop 1: PT Khôi (id=1) dạy HIIT 07:00 - 08:00 ngày mai, max 10 người
-- Lop 2: PT Hà   (id=2) dạy Yoga 18:00 - 19:00 ngày mai, max 2 người (test đầy chỗ)
INSERT INTO gym_classes (class_name, instructor_id, max_capacity, start_time, end_time) VALUES
('HIIT Đốt Mỡ Sáng', 1, 10,
    ((CURRENT_DATE + 1) + TIME '07:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    ((CURRENT_DATE + 1) + TIME '08:00') AT TIME ZONE 'Asia/Ho_Chi_Minh'),
('Yoga Thư Giãn Tối', 2, 2,
    ((CURRENT_DATE + 1) + TIME '18:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    ((CURRENT_DATE + 1) + TIME '19:00') AT TIME ZONE 'Asia/Ho_Chi_Minh');

-- 7. Đăng ký lớp học nhóm (dùng function có FOR UPDATE)
-- Lớp Yoga (id=2, max_capacity=2) đã có 1 người đăng ký -> chỉ còn 1 chỗ
SELECT fn_register_gym_class(1, 1); -- Phạm Quốc Bảo đăng ký HIIT
SELECT fn_register_gym_class(2, 3); -- Vũ Ngọc Anh đăng ký Yoga (1/2 chỗ)

-- 8. Đặt lịch PT 1-1 (ngày mai)
-- PT Khôi (id=1): Dạy HIIT 07:00-08:00, nhận lịch PT liền kề 08:00-09:00
-- PT Hà   (id=2): Nhận lịch PT 16:00-17:00
INSERT INTO pt_bookings (membership_id, pt_id, start_time, end_time, status) VALUES
(2, 1,
    ((CURRENT_DATE + 1) + TIME '08:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    ((CURRENT_DATE + 1) + TIME '09:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    'Confirmed'),
(4, 2,
    ((CURRENT_DATE + 1) + TIME '16:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    ((CURRENT_DATE + 1) + TIME '17:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
    'Confirmed');

-- 9. Check-in mẫu: Vũ Ngọc Anh (the id=3, 2 buoi) tập tự do 1 buổi -> Trigger tự trừ còn 1 buổi
INSERT INTO check_ins (membership_id, verified_by, check_in_time, check_out_time)
VALUES (3, 3, NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour');

-- ============================================================================
-- HOÀN TẤT KHỞI TẠO! Chạy file 02_gym_booking_test_and_demo.sql để kiểm thử.
-- ============================================================================

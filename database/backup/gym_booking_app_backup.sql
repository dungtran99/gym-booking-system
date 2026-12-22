--
-- PostgreSQL database dump
--

\restrict NeFmtqXlKRJ12EUgPucH6RQAYDZBvD8k6ghOopualvTf7SufB4YhwKDOIDPCUeX

-- Dumped from database version 19.0
-- Dumped by pg_dump version 19.0

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: btree_gist; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;


--
-- Name: EXTENSION btree_gist; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION btree_gist IS 'support for indexing common datatypes in GiST';


--
-- Name: fn_after_check_in(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_after_check_in() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
$$;


--
-- Name: fn_check_gym_class_cross_overlap(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_check_gym_class_cross_overlap() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
$$;


--
-- Name: fn_check_pt_booking_rules(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_check_pt_booking_rules() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
$$;


--
-- Name: fn_init_membership_from_package(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_init_membership_from_package() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
$$;


--
-- Name: fn_register_gym_class(integer, integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_register_gym_class(p_class_id integer, p_membership_id integer) RETURNS integer
    LANGUAGE plpgsql
    AS $$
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
$$;


--
-- Name: fn_validate_pt_role(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_validate_pt_role() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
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
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: _prisma_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public._prisma_migrations (
    id character varying(36) NOT NULL,
    checksum character varying(64) NOT NULL,
    finished_at timestamp with time zone,
    migration_name character varying(255) NOT NULL,
    logs text,
    rolled_back_at timestamp with time zone,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    applied_steps_count integer DEFAULT 0 NOT NULL
);


--
-- Name: check_ins; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.check_ins (
    id integer NOT NULL,
    membership_id integer NOT NULL,
    pt_booking_id integer,
    class_registration_id integer,
    verified_by integer,
    check_in_time timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    check_out_time timestamp(6) with time zone,
    CONSTRAINT chk_check_in_out_time CHECK (((check_out_time IS NULL) OR (check_out_time > check_in_time))),
    CONSTRAINT chk_checkin_exclusive_source CHECK ((NOT ((pt_booking_id IS NOT NULL) AND (class_registration_id IS NOT NULL))))
);


--
-- Name: check_ins_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.check_ins_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: check_ins_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.check_ins_id_seq OWNED BY public.check_ins.id;


--
-- Name: class_registrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.class_registrations (
    id integer NOT NULL,
    class_id integer NOT NULL,
    membership_id integer NOT NULL,
    status character varying(20) DEFAULT 'Confirmed'::character varying NOT NULL,
    registered_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_class_registrations_status CHECK (((status)::text = ANY ((ARRAY['Confirmed'::character varying, 'Cancelled'::character varying, 'Attended'::character varying])::text[])))
);


--
-- Name: class_registrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.class_registrations_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: class_registrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.class_registrations_id_seq OWNED BY public.class_registrations.id;


--
-- Name: gym_classes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gym_classes (
    id integer NOT NULL,
    class_name character varying(100) NOT NULL,
    instructor_id integer NOT NULL,
    max_capacity integer NOT NULL,
    start_time timestamp(6) with time zone NOT NULL,
    end_time timestamp(6) with time zone NOT NULL,
    status character varying(20) DEFAULT 'Scheduled'::character varying NOT NULL,
    CONSTRAINT chk_gym_classes_max_capacity CHECK ((max_capacity > 0)),
    CONSTRAINT chk_gym_classes_status CHECK (((status)::text = ANY ((ARRAY['Scheduled'::character varying, 'Completed'::character varying, 'Cancelled'::character varying])::text[]))),
    CONSTRAINT chk_gym_classes_time CHECK ((end_time > start_time))
);


--
-- Name: gym_classes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.gym_classes_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: gym_classes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.gym_classes_id_seq OWNED BY public.gym_classes.id;


--
-- Name: memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.memberships (
    id integer NOT NULL,
    user_id integer NOT NULL,
    package_id integer NOT NULL,
    start_date date DEFAULT CURRENT_DATE NOT NULL,
    end_date date NOT NULL,
    sessions_left integer,
    status character varying(20) DEFAULT 'Pending'::character varying NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_memberships_dates CHECK ((end_date >= start_date)),
    CONSTRAINT chk_memberships_sessions_left CHECK (((sessions_left IS NULL) OR (sessions_left >= 0))),
    CONSTRAINT chk_memberships_status CHECK (((status)::text = ANY ((ARRAY['Pending'::character varying, 'Active'::character varying, 'Expired'::character varying, 'Cancelled'::character varying])::text[])))
);


--
-- Name: memberships_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.memberships_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: memberships_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.memberships_id_seq OWNED BY public.memberships.id;


--
-- Name: packages; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.packages (
    id integer NOT NULL,
    name character varying(100) NOT NULL,
    package_type character varying(20) NOT NULL,
    duration_days integer NOT NULL,
    total_sessions integer,
    price numeric(12,2) NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    CONSTRAINT chk_packages_duration_days CHECK ((duration_days > 0)),
    CONSTRAINT chk_packages_price CHECK ((price >= (0)::numeric)),
    CONSTRAINT chk_packages_sessions_by_type CHECK (((((package_type)::text = 'Monthly'::text) AND (total_sessions IS NULL)) OR (((package_type)::text = ANY ((ARRAY['Session'::character varying, 'PT_1on1'::character varying])::text[])) AND (total_sessions > 0)))),
    CONSTRAINT chk_packages_total_sessions CHECK (((total_sessions IS NULL) OR (total_sessions > 0))),
    CONSTRAINT chk_packages_type CHECK (((package_type)::text = ANY ((ARRAY['Monthly'::character varying, 'Session'::character varying, 'PT_1on1'::character varying])::text[])))
);


--
-- Name: packages_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.packages_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: packages_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.packages_id_seq OWNED BY public.packages.id;


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id integer NOT NULL,
    membership_id integer NOT NULL,
    amount numeric(12,2) NOT NULL,
    payment_method character varying(30) NOT NULL,
    status character varying(20) DEFAULT 'Pending'::character varying NOT NULL,
    paid_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_payments_amount CHECK ((amount >= (0)::numeric)),
    CONSTRAINT chk_payments_method CHECK (((payment_method)::text = ANY ((ARRAY['Cash'::character varying, 'BankTransfer'::character varying, 'Card'::character varying, 'EWallet'::character varying])::text[]))),
    CONSTRAINT chk_payments_status CHECK (((status)::text = ANY ((ARRAY['Pending'::character varying, 'Paid'::character varying, 'Failed'::character varying, 'Refunded'::character varying])::text[])))
);


--
-- Name: payments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payments_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payments_id_seq OWNED BY public.payments.id;


--
-- Name: pt_bookings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pt_bookings (
    id integer NOT NULL,
    membership_id integer NOT NULL,
    pt_id integer NOT NULL,
    start_time timestamp(6) with time zone NOT NULL,
    end_time timestamp(6) with time zone NOT NULL,
    status character varying(20) DEFAULT 'Confirmed'::character varying NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_pt_bookings_status CHECK (((status)::text = ANY ((ARRAY['Pending'::character varying, 'Confirmed'::character varying, 'Cancelled'::character varying, 'Completed'::character varying])::text[]))),
    CONSTRAINT chk_pt_bookings_time CHECK ((end_time > start_time))
);


--
-- Name: pt_bookings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pt_bookings_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pt_bookings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pt_bookings_id_seq OWNED BY public.pt_bookings.id;


--
-- Name: pt_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pt_profiles (
    id integer NOT NULL,
    user_id integer NOT NULL,
    specialty character varying(100) NOT NULL,
    experience_years integer DEFAULT 0 NOT NULL,
    bio text,
    is_active boolean DEFAULT true NOT NULL,
    CONSTRAINT chk_pt_profiles_experience_years CHECK ((experience_years >= 0))
);


--
-- Name: pt_profiles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pt_profiles_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pt_profiles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pt_profiles_id_seq OWNED BY public.pt_profiles.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id integer NOT NULL,
    full_name character varying(100) NOT NULL,
    email character varying(150) NOT NULL,
    password_hash character varying(255) NOT NULL,
    phone character varying(15),
    role character varying(20) NOT NULL,
    created_at timestamp(6) with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT chk_users_role CHECK (((role)::text = ANY ((ARRAY['Admin'::character varying, 'PT'::character varying, 'Member'::character varying])::text[])))
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    AS integer
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: v_class_fill_rate; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_class_fill_rate AS
 SELECT gc.id AS class_id,
    gc.class_name,
    u.full_name AS instructor_name,
    gc.start_time,
    gc.end_time,
    gc.status,
    gc.max_capacity,
    count(cr.id) FILTER (WHERE ((cr.status)::text = ANY ((ARRAY['Confirmed'::character varying, 'Attended'::character varying])::text[]))) AS enrolled_count,
    (gc.max_capacity - count(cr.id) FILTER (WHERE ((cr.status)::text = ANY ((ARRAY['Confirmed'::character varying, 'Attended'::character varying])::text[])))) AS remaining_slots,
    round((((count(cr.id) FILTER (WHERE ((cr.status)::text = ANY ((ARRAY['Confirmed'::character varying, 'Attended'::character varying])::text[]))))::numeric * 100.0) / (gc.max_capacity)::numeric), 2) AS fill_rate_percent
   FROM (((public.gym_classes gc
     JOIN public.pt_profiles pp ON ((pp.id = gc.instructor_id)))
     JOIN public.users u ON ((u.id = pp.user_id)))
     LEFT JOIN public.class_registrations cr ON ((cr.class_id = gc.id)))
  GROUP BY gc.id, gc.class_name, u.full_name, gc.start_time, gc.end_time, gc.status, gc.max_capacity
  ORDER BY gc.start_time;


--
-- Name: v_memberships_effective_status; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_memberships_effective_status AS
 SELECT m.id AS membership_id,
    u.id AS user_id,
    u.full_name AS member_name,
    p.name AS package_name,
    p.package_type,
    m.start_date,
    m.end_date,
    m.sessions_left,
    m.status AS stored_status,
        CASE
            WHEN (((m.status)::text = 'Active'::text) AND ((m.end_date < ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))::date) OR (COALESCE(m.sessions_left, 1) <= 0))) THEN 'Expired'::character varying
            ELSE m.status
        END AS effective_status
   FROM ((public.memberships m
     JOIN public.users u ON ((u.id = m.user_id)))
     JOIN public.packages p ON ((p.id = m.package_id)));


--
-- Name: v_monthly_revenue; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_monthly_revenue AS
 SELECT to_char(date_trunc('month'::text, (paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text)), 'YYYY-MM'::text) AS revenue_month,
    payment_method,
    count(*) AS total_transactions,
    sum(amount) AS total_revenue
   FROM public.payments
  WHERE ((status)::text = 'Paid'::text)
  GROUP BY (date_trunc('month'::text, (paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))), payment_method
  ORDER BY (date_trunc('month'::text, (paid_at AT TIME ZONE 'Asia/Ho_Chi_Minh'::text))) DESC, (sum(amount)) DESC;


--
-- Name: v_top_pts; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_top_pts AS
 WITH pt_1on1_stats AS (
         SELECT pt_bookings.pt_id,
            count(*) FILTER (WHERE ((pt_bookings.status)::text = ANY ((ARRAY['Confirmed'::character varying, 'Completed'::character varying])::text[]))) AS total_1on1_sessions
           FROM public.pt_bookings
          GROUP BY pt_bookings.pt_id
        ), class_stats AS (
         SELECT gym_classes.instructor_id AS pt_id,
            count(*) FILTER (WHERE ((gym_classes.status)::text = ANY ((ARRAY['Scheduled'::character varying, 'Completed'::character varying])::text[]))) AS total_group_classes
           FROM public.gym_classes
          GROUP BY gym_classes.instructor_id
        )
 SELECT pp.id AS pt_id,
    u.full_name AS pt_name,
    pp.specialty,
    pp.experience_years,
    COALESCE(b.total_1on1_sessions, (0)::bigint) AS total_1on1_sessions,
    COALESCE(c.total_group_classes, (0)::bigint) AS total_group_classes,
    (COALESCE(b.total_1on1_sessions, (0)::bigint) + COALESCE(c.total_group_classes, (0)::bigint)) AS total_teaching_sessions
   FROM (((public.pt_profiles pp
     JOIN public.users u ON ((u.id = pp.user_id)))
     LEFT JOIN pt_1on1_stats b ON ((b.pt_id = pp.id)))
     LEFT JOIN class_stats c ON ((c.pt_id = pp.id)))
  ORDER BY (COALESCE(b.total_1on1_sessions, (0)::bigint) + COALESCE(c.total_group_classes, (0)::bigint)) DESC, pp.experience_years DESC;


--
-- Name: check_ins id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.check_ins ALTER COLUMN id SET DEFAULT nextval('public.check_ins_id_seq'::regclass);


--
-- Name: class_registrations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_registrations ALTER COLUMN id SET DEFAULT nextval('public.class_registrations_id_seq'::regclass);


--
-- Name: gym_classes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gym_classes ALTER COLUMN id SET DEFAULT nextval('public.gym_classes_id_seq'::regclass);


--
-- Name: memberships id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships ALTER COLUMN id SET DEFAULT nextval('public.memberships_id_seq'::regclass);


--
-- Name: packages id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.packages ALTER COLUMN id SET DEFAULT nextval('public.packages_id_seq'::regclass);


--
-- Name: payments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments ALTER COLUMN id SET DEFAULT nextval('public.payments_id_seq'::regclass);


--
-- Name: pt_bookings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pt_bookings ALTER COLUMN id SET DEFAULT nextval('public.pt_bookings_id_seq'::regclass);


--
-- Name: pt_profiles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pt_profiles ALTER COLUMN id SET DEFAULT nextval('public.pt_profiles_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Data for Name: _prisma_migrations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public._prisma_migrations (id, checksum, finished_at, migration_name, logs, rolled_back_at, started_at, applied_steps_count) FROM stdin;
9c58a7e8-419b-452e-bdc0-3b1f78111e89	3f0ddf03fd5d66b0b4edaa6de54f85c965144f0540170aaac5abfb89fc93f744	2026-12-11 17:30:23.59176+07	20261211103023_init_tables	\N	\N	2026-12-11 17:30:23.538648+07	1
373f77b4-76d5-4ca5-a178-652975305a41	de34216d3f2d139670e66b54e6ae4be7e69284ab6e058df91fc3471a732178b1	2026-12-11 17:44:38.774435+07	20261211103806_add_pg_advanced	\N	\N	2026-12-11 17:44:38.597501+07	1
\.


--
-- Data for Name: check_ins; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.check_ins (id, membership_id, pt_booking_id, class_registration_id, verified_by, check_in_time, check_out_time) FROM stdin;
1	3	\N	\N	3	2026-12-21 17:47:12.931925+07	2026-12-21 18:47:12.931925+07
2	1	\N	\N	1	2026-12-21 15:47:12.931925+07	2026-12-21 16:47:12.931925+07
3	5	\N	\N	2	2026-12-21 16:47:12.931925+07	2026-12-21 17:47:12.931925+07
4	7	\N	\N	4	2026-12-21 17:47:12.931925+07	2026-12-21 18:47:12.931925+07
5	9	\N	\N	5	2026-12-21 19:02:12.931925+07	\N
6	11	\N	\N	1	2026-12-21 19:27:12.931925+07	\N
\.


--
-- Data for Name: class_registrations; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.class_registrations (id, class_id, membership_id, status, registered_at) FROM stdin;
1	1	1	Confirmed	2026-12-21 19:47:12.931925+07
2	1	7	Confirmed	2026-12-21 19:47:12.931925+07
3	1	9	Confirmed	2026-12-21 19:47:12.931925+07
4	2	3	Confirmed	2026-12-21 19:47:12.931925+07
5	3	7	Confirmed	2026-12-21 19:47:12.931925+07
6	3	9	Confirmed	2026-12-21 19:47:12.931925+07
7	3	11	Confirmed	2026-12-21 19:47:12.931925+07
8	3	13	Confirmed	2026-12-21 19:47:12.931925+07
9	4	11	Confirmed	2026-12-21 19:47:12.931925+07
10	4	13	Confirmed	2026-12-21 19:47:12.931925+07
11	4	15	Confirmed	2026-12-21 19:47:12.931925+07
12	4	17	Confirmed	2026-12-21 19:47:12.931925+07
13	4	19	Confirmed	2026-12-21 19:47:12.931925+07
14	4	21	Confirmed	2026-12-21 19:47:12.931925+07
15	5	15	Confirmed	2026-12-21 19:47:12.931925+07
16	5	17	Confirmed	2026-12-21 19:47:12.931925+07
17	5	19	Confirmed	2026-12-21 19:47:12.931925+07
18	5	21	Confirmed	2026-12-21 19:47:12.931925+07
19	5	23	Confirmed	2026-12-21 19:47:12.931925+07
20	6	23	Confirmed	2026-12-21 19:47:12.931925+07
21	6	25	Confirmed	2026-12-21 19:47:12.931925+07
22	6	27	Confirmed	2026-12-21 19:47:12.931925+07
23	7	7	Attended	2026-12-21 19:47:13.053+07
24	7	9	Attended	2026-12-21 19:47:13.054+07
25	7	11	Attended	2026-12-21 19:47:13.055+07
26	7	13	Attended	2026-12-21 19:47:13.056+07
27	7	15	Attended	2026-12-21 19:47:13.056+07
28	8	7	Attended	2026-12-21 19:47:13.057+07
29	8	9	Attended	2026-12-21 19:47:13.057+07
30	8	11	Attended	2026-12-21 19:47:13.058+07
31	8	13	Attended	2026-12-21 19:47:13.058+07
32	8	15	Attended	2026-12-21 19:47:13.059+07
33	8	17	Attended	2026-12-21 19:47:13.06+07
34	8	19	Attended	2026-12-21 19:47:13.06+07
35	9	7	Attended	2026-12-21 19:47:13.061+07
36	9	9	Attended	2026-12-21 19:47:13.062+07
37	9	11	Attended	2026-12-21 19:47:13.063+07
38	9	13	Attended	2026-12-21 19:47:13.063+07
39	9	15	Attended	2026-12-21 19:47:13.064+07
40	9	17	Attended	2026-12-21 19:47:13.064+07
41	10	7	Attended	2026-12-21 19:47:13.065+07
42	10	9	Attended	2026-12-21 19:47:13.066+07
43	10	11	Attended	2026-12-21 19:47:13.066+07
44	10	13	Attended	2026-12-21 19:47:13.067+07
45	10	15	Attended	2026-12-21 19:47:13.067+07
46	10	17	Attended	2026-12-21 19:47:13.068+07
47	10	19	Attended	2026-12-21 19:47:13.069+07
48	10	21	Attended	2026-12-21 19:47:13.069+07
49	10	23	Attended	2026-12-21 19:47:13.07+07
\.


--
-- Data for Name: gym_classes; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.gym_classes (id, class_name, instructor_id, max_capacity, start_time, end_time, status) FROM stdin;
1	HIIT Đốt Mỡ Sáng	1	10	2026-12-22 07:00:00+07	2026-12-22 08:00:00+07	Scheduled
2	Yoga Thư Giãn Tối	2	2	2026-12-22 18:00:00+07	2026-12-22 19:00:00+07	Scheduled
3	Boxing Cardio Chiều	3	8	2026-12-23 17:00:00+07	2026-12-23 18:00:00+07	Scheduled
4	Zumba Năng Lượng Tối	4	12	2026-12-23 19:00:00+07	2026-12-23 20:00:00+07	Scheduled
5	Pilates Cột Sống Sáng	4	6	2026-12-24 08:00:00+07	2026-12-24 09:00:00+07	Scheduled
6	HIIT Toàn Thân	1	10	2026-12-25 17:30:00+07	2026-12-25 18:30:00+07	Scheduled
7	Yoga Sáng Cơ Bản	2	8	2026-12-16 07:00:00+07	2026-12-16 08:00:00+07	Completed
8	Gym Sức Mạnh Nhóm	1	10	2026-12-17 18:00:00+07	2026-12-17 19:00:00+07	Completed
9	Boxing Cơ Bản	3	8	2026-12-18 17:00:00+07	2026-12-18 18:00:00+07	Completed
10	Zumba Cuối Tuần	4	12	2026-12-19 09:00:00+07	2026-12-19 10:00:00+07	Completed
\.


--
-- Data for Name: memberships; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.memberships (id, user_id, package_id, start_date, end_date, sessions_left, status, created_at) FROM stdin;
1	6	1	2026-12-21	2027-01-20	\N	Active	2026-12-21 19:47:12.931925+07
2	6	3	2026-12-21	2027-02-19	12	Active	2026-12-21 19:47:12.931925+07
4	8	4	2026-12-21	2027-01-20	1	Active	2026-12-21 19:47:12.931925+07
5	8	1	2026-12-21	2027-01-20	\N	Active	2026-12-21 19:47:12.931925+07
6	9	1	2026-11-11	2026-12-11	\N	Expired	2026-12-21 19:47:12.931925+07
7	10	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
8	10	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
9	11	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
10	11	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
11	12	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
12	12	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
13	13	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
14	13	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
15	14	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
16	14	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
17	15	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
18	15	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
19	16	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
20	16	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
21	17	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
22	17	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
23	18	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
24	18	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
25	19	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
26	19	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
27	20	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
28	20	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
29	21	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
30	21	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
31	22	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
32	22	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
33	23	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
34	23	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
35	24	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
36	24	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
37	25	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
38	25	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
39	26	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
40	26	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
41	27	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
42	27	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
43	28	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
44	28	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
45	29	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
46	29	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
47	30	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
48	30	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
49	31	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
50	31	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
51	32	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
52	32	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
53	33	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
54	33	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
55	34	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
56	34	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
57	35	1	2026-12-16	2027-01-15	\N	Active	2026-12-21 19:47:12.931925+07
58	35	3	2026-12-19	2027-02-17	12	Active	2026-12-21 19:47:12.931925+07
3	7	2	2026-12-21	2027-01-05	1	Active	2026-12-21 19:47:12.931925+07
\.


--
-- Data for Name: packages; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.packages (id, name, package_type, duration_days, total_sessions, price, is_active) FROM stdin;
1	Gym Tự Do 1 Tháng	Monthly	30	\N	600000.00	t
2	Gói Tập Nhóm 2 Buổi Test	Session	15	2	250000.00	t
3	Gói PT 1-1 (12 Buổi)	PT_1on1	60	12	4800000.00	t
4	Gói PT 1-1 (1 Buổi Test)	PT_1on1	30	1	450000.00	t
5	Gym Tự Do 3 Tháng	Monthly	90	\N	1500000.00	t
6	Gói PT 1-1 (24 Buổi)	PT_1on1	120	24	8800000.00	t
\.


--
-- Data for Name: payments; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.payments (id, membership_id, amount, payment_method, status, paid_at) FROM stdin;
1	1	600000.00	BankTransfer	Paid	2026-12-02 09:15:00+07
2	2	4800000.00	Card	Paid	2026-11-05 10:15:00+07
3	3	250000.00	EWallet	Paid	2026-10-08 11:15:00+07
4	4	450000.00	Cash	Paid	2026-09-11 12:15:00+07
5	5	600000.00	BankTransfer	Paid	2026-08-14 13:15:00+07
6	6	600000.00	Card	Paid	2026-07-17 14:15:00+07
7	7	1500000.00	EWallet	Paid	2026-12-20 15:15:00+07
8	9	600000.00	Cash	Paid	2026-11-23 16:15:00+07
9	11	600000.00	BankTransfer	Paid	2026-10-02 17:15:00+07
10	13	600000.00	Card	Paid	2026-09-05 09:15:00+07
11	15	1500000.00	EWallet	Paid	2026-08-08 10:15:00+07
12	17	600000.00	Cash	Paid	2026-07-11 11:15:00+07
13	19	600000.00	BankTransfer	Paid	2026-12-14 12:15:00+07
14	21	600000.00	Card	Paid	2026-11-17 13:15:00+07
15	23	1500000.00	EWallet	Paid	2026-10-20 14:15:00+07
16	25	600000.00	Cash	Paid	2026-09-23 15:15:00+07
17	27	600000.00	BankTransfer	Paid	2026-08-02 16:15:00+07
18	29	600000.00	Card	Paid	2026-07-05 17:15:00+07
19	31	1500000.00	EWallet	Paid	2026-12-08 09:15:00+07
20	33	600000.00	Cash	Paid	2026-11-11 10:15:00+07
21	35	600000.00	BankTransfer	Paid	2026-10-14 11:15:00+07
22	37	600000.00	Card	Paid	2026-09-17 12:15:00+07
23	39	1500000.00	EWallet	Paid	2026-08-20 13:15:00+07
24	41	600000.00	Cash	Paid	2026-07-23 14:15:00+07
25	43	600000.00	BankTransfer	Paid	2026-12-02 15:15:00+07
26	45	600000.00	Card	Paid	2026-11-05 16:15:00+07
27	47	1500000.00	EWallet	Paid	2026-10-08 17:15:00+07
28	49	600000.00	Cash	Paid	2026-09-11 09:15:00+07
29	51	600000.00	BankTransfer	Paid	2026-08-14 10:15:00+07
30	53	600000.00	Card	Paid	2026-07-17 11:15:00+07
31	55	1500000.00	EWallet	Paid	2026-12-20 12:15:00+07
32	57	600000.00	Cash	Paid	2026-11-23 13:15:00+07
33	8	8800000.00	BankTransfer	Paid	2026-10-02 14:15:00+07
34	10	4800000.00	Card	Paid	2026-09-05 15:15:00+07
35	12	4800000.00	EWallet	Paid	2026-08-08 16:15:00+07
36	14	4800000.00	Cash	Paid	2026-07-11 17:15:00+07
37	16	4800000.00	BankTransfer	Paid	2026-12-14 09:15:00+07
38	18	8800000.00	Card	Paid	2026-11-17 10:15:00+07
39	20	4800000.00	EWallet	Paid	2026-10-20 11:15:00+07
40	22	4800000.00	Cash	Paid	2026-09-23 12:15:00+07
41	24	4800000.00	BankTransfer	Paid	2026-08-02 13:15:00+07
42	26	4800000.00	Card	Paid	2026-07-05 14:15:00+07
43	28	8800000.00	EWallet	Paid	2026-12-08 15:15:00+07
44	30	4800000.00	Cash	Paid	2026-11-11 16:15:00+07
45	32	4800000.00	BankTransfer	Paid	2026-10-14 17:15:00+07
46	34	4800000.00	Card	Paid	2026-09-17 09:15:00+07
47	36	4800000.00	EWallet	Paid	2026-08-20 10:15:00+07
48	38	8800000.00	Cash	Paid	2026-07-23 11:15:00+07
49	40	4800000.00	BankTransfer	Paid	2026-12-02 12:15:00+07
50	42	4800000.00	Card	Paid	2026-11-05 13:15:00+07
51	44	4800000.00	EWallet	Paid	2026-10-08 14:15:00+07
52	46	4800000.00	Cash	Paid	2026-09-11 15:15:00+07
53	48	8800000.00	BankTransfer	Paid	2026-08-14 16:15:00+07
54	50	4800000.00	Card	Paid	2026-07-17 17:15:00+07
55	52	4800000.00	EWallet	Paid	2026-12-20 09:15:00+07
56	54	4800000.00	Cash	Paid	2026-11-23 10:15:00+07
57	56	4800000.00	BankTransfer	Paid	2026-10-02 11:15:00+07
58	58	8800000.00	Card	Paid	2026-09-05 12:15:00+07
\.


--
-- Data for Name: pt_bookings; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.pt_bookings (id, membership_id, pt_id, start_time, end_time, status, created_at) FROM stdin;
1	2	1	2026-12-22 08:00:00+07	2026-12-22 09:00:00+07	Confirmed	2026-12-21 19:47:12.931925+07
2	4	2	2026-12-22 16:00:00+07	2026-12-22 17:00:00+07	Confirmed	2026-12-21 19:47:12.931925+07
3	8	1	2026-12-23 09:00:00+07	2026-12-23 10:00:00+07	Confirmed	2026-12-21 19:47:12.931925+07
4	10	2	2026-12-23 10:00:00+07	2026-12-23 11:00:00+07	Confirmed	2026-12-21 19:47:12.931925+07
5	12	3	2026-12-23 15:00:00+07	2026-12-23 16:00:00+07	Confirmed	2026-12-21 19:47:12.931925+07
6	14	4	2026-12-24 10:00:00+07	2026-12-24 11:00:00+07	Confirmed	2026-12-21 19:47:12.931925+07
7	16	3	2026-12-24 16:00:00+07	2026-12-24 17:00:00+07	Confirmed	2026-12-21 19:47:12.931925+07
8	18	1	2026-12-25 09:00:00+07	2026-12-25 10:00:00+07	Confirmed	2026-12-21 19:47:12.931925+07
9	20	1	2026-12-15 14:00:00+07	2026-12-15 15:00:00+07	Completed	2026-12-21 19:47:12.931925+07
10	22	2	2026-12-16 15:00:00+07	2026-12-16 16:00:00+07	Completed	2026-12-21 19:47:12.931925+07
11	24	3	2026-12-17 14:00:00+07	2026-12-17 15:00:00+07	Completed	2026-12-21 19:47:12.931925+07
12	26	4	2026-12-18 15:00:00+07	2026-12-18 16:00:00+07	Completed	2026-12-21 19:47:12.931925+07
13	28	1	2026-12-19 14:00:00+07	2026-12-19 15:00:00+07	Completed	2026-12-21 19:47:12.931925+07
14	30	2	2026-12-20 16:00:00+07	2026-12-20 17:00:00+07	Completed	2026-12-21 19:47:12.931925+07
\.


--
-- Data for Name: pt_profiles; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.pt_profiles (id, user_id, specialty, experience_years, bio, is_active) FROM stdin;
1	2	Gym & Tăng cơ giảm mỡ	5	Chứng chỉ NASM, chuyên huấn luyện sức mạnh và hình thể.	t
2	3	Yoga & Pilates	4	Chuyên Yoga trị liệu cột sống và lớp học nhóm năng lượng.	t
3	4	Boxing & HIIT	6	Chuyên giảm mỡ cường độ cao và kỹ thuật đấm bốc căn bản.	t
4	5	Pilates & Zumba	3	Năng động, chuyên các lớp nhóm giải tỏa căng thẳng.	t
\.


--
-- Data for Name: users; Type: TABLE DATA; Schema: public; Owner: -
--

COPY public.users (id, full_name, email, password_hash, phone, role, created_at) FROM stdin;
1	Trần Văn Dũng	admin@gymutt.vn	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0901000001	Admin	2026-12-21 19:47:12.936+07
2	Nguyễn Minh Khôi	pt.khoi@gymutt.vn	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0901000002	PT	2026-12-21 19:47:12.941+07
3	Lê Thu Hà	pt.ha@gymutt.vn	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0901000003	PT	2026-12-21 19:47:12.943+07
4	Trần Hoàng Nam	pt.nam@gymutt.vn	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0901000004	PT	2026-12-21 19:47:12.944+07
5	Phạm Khánh Linh	pt.linh@gymutt.vn	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0901000005	PT	2026-12-21 19:47:12.945+07
6	Phạm Quốc Bảo	bao.member@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000001	Member	2026-12-21 19:47:12.954+07
7	Vũ Ngọc Anh	anh.member@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000002	Member	2026-12-21 19:47:12.954+07
8	Đỗ Gia Huy	huy.member@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000003	Member	2026-12-21 19:47:12.955+07
9	Hoàng Hải Yến	yen.member@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000004	Member	2026-12-21 19:47:12.955+07
10	Nguyễn Minh Tú	member5@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000005	Member	2026-12-21 19:47:12.956+07
11	Trần Gia Linh	member6@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000006	Member	2026-12-21 19:47:12.957+07
12	Lê Quang Huy	member7@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000007	Member	2026-12-21 19:47:12.958+07
13	Phạm Thảo Vy	member8@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000008	Member	2026-12-21 19:47:12.958+07
14	Hoàng Đức Anh	member9@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000009	Member	2026-12-21 19:47:12.959+07
15	Vũ Phương Nam	member10@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000010	Member	2026-12-21 19:47:12.959+07
16	Đặng Thúy Hằng	member11@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000011	Member	2026-12-21 19:47:12.96+07
17	Bùi Tuấn Kiệt	member12@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000012	Member	2026-12-21 19:47:12.961+07
18	Đỗ Lan Anh	member13@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000013	Member	2026-12-21 19:47:12.962+07
19	Hồ Minh Nhật	member14@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000014	Member	2026-12-21 19:47:12.963+07
20	Ngô Bảo Trâm	member15@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000015	Member	2026-12-21 19:47:12.963+07
21	Dương Khánh Duy	member16@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000016	Member	2026-12-21 19:47:12.964+07
22	Lý Ngọc Mai	member17@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000017	Member	2026-12-21 19:47:12.965+07
23	Trịnh Anh Quân	member18@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000018	Member	2026-12-21 19:47:12.965+07
24	Đinh Thu Trang	member19@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000019	Member	2026-12-21 19:47:12.966+07
25	Mai Việt Hoàng	member20@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000020	Member	2026-12-21 19:47:12.966+07
26	Phan Hà My	member21@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000021	Member	2026-12-21 19:47:12.967+07
27	Tạ Quốc Trung	member22@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000022	Member	2026-12-21 19:47:12.967+07
28	Võ Bảo Châu	member23@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000023	Member	2026-12-21 19:47:12.968+07
29	Cao Hải Đăng	member24@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000024	Member	2026-12-21 19:47:12.968+07
30	Lương Yến Nhi	member25@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000025	Member	2026-12-21 19:47:12.969+07
31	Đoàn Minh Khang	member26@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000026	Member	2026-12-21 19:47:12.969+07
32	Lưu Phương Thảo	member27@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000027	Member	2026-12-21 19:47:12.97+07
33	Nguyễn Đức Mạnh	member28@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000028	Member	2026-12-21 19:47:12.97+07
34	Trần Khánh An	member29@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000029	Member	2026-12-21 19:47:12.971+07
35	Bùi Gia Phúc	member30@gmail.com	$2b$10$6LMWeZjACDTRoyO7ekLBjOwl2kIGxJhjmSpDW.8uydiWKRbTpYoEe	0902000030	Member	2026-12-21 19:47:12.971+07
\.


--
-- Name: check_ins_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.check_ins_id_seq', 6, true);


--
-- Name: class_registrations_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.class_registrations_id_seq', 49, true);


--
-- Name: gym_classes_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.gym_classes_id_seq', 10, true);


--
-- Name: memberships_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.memberships_id_seq', 58, true);


--
-- Name: packages_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.packages_id_seq', 6, true);


--
-- Name: payments_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.payments_id_seq', 58, true);


--
-- Name: pt_bookings_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.pt_bookings_id_seq', 14, true);


--
-- Name: pt_profiles_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.pt_profiles_id_seq', 4, true);


--
-- Name: users_id_seq; Type: SEQUENCE SET; Schema: public; Owner: -
--

SELECT pg_catalog.setval('public.users_id_seq', 35, true);


--
-- Name: _prisma_migrations _prisma_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public._prisma_migrations
    ADD CONSTRAINT _prisma_migrations_pkey PRIMARY KEY (id);


--
-- Name: check_ins check_ins_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.check_ins
    ADD CONSTRAINT check_ins_pkey PRIMARY KEY (id);


--
-- Name: class_registrations class_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_registrations
    ADD CONSTRAINT class_registrations_pkey PRIMARY KEY (id);


--
-- Name: gym_classes gym_classes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gym_classes
    ADD CONSTRAINT gym_classes_pkey PRIMARY KEY (id);


--
-- Name: memberships memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_pkey PRIMARY KEY (id);


--
-- Name: gym_classes no_overlapping_instructor_classes; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gym_classes
    ADD CONSTRAINT no_overlapping_instructor_classes EXCLUDE USING gist (instructor_id WITH =, tstzrange(start_time, end_time, '[)'::text) WITH &&) WHERE (((status)::text = 'Scheduled'::text));


--
-- Name: pt_bookings no_overlapping_pt_bookings; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pt_bookings
    ADD CONSTRAINT no_overlapping_pt_bookings EXCLUDE USING gist (pt_id WITH =, tstzrange(start_time, end_time, '[)'::text) WITH &&) WHERE (((status)::text = ANY ((ARRAY['Pending'::character varying, 'Confirmed'::character varying])::text[])));


--
-- Name: packages packages_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.packages
    ADD CONSTRAINT packages_pkey PRIMARY KEY (id);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: pt_bookings pt_bookings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pt_bookings
    ADD CONSTRAINT pt_bookings_pkey PRIMARY KEY (id);


--
-- Name: pt_profiles pt_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pt_profiles
    ADD CONSTRAINT pt_profiles_pkey PRIMARY KEY (id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: check_ins_class_registration_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX check_ins_class_registration_id_key ON public.check_ins USING btree (class_registration_id);


--
-- Name: check_ins_pt_booking_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX check_ins_pt_booking_id_key ON public.check_ins USING btree (pt_booking_id);


--
-- Name: idx_class_registrations_class_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_class_registrations_class_status ON public.class_registrations USING btree (class_id, status);


--
-- Name: idx_gym_classes_start_time_scheduled; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_gym_classes_start_time_scheduled ON public.gym_classes USING btree (start_time) WHERE ((status)::text = 'Scheduled'::text);


--
-- Name: idx_memberships_user_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_memberships_user_status ON public.memberships USING btree (user_id, status);


--
-- Name: idx_payments_paid_at_paid; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_payments_paid_at_paid ON public.payments USING btree (paid_at) WHERE ((status)::text = 'Paid'::text);


--
-- Name: idx_pt_bookings_pt_time_active; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pt_bookings_pt_time_active ON public.pt_bookings USING btree (pt_id, start_time, end_time) WHERE ((status)::text = ANY ((ARRAY['Pending'::character varying, 'Confirmed'::character varying])::text[]));


--
-- Name: packages_name_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX packages_name_key ON public.packages USING btree (name);


--
-- Name: pt_profiles_user_id_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX pt_profiles_user_id_key ON public.pt_profiles USING btree (user_id);


--
-- Name: uq_class_membership; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_class_membership ON public.class_registrations USING btree (class_id, membership_id);


--
-- Name: users_email_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX users_email_key ON public.users USING btree (email);


--
-- Name: users_phone_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX users_phone_key ON public.users USING btree (phone);


--
-- Name: check_ins trg_after_check_in; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_after_check_in AFTER INSERT ON public.check_ins FOR EACH ROW EXECUTE FUNCTION public.fn_after_check_in();


--
-- Name: gym_classes trg_check_gym_class_cross_overlap; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_check_gym_class_cross_overlap BEFORE INSERT OR UPDATE OF instructor_id, start_time, end_time, status ON public.gym_classes FOR EACH ROW EXECUTE FUNCTION public.fn_check_gym_class_cross_overlap();


--
-- Name: pt_bookings trg_check_pt_booking_rules; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_check_pt_booking_rules BEFORE INSERT OR UPDATE OF pt_id, start_time, end_time, status, membership_id ON public.pt_bookings FOR EACH ROW EXECUTE FUNCTION public.fn_check_pt_booking_rules();


--
-- Name: memberships trg_init_membership_from_package; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_init_membership_from_package BEFORE INSERT ON public.memberships FOR EACH ROW EXECUTE FUNCTION public.fn_init_membership_from_package();


--
-- Name: pt_profiles trg_validate_pt_role; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_validate_pt_role BEFORE INSERT OR UPDATE OF user_id ON public.pt_profiles FOR EACH ROW EXECUTE FUNCTION public.fn_validate_pt_role();


--
-- Name: check_ins check_ins_class_registration_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.check_ins
    ADD CONSTRAINT check_ins_class_registration_id_fkey FOREIGN KEY (class_registration_id) REFERENCES public.class_registrations(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: check_ins check_ins_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.check_ins
    ADD CONSTRAINT check_ins_membership_id_fkey FOREIGN KEY (membership_id) REFERENCES public.memberships(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: check_ins check_ins_pt_booking_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.check_ins
    ADD CONSTRAINT check_ins_pt_booking_id_fkey FOREIGN KEY (pt_booking_id) REFERENCES public.pt_bookings(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: check_ins check_ins_verified_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.check_ins
    ADD CONSTRAINT check_ins_verified_by_fkey FOREIGN KEY (verified_by) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: class_registrations class_registrations_class_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_registrations
    ADD CONSTRAINT class_registrations_class_id_fkey FOREIGN KEY (class_id) REFERENCES public.gym_classes(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: class_registrations class_registrations_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.class_registrations
    ADD CONSTRAINT class_registrations_membership_id_fkey FOREIGN KEY (membership_id) REFERENCES public.memberships(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: gym_classes gym_classes_instructor_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gym_classes
    ADD CONSTRAINT gym_classes_instructor_id_fkey FOREIGN KEY (instructor_id) REFERENCES public.pt_profiles(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: memberships memberships_package_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_package_id_fkey FOREIGN KEY (package_id) REFERENCES public.packages(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: memberships memberships_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: payments payments_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_membership_id_fkey FOREIGN KEY (membership_id) REFERENCES public.memberships(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: pt_bookings pt_bookings_membership_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pt_bookings
    ADD CONSTRAINT pt_bookings_membership_id_fkey FOREIGN KEY (membership_id) REFERENCES public.memberships(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: pt_bookings pt_bookings_pt_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pt_bookings
    ADD CONSTRAINT pt_bookings_pt_id_fkey FOREIGN KEY (pt_id) REFERENCES public.pt_profiles(id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: pt_profiles pt_profiles_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pt_profiles
    ADD CONSTRAINT pt_profiles_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- PostgreSQL database dump complete
--

\unrestrict NeFmtqXlKRJ12EUgPucH6RQAYDZBvD8k6ghOopualvTf7SufB4YhwKDOIDPCUeX


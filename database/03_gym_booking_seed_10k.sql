-- ============================================================================
-- FILE 03: SCRIPT SINH DU LIEU LON (40.000+ BAN GHI GIA LAP) DE BENCHMARK INDEX
-- Yeu cau : Da chay xong file 01_gym_booking_init.sql tren gym_booking_db
-- Muc dich: Tao tap du lieu thuc te du lon de do hieu nang EXPLAIN ANALYZE
--           (Truoc & Sau khi danh Composite / Partial Index) dua vao bao cao.
-- ============================================================================

DO $$
DECLARE
    v_pkg_monthly_id    INT;
    v_pkg_session_id    INT;
    v_pkg_pt_id         INT;
    v_admin_id          INT;
    v_pt_ids            INT[];
    v_mem_user_ids      INT[];
    v_all_mem_ids       INT[];
    v_active_mon_ids    INT[];
    v_active_pt_mem_ids INT[];
    v_class_rec         RECORD;
    v_pt_cnt            INT;
    v_all_mem_cnt       INT;
    v_active_mon_cnt    INT;
    v_active_pt_cnt     INT;
    v_pt_id             INT;
    v_day               INT;
    v_slot_idx          INT;
    v_slots             TIME[] := ARRAY[
        TIME '09:00', TIME '10:00', TIME '14:00', TIME '15:00', TIME '16:00'
    ];
    v_start_ts          TIMESTAMPTZ;
    v_status            VARCHAR(20);
    v_mem_id            INT;
    v_class_counter     INT := 0;
    v_k                 INT;
    v_reg_status        VARCHAR(20);
    v_start_clock       TIMESTAMPTZ := clock_timestamp();
BEGIN
    -- Chong chay trung lap neu lo tay nhan F5 hai lan
    IF EXISTS (SELECT 1 FROM users WHERE email = 'seed_mem_1@gmail.com') THEN
        RAISE NOTICE 'Du lieu gia lap 10k+ da ton tai! Bo qua buoc seed.';
        RETURN;
    END IF;

    -- Lay ID cac goi tap va Admin tu file 01
    SELECT id INTO v_pkg_monthly_id FROM packages WHERE package_type = 'Monthly' AND is_active = TRUE LIMIT 1;
    SELECT id INTO v_pkg_session_id FROM packages WHERE package_type = 'Session' AND is_active = TRUE LIMIT 1;
    SELECT id INTO v_pkg_pt_id      FROM packages WHERE name = 'Gói PT 1-1 (12 Buổi)' AND is_active = TRUE LIMIT 1;
    SELECT id INTO v_admin_id       FROM users    WHERE role = 'Admin' LIMIT 1;

    IF v_pkg_monthly_id IS NULL OR v_pkg_session_id IS NULL OR v_pkg_pt_id IS NULL THEN
        RAISE EXCEPTION 'Chua tim thay du lieu packages. Hay chay file 01_gym_booking_init.sql truoc!';
    END IF;

    RAISE NOTICE '1/7. Dang tao them 48 PT va 2.000 Hoi vien...';

    -- 1A. Them 48 tai khoan PT (tong 50 PT tinh ca 2 PT tu file 01)
    INSERT INTO users (full_name, email, password_hash, phone, role, created_at)
    SELECT
        'HLV Chuyên Nghiệp #' || i,
        'seed_pt_' || i || '@gymutt.vn',
        '$2b$10$seedHashPT' || LPAD(i::TEXT, 4, '0'),
        '098' || LPAD(i::TEXT, 7, '0'),
        'PT',
        NOW() - ((i % 180) || ' days')::INTERVAL
    FROM generate_series(1, 48) AS s(i);

    -- Tao ho so PT cho cac tai khoan PT chua co ho so (Trigger fn_validate_pt_role se tu kiem tra)
    INSERT INTO pt_profiles (user_id, specialty, experience_years, bio, is_active)
    SELECT
        u.id,
        (ARRAY['Gym & Thể Hình', 'Yoga Trị Liệu', 'Zumba & Cardio', 'HIIT & Boxing', 'Pilates'])[1 + (u.id % 5)],
        1 + (u.id % 10),
        'Huấn luyện viên chứng chỉ quốc tế, kinh nghiệm thực chiến tại hệ thống phòng Gym.',
        TRUE
    FROM users u
    WHERE u.role = 'PT'
      AND NOT EXISTS (SELECT 1 FROM pt_profiles pp WHERE pp.user_id = u.id);

    -- 1B. Them 2.000 tai khoan Member
    INSERT INTO users (full_name, email, password_hash, phone, role, created_at)
    SELECT
        'Hội Viên #' || i,
        'seed_mem_' || i || '@gmail.com',
        '$2b$10$seedHashMem' || LPAD(i::TEXT, 5, '0'),
        '097' || LPAD(i::TEXT, 7, '0'),
        'Member',
        NOW() - ((i % 365) || ' days')::INTERVAL
    FROM generate_series(1, 2000) AS s(i);

    SELECT ARRAY_AGG(id ORDER BY id) INTO v_pt_ids FROM pt_profiles WHERE is_active = TRUE;
    SELECT ARRAY_AGG(id ORDER BY id) INTO v_mem_user_ids FROM users WHERE email LIKE 'seed_mem_%';
    v_pt_cnt := array_length(v_pt_ids, 1);

    RAISE NOTICE '2/7. Dang tao 5.000 the hoi vien (memberships)...';

    -- 2A. 2.000 the Monthly dang Active (start_date = hom nay - 5 -> end_date = hom nay + 25)
    INSERT INTO memberships (user_id, package_id, start_date, status, created_at)
    SELECT
        v_mem_user_ids[i],
        v_pkg_monthly_id,
        CURRENT_DATE - 5,
        'Active',
        NOW() - INTERVAL '5 days'
    FROM generate_series(1, 2000) AS s(i);

    -- 2B. 1.500 the PT 1-1 dang Active (start_date = hom nay -> end_date = hom nay + 60, 12 buoi)
    INSERT INTO memberships (user_id, package_id, start_date, status, created_at)
    SELECT
        v_mem_user_ids[i],
        v_pkg_pt_id,
        CURRENT_DATE,
        'Active',
        NOW() - INTERVAL '1 day'
    FROM generate_series(1, 1500) AS s(i);

    -- 2C. 1.500 the lich su da Expired / Cancelled (de test Partial/Composite Index loc trang thai)
    INSERT INTO memberships (user_id, package_id, start_date, status, created_at)
    SELECT
        v_mem_user_ids[1 + (i % 2000)],
        CASE WHEN i % 3 = 0 THEN v_pkg_pt_id WHEN i % 3 = 1 THEN v_pkg_monthly_id ELSE v_pkg_session_id END,
        CURRENT_DATE - (70 + (i % 240)),
        CASE WHEN i % 5 = 0 THEN 'Cancelled' ELSE 'Expired' END,
        NOW() - ((70 + (i % 240)) || ' days')::INTERVAL
    FROM generate_series(1, 1500) AS s(i);

    SELECT ARRAY_AGG(id ORDER BY id) INTO v_all_mem_ids FROM memberships;
    SELECT ARRAY_AGG(id ORDER BY id) INTO v_active_mon_ids
        FROM memberships WHERE status = 'Active' AND package_id = v_pkg_monthly_id;
    SELECT ARRAY_AGG(id ORDER BY id) INTO v_active_pt_mem_ids
        FROM memberships WHERE status = 'Active' AND package_id = v_pkg_pt_id;

    v_all_mem_cnt    := array_length(v_all_mem_ids, 1);
    v_active_mon_cnt := array_length(v_active_mon_ids, 1);
    v_active_pt_cnt  := array_length(v_active_pt_mem_ids, 1);

    RAISE NOTICE '3/7. Dang tao 12.000 giao dich thanh toan (payments) trong 12 thang...';

    -- 3. 12.000 payments (35% Pending/Failed/Refunded, 65% Paid -> rat ro hieu qua Partial Index)
    INSERT INTO payments (membership_id, amount, payment_method, status, paid_at)
    SELECT
        v_all_mem_ids[1 + (i % v_all_mem_cnt)],
        (ARRAY[250000.00, 450000.00, 600000.00, 1500000.00, 4800000.00])[1 + (i % 5)],
        (ARRAY['BankTransfer', 'Card', 'EWallet', 'Cash'])[1 + (i % 4)],
        CASE
            WHEN i % 20 < 13 THEN 'Paid'      -- 65%
            WHEN i % 20 < 16 THEN 'Pending'   -- 15%
            WHEN i % 20 < 18 THEN 'Failed'    -- 10%
            ELSE 'Refunded'                   -- 10%
        END,
        NOW() - ((i % 365) || ' days')::INTERVAL - ((i % 24) || ' hours')::INTERVAL
    FROM generate_series(1, 12000) AS s(i);

    RAISE NOTICE '4/7. Dang tao 2.000 lop hoc nhom (gym_classes)...';

    -- 4. 2.000 gym_classes: 50 PT x 40 ngay (30 ngay qua khu Completed + 10 ngay tuong lai Scheduled)
    -- Xep co dinh khung 07:00-08:00, bo qua ngay 0 va +1 de khong dung du lieu mau file 01
    INSERT INTO gym_classes (class_name, instructor_id, max_capacity, start_time, end_time, status)
    SELECT
        (ARRAY['Yoga Sáng Năng Lượng', 'HIIT Đốt Mỡ', 'Zumba Fitness', 'Pilates Cốt Lõi', 'Aerobic Nhóm'])[1 + ((p_idx + d + 100) % 5)]
            || ' #' || p_idx,
        v_pt_ids[p_idx],
        20,
        ((CURRENT_DATE + d) + TIME '07:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
        ((CURRENT_DATE + d) + TIME '08:00') AT TIME ZONE 'Asia/Ho_Chi_Minh',
        CASE
            WHEN d < 0 THEN 'Completed'
            WHEN (p_idx + d) % 10 = 0 THEN 'Cancelled'
            ELSE 'Scheduled'
        END
    FROM generate_series(1, v_pt_cnt) AS p_idx
    CROSS JOIN (
        SELECT g AS d FROM generate_series(-30, -1) AS g
        UNION ALL
        SELECT g AS d FROM generate_series(2, 11) AS g
    ) AS days;

    RAISE NOTICE '5/7. Dang tao 12.000 luot dang ky lop nhom (class_registrations)...';

    -- 5. Moi lop gan 6 the hoi vien khac nhau -> 2.000 x 6 = 12.000 ban ghi
    FOR v_class_rec IN
        SELECT id, status, start_time FROM gym_classes WHERE id > 2 ORDER BY id
    LOOP
        v_class_counter := v_class_counter + 1;
        FOR v_k IN 1..6 LOOP
            v_mem_id := v_active_mon_ids[1 + ((v_class_counter * 7 + v_k) % v_active_mon_cnt)];
            IF v_class_rec.status = 'Completed' THEN
                v_reg_status := CASE WHEN v_k = 6 THEN 'Cancelled' ELSE 'Attended' END;
            ELSIF v_class_rec.status = 'Cancelled' THEN
                v_reg_status := 'Cancelled';
            ELSE
                v_reg_status := CASE WHEN v_k = 6 THEN 'Cancelled' ELSE 'Confirmed' END;
            END IF;

            INSERT INTO class_registrations (class_id, membership_id, status, registered_at)
            VALUES (v_class_rec.id, v_mem_id, v_reg_status, v_class_rec.start_time - INTERVAL '2 days')
            ON CONFLICT (class_id, membership_id) DO NOTHING;
        END LOOP;
    END LOOP;

    RAISE NOTICE '6/7. Dang tao 12.500 lich dat PT 1-1 (pt_bookings)...';

    -- 6. 12.500 pt_bookings: 50 PT x 50 ngay x 5 khung gio (09h, 10h, 14h, 15h, 16h)
    -- Khong bao gio trung gio voi gym_classes (07h-08h) va tranh ngay -1, 0, +1
    -- 80% la du lieu qua khu (Completed/Cancelled), 20% tuong lai (Confirmed/Pending)
    -- -> Chung minh suc manh cua Partial Index WHERE status IN ('Pending', 'Confirmed')!
    FOR v_day IN -41..-2 LOOP
        FOREACH v_pt_id IN ARRAY v_pt_ids LOOP
            FOR v_slot_idx IN 1..5 LOOP
                v_start_ts := ((CURRENT_DATE + v_day) + v_slots[v_slot_idx]) AT TIME ZONE 'Asia/Ho_Chi_Minh';
                v_status   := CASE WHEN (v_pt_id + v_slot_idx + v_day) % 5 = 0 THEN 'Cancelled' ELSE 'Completed' END;
                v_mem_id   := v_active_pt_mem_ids[1 + (ABS(v_pt_id * 31 + v_day * 7 + v_slot_idx) % v_active_pt_cnt)];

                INSERT INTO pt_bookings (membership_id, pt_id, start_time, end_time, status, created_at)
                VALUES (v_mem_id, v_pt_id, v_start_ts, v_start_ts + INTERVAL '1 hour', v_status, v_start_ts - INTERVAL '3 days');
            END LOOP;
        END LOOP;
    END LOOP;

    FOR v_day IN 2..11 LOOP
        FOREACH v_pt_id IN ARRAY v_pt_ids LOOP
            FOR v_slot_idx IN 1..5 LOOP
                v_start_ts := ((CURRENT_DATE + v_day) + v_slots[v_slot_idx]) AT TIME ZONE 'Asia/Ho_Chi_Minh';
                v_status   := CASE WHEN (v_pt_id + v_slot_idx) % 10 = 0 THEN 'Pending' ELSE 'Confirmed' END;
                v_mem_id   := v_active_pt_mem_ids[1 + (ABS(v_pt_id * 17 + v_day * 13 + v_slot_idx) % v_active_pt_cnt)];

                INSERT INTO pt_bookings (membership_id, pt_id, start_time, end_time, status, created_at)
                VALUES (v_mem_id, v_pt_id, v_start_ts, v_start_ts + INTERVAL '1 hour', v_status, NOW() - INTERVAL '1 day');
            END LOOP;
        END LOOP;
    END LOOP;

    RAISE NOTICE '7/7. Dang tao 2.000 luot diem danh (check_ins)...';

    -- 7. 2.000 check_ins tap tu do bang the Monthly Active (sessions_left IS NULL)
    INSERT INTO check_ins (membership_id, verified_by, check_in_time, check_out_time)
    SELECT
        v_active_mon_ids[1 + (i % v_active_mon_cnt)],
        v_admin_id,
        NOW() - ((1 + (i % 96)) || ' hours')::INTERVAL,
        NOW() - ((1 + (i % 96)) || ' hours')::INTERVAL + INTERVAL '75 minutes'
    FROM generate_series(1, 2000) AS s(i);

    RAISE NOTICE 'HOAN TAT SEED DU LIEU LON trong %!', (clock_timestamp() - v_start_clock);
END $$;

-- Cap nhat thong ke cho Query Planner cua PostgreSQL (RAT QUAN TRONG truoc khi benchmark!)
ANALYZE;

-- Kiem tra tong so ban ghi cua ca 9 bang sau khi seed
SELECT 'users'               AS table_name, COUNT(*) AS row_count FROM users
UNION ALL SELECT 'pt_profiles',         COUNT(*) FROM pt_profiles
UNION ALL SELECT 'packages',            COUNT(*) FROM packages
UNION ALL SELECT 'memberships',         COUNT(*) FROM memberships
UNION ALL SELECT 'payments',            COUNT(*) FROM payments
UNION ALL SELECT 'gym_classes',         COUNT(*) FROM gym_classes
UNION ALL SELECT 'class_registrations', COUNT(*) FROM class_registrations
UNION ALL SELECT 'pt_bookings',         COUNT(*) FROM pt_bookings
UNION ALL SELECT 'check_ins',           COUNT(*) FROM check_ins
ORDER BY row_count DESC;

import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const shouldReset = process.argv.includes("--reset");

async function main() {
  if (shouldReset) {
    console.log("[Seed] Đang xóa sạch dữ liệu cũ (--reset)...");
    await prisma.$executeRawUnsafe(`
      TRUNCATE TABLE
        check_ins,
        pt_bookings,
        class_registrations,
        gym_classes,
        payments,
        memberships,
        packages,
        pt_profiles,
        users
      RESTART IDENTITY CASCADE;
    `);
  } else {
    const existingAdmin = await prisma.user.findUnique({
      where: { email: "admin@gymutt.vn" },
    });

    if (existingAdmin) {
      console.log(
        "[Seed] Dữ liệu mẫu đã tồn tại (admin@gymutt.vn). Dùng `npm run seed:reset` nếu muốn làm mới toàn bộ."
      );
      return;
    }
  }

  const defaultPassword = "Password123!";
  const passwordHash = await bcrypt.hash(defaultPassword, 10);

  const summary = await prisma.$transaction(
    async (tx) => {
      // 1. Tạo 1 Admin + 4 PT
      const admin = await tx.user.create({
        data: {
          fullName: "Trần Văn Dũng",
          email: "admin@gymutt.vn",
          passwordHash,
          phone: "0901000001",
          role: "Admin",
        },
      });
      const ptKhoiUser = await tx.user.create({
        data: {
          fullName: "Nguyễn Minh Khôi",
          email: "pt.khoi@gymutt.vn",
          passwordHash,
          phone: "0901000002",
          role: "PT",
        },
      });
      const ptHaUser = await tx.user.create({
        data: {
          fullName: "Lê Thu Hà",
          email: "pt.ha@gymutt.vn",
          passwordHash,
          phone: "0901000003",
          role: "PT",
        },
      });
      const ptNamUser = await tx.user.create({
        data: {
          fullName: "Trần Hoàng Nam",
          email: "pt.nam@gymutt.vn",
          passwordHash,
          phone: "0901000004",
          role: "PT",
        },
      });
      const ptLinhUser = await tx.user.create({
        data: {
          fullName: "Phạm Khánh Linh",
          email: "pt.linh@gymutt.vn",
          passwordHash,
          phone: "0901000005",
          role: "PT",
        },
      });

      // 2. Tạo 4 hồ sơ PT (kích hoạt Trigger trg_validate_pt_role)
      const ptKhoi = await tx.ptProfile.create({
        data: {
          userId: ptKhoiUser.id,
          specialty: "Gym & Tăng cơ giảm mỡ",
          experienceYears: 5,
          bio: "Chứng chỉ NASM, chuyên huấn luyện sức mạnh và hình thể.",
        },
      });
      const ptHa = await tx.ptProfile.create({
        data: {
          userId: ptHaUser.id,
          specialty: "Yoga & Pilates",
          experienceYears: 4,
          bio: "Chuyên Yoga trị liệu cột sống và lớp học nhóm năng lượng.",
        },
      });
      const ptNam = await tx.ptProfile.create({
        data: {
          userId: ptNamUser.id,
          specialty: "Boxing & HIIT",
          experienceYears: 6,
          bio: "Chuyên giảm mỡ cường độ cao và kỹ thuật đấm bốc căn bản.",
        },
      });
      const ptLinh = await tx.ptProfile.create({
        data: {
          userId: ptLinhUser.id,
          specialty: "Pilates & Zumba",
          experienceYears: 3,
          bio: "Năng động, chuyên các lớp nhóm giải tỏa căng thẳng.",
        },
      });

      // 3. Tạo 30 Members (4 tài khoản gốc + member5 -> member30)
      const bao = await tx.user.create({
        data: {
          fullName: "Phạm Quốc Bảo",
          email: "bao.member@gmail.com",
          passwordHash,
          phone: "0902000001",
          role: "Member",
        },
      });
      const anh = await tx.user.create({
        data: {
          fullName: "Vũ Ngọc Anh",
          email: "anh.member@gmail.com",
          passwordHash,
          phone: "0902000002",
          role: "Member",
        },
      });
      const huy = await tx.user.create({
        data: {
          fullName: "Đỗ Gia Huy",
          email: "huy.member@gmail.com",
          passwordHash,
          phone: "0902000003",
          role: "Member",
        },
      });
      const yen = await tx.user.create({
        data: {
          fullName: "Hoàng Hải Yến",
          email: "yen.member@gmail.com",
          passwordHash,
          phone: "0902000004",
          role: "Member",
        },
      });

      const extraNames = [
        "Nguyễn Minh Tú",
        "Trần Gia Linh",
        "Lê Quang Huy",
        "Phạm Thảo Vy",
        "Hoàng Đức Anh",
        "Vũ Phương Nam",
        "Đặng Thúy Hằng",
        "Bùi Tuấn Kiệt",
        "Đỗ Lan Anh",
        "Hồ Minh Nhật",
        "Ngô Bảo Trâm",
        "Dương Khánh Duy",
        "Lý Ngọc Mai",
        "Trịnh Anh Quân",
        "Đinh Thu Trang",
        "Mai Việt Hoàng",
        "Phan Hà My",
        "Tạ Quốc Trung",
        "Võ Bảo Châu",
        "Cao Hải Đăng",
        "Lương Yến Nhi",
        "Đoàn Minh Khang",
        "Lưu Phương Thảo",
        "Nguyễn Đức Mạnh",
        "Trần Khánh An",
        "Bùi Gia Phúc",
      ];

      const extraMembers: Array<{ id: number; email: string }> = [];
      for (let i = 0; i < extraNames.length; i++) {
        const num = i + 5;
        const created = await tx.user.create({
          data: {
            fullName: extraNames[i],
            email: `member${num}@gmail.com`,
            passwordHash,
            phone: `090200${String(num).padStart(4, "0")}`,
            role: "Member",
          },
          select: { id: true, email: true },
        });
        extraMembers.push(created);
      }

      // 4. Tạo 6 gói tập
      const pkgMonthly = await tx.package.create({
        data: {
          name: "Gym Tự Do 1 Tháng",
          packageType: "Monthly",
          durationDays: 30,
          totalSessions: null,
          price: 600000,
        },
      });
      const pkgSession2 = await tx.package.create({
        data: {
          name: "Gói Tập Nhóm 2 Buổi Test",
          packageType: "Session",
          durationDays: 15,
          totalSessions: 2,
          price: 250000,
        },
      });
      const pkgPt12 = await tx.package.create({
        data: {
          name: "Gói PT 1-1 (12 Buổi)",
          packageType: "PT_1on1",
          durationDays: 60,
          totalSessions: 12,
          price: 4800000,
        },
      });
      const pkgPt1 = await tx.package.create({
        data: {
          name: "Gói PT 1-1 (1 Buổi Test)",
          packageType: "PT_1on1",
          durationDays: 30,
          totalSessions: 1,
          price: 450000,
        },
      });
      const pkgMonthly3 = await tx.package.create({
        data: {
          name: "Gym Tự Do 3 Tháng",
          packageType: "Monthly",
          durationDays: 90,
          totalSessions: null,
          price: 1500000,
        },
      });
      const pkgPt24 = await tx.package.create({
        data: {
          name: "Gói PT 1-1 (24 Buổi)",
          packageType: "PT_1on1",
          durationDays: 120,
          totalSessions: 24,
          price: 8800000,
        },
      });

      // 5. Tạo thẻ hội viên qua Raw SQL KHÔNG truyền end_date & sessions_left
      // để Trigger trg_init_membership_from_package tự tính toán
      const insertMembership = async (
        userId: number,
        packageId: number,
        daysOffset: number,
        status: string
      ) => {
        const rows = await tx.$queryRaw<Array<{ id: number }>>`
          INSERT INTO memberships (user_id, package_id, start_date, status)
          VALUES (${userId}::INT, ${packageId}::INT, (CURRENT_DATE + ${daysOffset}::INT), ${status})
          RETURNING id
        `;
        return rows[0].id;
      };

      const memBaoMonthlyId = await insertMembership(bao.id, pkgMonthly.id, 0, "Active");
      const memBaoPtId = await insertMembership(bao.id, pkgPt12.id, 0, "Active");
      const memAnhSessionId = await insertMembership(anh.id, pkgSession2.id, 0, "Active");
      const memHuyPt1Id = await insertMembership(huy.id, pkgPt1.id, 0, "Active");
      const memHuyMonthlyId = await insertMembership(huy.id, pkgMonthly.id, 0, "Active");
      const memYenExpiredId = await insertMembership(yen.id, pkgMonthly.id, -40, "Expired");

      const extraMonthlyIds: number[] = [];
      const extraPtIds: number[] = [];
      for (const m of extraMembers) {
        const monId = await insertMembership(m.id, pkgMonthly.id, -5, "Active");
        const ptId = await insertMembership(m.id, pkgPt12.id, -10, "Active");
        extraMonthlyIds.push(monId);
        extraPtIds.push(ptId);
      }

      // 6. Tạo 60 giao dịch thanh toán rải đều 6 tháng gần nhất (biểu đồ doanh thu đẹp)
      const now = new Date();
      const paymentMethods = ["BankTransfer", "Card", "EWallet", "Cash"];
      const allPaidMembershipRefs = [
        { id: memBaoMonthlyId, amount: 600000 },
        { id: memBaoPtId, amount: 4800000 },
        { id: memAnhSessionId, amount: 250000 },
        { id: memHuyPt1Id, amount: 450000 },
        { id: memHuyMonthlyId, amount: 600000 },
        { id: memYenExpiredId, amount: 600000 },
        ...extraMonthlyIds.map((id, idx) => ({
          id,
          amount: idx % 4 === 0 ? Number(pkgMonthly3.price) : 600000,
        })),
        ...extraPtIds.map((id, idx) => ({
          id,
          amount: idx % 5 === 0 ? Number(pkgPt24.price) : 4800000,
        })),
      ];

      const paymentData = allPaidMembershipRefs.slice(0, 58).map((ref, idx) => {
        const monthsAgo = idx % 6;
        const dayOfMonth = Math.min(2 + (idx * 3) % 24, monthsAgo === 0 ? Math.max(1, now.getDate() - 1) : 25);
        const paidAt = new Date(
          now.getFullYear(),
          now.getMonth() - monthsAgo,
          dayOfMonth,
          9 + (idx % 9),
          15,
          0
        );
        return {
          membershipId: ref.id,
          amount: ref.amount,
          paymentMethod: paymentMethods[idx % paymentMethods.length],
          status: "Paid",
          paidAt,
        };
      });

      await tx.payment.createMany({ data: paymentData });

      // 7. Tạo 12 lớp học nhóm (4 lớp quá khứ Completed + 6 lớp sắp tới Scheduled + 2 lớp trực tiếp trong khung NOW())
      const insertClass = async (
        name: string,
        instructorId: number,
        maxCapacity: number,
        dayOffset: number,
        startHour: string,
        endHour: string,
        status: string
      ) => {
        const rows = await tx.$queryRaw<Array<{ id: number }>>`
          INSERT INTO gym_classes (class_name, instructor_id, max_capacity, start_time, end_time, status)
          VALUES (
            ${name},
            ${instructorId}::INT,
            ${maxCapacity}::INT,
            ((CURRENT_DATE + ${dayOffset}::INT) + ${startHour}::TIME) AT TIME ZONE 'Asia/Ho_Chi_Minh',
            ((CURRENT_DATE + ${dayOffset}::INT) + ${endHour}::TIME) AT TIME ZONE 'Asia/Ho_Chi_Minh',
            ${status}
          )
          RETURNING id
        `;
        return rows[0].id;
      };

      const insertRelativeClass = async (
        name: string,
        instructorId: number,
        maxCapacity: number,
        startOffsetMinutes: number,
        endOffsetMinutes: number
      ) => {
        const rows = await tx.$queryRaw<Array<{ id: number }>>`
          INSERT INTO gym_classes (class_name, instructor_id, max_capacity, start_time, end_time, status)
          VALUES (
            ${name},
            ${instructorId}::INT,
            ${maxCapacity}::INT,
            NOW() + (${startOffsetMinutes}::INT * INTERVAL '1 minute'),
            NOW() + (${endOffsetMinutes}::INT * INTERVAL '1 minute'),
            'Scheduled'
          )
          RETURNING id
        `;
        return rows[0].id;
      };

      const classLiveHiitId = await insertRelativeClass(
        "HIIT Đốt Mỡ Trực Tiếp (Đang mở điểm danh)",
        ptKhoi.id,
        10,
        2,
        92
      );
      const classLiveYogaId = await insertRelativeClass(
        "Yoga Phục Hồi Trực Tiếp (Đang mở điểm danh)",
        ptHa.id,
        8,
        5,
        95
      );

      const classHiitId = await insertClass("HIIT Đốt Mỡ Sáng", ptKhoi.id, 10, 1, "07:00", "08:00", "Scheduled");
      const classYogaId = await insertClass("Yoga Thư Giãn Tối", ptHa.id, 2, 1, "18:00", "19:00", "Scheduled");
      const classBoxingId = await insertClass("Boxing Cardio Chiều", ptNam.id, 8, 2, "17:00", "18:00", "Scheduled");
      const classZumbaId = await insertClass("Zumba Năng Lượng Tối", ptLinh.id, 12, 2, "19:00", "20:00", "Scheduled");
      const classPilatesId = await insertClass("Pilates Cột Sống Sáng", ptLinh.id, 6, 3, "08:00", "09:00", "Scheduled");
      const classHiitFullId = await insertClass("HIIT Toàn Thân", ptKhoi.id, 10, 4, "17:30", "18:30", "Scheduled");

      const pastYogaId = await insertClass("Yoga Sáng Cơ Bản", ptHa.id, 8, -5, "07:00", "08:00", "Completed");
      const pastGymId = await insertClass("Gym Sức Mạnh Nhóm", ptKhoi.id, 10, -4, "18:00", "19:00", "Completed");
      const pastBoxingId = await insertClass("Boxing Cơ Bản", ptNam.id, 8, -3, "17:00", "18:00", "Completed");
      const pastZumbaId = await insertClass("Zumba Cuối Tuần", ptLinh.id, 12, -2, "09:00", "10:00", "Completed");

      // Đăng ký lớp Scheduled qua fn_register_gym_class (lớp Yoga ngày mai chừa đúng 1/2 chỗ!)
      const registerClass = async (classId: number, membershipId: number) => {
        await tx.$executeRaw`SELECT fn_register_gym_class(${classId}::INT, ${membershipId}::INT)`;
      };

      // 2 lớp đang mở điểm danh trong khung NOW()
      await registerClass(classLiveHiitId, memBaoMonthlyId);
      await registerClass(classLiveHiitId, memAnhSessionId); // còn 1 buổi sau check-in seed -> test trừ về 0!
      await registerClass(classLiveYogaId, memHuyMonthlyId);
      await registerClass(classLiveYogaId, extraMonthlyIds[3]);

      await registerClass(classHiitId, memBaoMonthlyId);
      await registerClass(classHiitId, extraMonthlyIds[0]);
      await registerClass(classHiitId, extraMonthlyIds[1]);

      await registerClass(classYogaId, memAnhSessionId); // 1/2 chỗ cuối cùng!

      for (let i = 0; i < 4; i++) {
        await registerClass(classBoxingId, extraMonthlyIds[i]);
      }
      for (let i = 0; i < 6; i++) {
        await registerClass(classZumbaId, extraMonthlyIds[i + 2]);
      }
      for (let i = 0; i < 5; i++) {
        await registerClass(classPilatesId, extraMonthlyIds[i + 4]); // 5/6 chỗ!
      }
      for (let i = 0; i < 3; i++) {
        await registerClass(classHiitFullId, extraMonthlyIds[i + 8]);
      }

      // Đăng ký lịch sử Attended cho các lớp Completed
      const pastRegSpecs = [
        { classId: pastYogaId, count: 5 },
        { classId: pastGymId, count: 7 },
        { classId: pastBoxingId, count: 6 },
        { classId: pastZumbaId, count: 9 },
      ];
      for (const spec of pastRegSpecs) {
        for (let i = 0; i < spec.count; i++) {
          await tx.classRegistration.create({
            data: {
              classId: spec.classId,
              membershipId: extraMonthlyIds[i],
              status: "Attended",
            },
          });
        }
      }

      // 8. Tạo 16 lịch PT 1-1 (6 quá khứ Completed + 8 sắp tới Confirmed + 2 trực tiếp trong khung NOW(), không trùng gym_classes)
      const insertPtBooking = async (
        membershipId: number,
        ptId: number,
        dayOffset: number,
        startHour: string,
        endHour: string,
        status: string
      ) => {
        const rows = await tx.$queryRaw<Array<{ id: number }>>`
          INSERT INTO pt_bookings (membership_id, pt_id, start_time, end_time, status)
          VALUES (
            ${membershipId}::INT,
            ${ptId}::INT,
            ((CURRENT_DATE + ${dayOffset}::INT) + ${startHour}::TIME) AT TIME ZONE 'Asia/Ho_Chi_Minh',
            ((CURRENT_DATE + ${dayOffset}::INT) + ${endHour}::TIME) AT TIME ZONE 'Asia/Ho_Chi_Minh',
            ${status}
          )
          RETURNING id::INT
        `;
        return rows[0].id;
      };

      const insertRelativePtBooking = async (
        membershipId: number,
        ptId: number,
        startOffsetMinutes: number,
        endOffsetMinutes: number
      ) => {
        await tx.$executeRaw`
          INSERT INTO pt_bookings (membership_id, pt_id, start_time, end_time, status)
          VALUES (
            ${membershipId}::INT,
            ${ptId}::INT,
            NOW() + (${startOffsetMinutes}::INT * INTERVAL '1 minute'),
            NOW() + (${endOffsetMinutes}::INT * INTERVAL '1 minute'),
            'Confirmed'
          )
        `;
      };

      // 2 buổi PT 1-1 đang mở điểm danh trong khung NOW() (giao cho PT Nam & PT Linh để không trùng lớp trực tiếp của PT Khôi & PT Hà)
      await insertRelativePtBooking(extraPtIds[13], ptNam.id, 5, 75);
      await insertRelativePtBooking(extraPtIds[12], ptLinh.id, 15, 85);

      // Upcoming Confirmed (PT Khôi liền kề HIIT 07:00-08:00 -> PT 08:00-09:00)
      await insertPtBooking(memBaoPtId, ptKhoi.id, 1, "08:00", "09:00", "Confirmed");
      await insertPtBooking(memHuyPt1Id, ptHa.id, 1, "16:00", "17:00", "Confirmed");
      await insertPtBooking(extraPtIds[0], ptKhoi.id, 2, "09:00", "10:00", "Confirmed");
      await insertPtBooking(extraPtIds[1], ptHa.id, 2, "10:00", "11:00", "Confirmed");
      await insertPtBooking(extraPtIds[2], ptNam.id, 2, "15:00", "16:00", "Confirmed");
      await insertPtBooking(extraPtIds[3], ptLinh.id, 3, "10:00", "11:00", "Confirmed");
      await insertPtBooking(extraPtIds[4], ptNam.id, 3, "16:00", "17:00", "Confirmed");
      await insertPtBooking(extraPtIds[5], ptKhoi.id, 4, "09:00", "10:00", "Confirmed");

      // Past Completed (tạo Confirmed rồi insert check_ins để Trigger trg_after_check_in chuyển Completed & lưu lịch sử điểm danh thật)
      const pastPtSpecs = [
        { memId: extraPtIds[6], ptId: ptKhoi.id, ptUserId: ptKhoiUser.id, day: -6, start: "14:00", end: "15:00" },
        { memId: extraPtIds[7], ptId: ptHa.id, ptUserId: ptHaUser.id, day: -5, start: "15:00", end: "16:00" },
        { memId: extraPtIds[8], ptId: ptNam.id, ptUserId: ptNamUser.id, day: -4, start: "14:00", end: "15:00" },
        { memId: extraPtIds[9], ptId: ptLinh.id, ptUserId: ptLinhUser.id, day: -3, start: "15:00", end: "16:00" },
        { memId: extraPtIds[10], ptId: ptKhoi.id, ptUserId: ptKhoiUser.id, day: -2, start: "14:00", end: "15:00" },
        { memId: extraPtIds[11], ptId: ptHa.id, ptUserId: ptHaUser.id, day: -1, start: "16:00", end: "17:00" },
      ];
      for (const spec of pastPtSpecs) {
        const bookingId = await insertPtBooking(
          spec.memId,
          spec.ptId,
          spec.day,
          spec.start,
          spec.end,
          "Confirmed"
        );
        await tx.$executeRaw`
          INSERT INTO check_ins (membership_id, pt_booking_id, verified_by, check_in_time, check_out_time)
          VALUES (
            ${spec.memId}::INT,
            ${bookingId}::INT,
            ${spec.ptUserId}::INT,
            ((CURRENT_DATE + ${spec.day}::INT) + ${spec.start}::TIME) AT TIME ZONE 'Asia/Ho_Chi_Minh',
            ((CURRENT_DATE + ${spec.day}::INT) + ${spec.end}::TIME) AT TIME ZONE 'Asia/Ho_Chi_Minh'
          )
        `;
      }

      // 9. Tạo 6 lượt check-in tập tự do do Admin xác nhận (tổng 12 lượt check-in gồm 6 lượt PT 1-1 quá khứ)
      await tx.$executeRaw`
        INSERT INTO check_ins (membership_id, verified_by, check_in_time, check_out_time)
        VALUES (${memAnhSessionId}::INT, ${admin.id}::INT, NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour')
      `;
      await tx.$executeRaw`
        INSERT INTO check_ins (membership_id, verified_by, check_in_time, check_out_time)
        VALUES
          (${memBaoMonthlyId}::INT, ${admin.id}::INT, NOW() - INTERVAL '4 hours', NOW() - INTERVAL '3 hours'),
          (${memHuyMonthlyId}::INT, ${admin.id}::INT, NOW() - INTERVAL '3 hours', NOW() - INTERVAL '2 hours'),
          (${extraMonthlyIds[0]}::INT, ${admin.id}::INT, NOW() - INTERVAL '2 hours', NOW() - INTERVAL '1 hour'),
          (${extraMonthlyIds[1]}::INT, ${admin.id}::INT, NOW() - INTERVAL '45 minutes', NULL),
          (${extraMonthlyIds[2]}::INT, ${admin.id}::INT, NOW() - INTERVAL '20 minutes', NULL)
      `;

      return {
        adminEmail: admin.email,
        pts: 4,
        members: 30,
        packages: 6,
        payments: paymentData.length,
        classes: 12,
        ptBookings: 16,
        checkIns: 12,
        yogaClassId: classYogaId,
      };
    },
    { timeout: 30000 }
  );

  console.log("[Seed] Khởi tạo dữ liệu mẫu demo cuối kỳ thành công!", summary);
  console.table([
    { role: "Admin", email: "admin@gymutt.vn", password: defaultPassword },
    { role: "PT", email: "pt.khoi@gymutt.vn", password: defaultPassword },
    { role: "PT", email: "pt.ha@gymutt.vn", password: defaultPassword },
    { role: "PT", email: "pt.nam@gymutt.vn", password: defaultPassword },
    { role: "PT", email: "pt.linh@gymutt.vn", password: defaultPassword },
    { role: "Member", email: "bao.member@gmail.com", password: defaultPassword },
    { role: "Member", email: "anh.member@gmail.com", password: defaultPassword },
    { role: "Member", email: "huy.member@gmail.com", password: defaultPassword },
    { role: "Member", email: "yen.member@gmail.com", password: defaultPassword },
    {
      role: "Member",
      email: "member5@gmail.com .. member30@gmail.com",
      password: defaultPassword,
    },
  ]);
}

main()
  .catch((err) => {
    console.error("[Seed Error]", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

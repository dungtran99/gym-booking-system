import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { AuthUser } from "../../middlewares/auth.middleware";
import { AppError } from "../../utils/app-error";
import { syncExpiredSchedulesAndNoShows } from "../../utils/schedule-sync";

export const listCheckInsQuerySchema = z.object({
  activeOnly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  membershipId: z.coerce.number().int().positive().optional(),
});

const optionalNullableInt = z.preprocess(
  (v) => (v === "" || v === undefined || v === null ? null : Number(v)),
  z.number().int().positive().nullable()
);

// Khong chan (ptBookingId && classRegistrationId) o Zod de PostgreSQL
// chk_checkin_exclusive_source (23514) va Trigger trg_after_check_in (P0001) xu ly truc tiep
export const createCheckInSchema = z.object({
  membershipId: z.coerce.number().int().positive(),
  ptBookingId: optionalNullableInt,
  classRegistrationId: optionalNullableInt,
});

export type ListCheckInsQuery = z.infer<typeof listCheckInsQuerySchema>;
export type CreateCheckInInput = z.infer<typeof createCheckInSchema>;

const CHECK_IN_EARLY_WINDOW_MINUTES = 30;

export type CheckInWindowStatus = "too_early" | "open" | "expired";

function getCheckInWindowStatus(
  startTime: Date,
  endTime: Date,
  now: Date = new Date()
): CheckInWindowStatus {
  const openFrom = new Date(
    startTime.getTime() - CHECK_IN_EARLY_WINDOW_MINUTES * 60 * 1000
  );
  if (now < openFrom) return "too_early";
  if (now > endTime) return "expired";
  return "open";
}

export async function listCheckIns(
  user: AuthUser,
  query: ListCheckInsQuery
) {
  const where: Prisma.CheckInWhereInput = {};

  if (user.role === "Member") {
    where.membership = { userId: user.userId };
  } else if (user.role === "PT") {
    where.OR = [
      { ptBooking: { pt: { userId: user.userId } } },
      {
        classRegistration: {
          gymClass: { instructor: { userId: user.userId } },
        },
      },
    ];
  }
  if (query.activeOnly) {
    where.checkOutTime = null;
  }
  if (query.membershipId) {
    where.membershipId = query.membershipId;
  }

  return prisma.checkIn.findMany({
    where,
    orderBy: { checkInTime: "desc" },
    include: {
      membership: {
        select: {
          id: true,
          status: true,
          sessionsLeft: true,
          user: {
            select: { id: true, fullName: true, email: true, phone: true },
          },
          package: {
            select: { id: true, name: true, packageType: true },
          },
        },
      },
      ptBooking: {
        select: {
          id: true,
          startTime: true,
          endTime: true,
          status: true,
          pt: {
            select: {
              id: true,
              user: { select: { id: true, fullName: true } },
            },
          },
        },
      },
      classRegistration: {
        select: {
          id: true,
          status: true,
          gymClass: {
            select: {
              id: true,
              className: true,
              startTime: true,
              endTime: true,
            },
          },
        },
      },
      verifier: {
        select: { id: true, fullName: true, role: true },
      },
    },
  });
}

interface ActiveMembershipOptionRow {
  membership_id: number;
  user_id: number;
  member_name: string;
  package_name: string;
  package_type: string;
  end_date: Date;
  sessions_left: number | null;
  effective_status: string;
}

export async function getEligibleCheckInOptions(user: AuthUser) {
  await syncExpiredSchedulesAndNoShows();
  const now = new Date();

  const [activeMembershipRows, confirmedPtBookings, confirmedClassRegistrations] =
    await Promise.all([
      user.role === "Admin"
        ? prisma.$queryRaw<ActiveMembershipOptionRow[]>`
            SELECT
              membership_id::INT,
              user_id::INT,
              member_name,
              package_name,
              package_type,
              end_date,
              sessions_left::INT,
              effective_status
            FROM v_memberships_effective_status
            WHERE effective_status = 'Active'
              AND package_type <> 'PT_1on1'
              AND start_date <= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE
            ORDER BY member_name ASC, membership_id ASC
          `
        : Promise.resolve([] as ActiveMembershipOptionRow[]),
      prisma.ptBooking.findMany({
        where: {
          status: "Confirmed",
          checkIn: null,
          endTime: { gte: now },
          ...(user.role === "PT" ? { pt: { userId: user.userId } } : {}),
        },
        orderBy: { startTime: "asc" },
        include: {
          pt: {
            select: {
              id: true,
              user: { select: { id: true, fullName: true } },
            },
          },
          membership: {
            select: {
              id: true,
              sessionsLeft: true,
              user: { select: { id: true, fullName: true } },
              package: { select: { id: true, name: true } },
            },
          },
        },
      }),
      prisma.classRegistration.findMany({
        where: {
          status: "Confirmed",
          checkIn: null,
          gymClass: {
            status: "Scheduled",
            endTime: { gte: now },
            ...(user.role === "PT"
              ? { instructor: { userId: user.userId } }
              : {}),
          },
        },
        orderBy: { gymClass: { startTime: "asc" } },
        include: {
          gymClass: {
            select: {
              id: true,
              className: true,
              startTime: true,
              endTime: true,
              instructor: {
                select: {
                  user: { select: { id: true, fullName: true } },
                },
              },
            },
          },
          membership: {
            select: {
              id: true,
              sessionsLeft: true,
              user: { select: { id: true, fullName: true } },
              package: { select: { id: true, name: true } },
            },
          },
        },
      }),
    ]);

  const ptOptions = confirmedPtBookings
    .map((b) => {
      const windowStatus = getCheckInWindowStatus(b.startTime, b.endTime, now);
      return {
        ...b,
        windowStatus,
        canCheckIn: windowStatus === "open",
      };
    })
    .sort((a, b) => {
      if (a.canCheckIn !== b.canCheckIn) return a.canCheckIn ? -1 : 1;
      return a.startTime.getTime() - b.startTime.getTime();
    });

  const classOptions = confirmedClassRegistrations
    .map((r) => {
      const windowStatus = getCheckInWindowStatus(
        r.gymClass.startTime,
        r.gymClass.endTime,
        now
      );
      return {
        ...r,
        windowStatus,
        canCheckIn: windowStatus === "open",
      };
    })
    .sort((a, b) => {
      if (a.canCheckIn !== b.canCheckIn) return a.canCheckIn ? -1 : 1;
      return a.gymClass.startTime.getTime() - b.gymClass.startTime.getTime();
    });

  return {
    activeMemberships: activeMembershipRows.map((m) => ({
      membershipId: m.membership_id,
      userId: m.user_id,
      memberName: m.member_name,
      packageName: m.package_name,
      packageType: m.package_type,
      endDate: m.end_date,
      sessionsLeft: m.sessions_left,
      effectiveStatus: m.effective_status,
    })),
    confirmedPtBookings: ptOptions,
    confirmedClassRegistrations: classOptions,
  };
}

export async function createCheckIn(
  user: AuthUser,
  input: CreateCheckInInput
) {
  const hasPt = input.ptBookingId !== null;
  const hasClass = input.classRegistrationId !== null;

  // Case A: Tập tự do
  if (!hasPt && !hasClass) {
    if (user.role !== "Admin") {
      throw new AppError(
        403,
        "Chỉ Quản trị viên / Lễ tân mới có quyền điểm danh Tập tự do.",
        "FORBIDDEN_FREE_CHECKIN"
      );
    }

    const membership = await prisma.membership.findUnique({
      where: { id: input.membershipId },
      select: {
        startDate: true,
        package: { select: { packageType: true } },
      },
    });

    if (membership?.package.packageType === "PT_1on1") {
      throw new AppError(
        400,
        "Thẻ gói PT 1-1 không dùng cho Tập tự do. Vui lòng điểm danh theo lịch PT 1-1.",
        "INVALID_FREE_CHECKIN_PACKAGE"
      );
    }

    if (membership) {
      const checkStart = await prisma.$queryRaw<
        Array<{ not_started: boolean }>
      >`
        SELECT (start_date > (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE) AS not_started
        FROM memberships
        WHERE id = ${input.membershipId}::INT
      `;
      if (checkStart[0]?.not_started) {
        throw new AppError(
          400,
          "Thẻ hội viên này chưa tới ngày bắt đầu hiệu lực.",
          "MEMBERSHIP_NOT_STARTED"
        );
      }
    }
  } else if (hasPt && !hasClass) {
    // Case B: Buổi PT 1-1
    const ptBooking = await prisma.ptBooking.findUnique({
      where: { id: input.ptBookingId! },
      select: {
        id: true,
        status: true,
        startTime: true,
        endTime: true,
        pt: { select: { userId: true } },
      },
    });

    if (ptBooking) {
      if (user.role === "PT" && ptBooking.pt.userId !== user.userId) {
        throw new AppError(
          403,
          "Bạn chỉ được điểm danh cho các buổi PT 1-1 do chính mình phụ trách.",
          "FORBIDDEN_PT_BOOKING_CHECKIN"
        );
      }

      if (ptBooking.status === "Confirmed") {
        const windowStatus = getCheckInWindowStatus(
          ptBooking.startTime,
          ptBooking.endTime
        );
        if (windowStatus === "too_early") {
          throw new AppError(
            400,
            `Chưa tới giờ điểm danh buổi PT #${ptBooking.id}. Chỉ mở điểm danh trước giờ bắt đầu tối đa ${CHECK_IN_EARLY_WINDOW_MINUTES} phút.`,
            "CHECKIN_TOO_EARLY"
          );
        }
        if (windowStatus === "expired") {
          throw new AppError(
            400,
            `Buổi PT #${ptBooking.id} đã kết thúc, không thể điểm danh.`,
            "CHECKIN_WINDOW_EXPIRED"
          );
        }
      }
    }
  } else if (!hasPt && hasClass) {
    // Case C: Lớp học nhóm
    const reg = await prisma.classRegistration.findUnique({
      where: { id: input.classRegistrationId! },
      select: {
        id: true,
        status: true,
        gymClass: {
          select: {
            id: true,
            className: true,
            status: true,
            startTime: true,
            endTime: true,
            instructor: { select: { userId: true } },
          },
        },
      },
    });

    if (reg) {
      if (
        user.role === "PT" &&
        reg.gymClass.instructor.userId !== user.userId
      ) {
        throw new AppError(
          403,
          "Bạn chỉ được điểm danh cho lớp học nhóm do chính mình giảng dạy.",
          "FORBIDDEN_CLASS_CHECKIN"
        );
      }

      if (reg.gymClass.status === "Completed") {
        throw new AppError(
          400,
          `Lớp "${reg.gymClass.className}" đã hoàn thành, không thể điểm danh.`,
          "CLASS_ALREADY_COMPLETED"
        );
      }

      if (reg.status === "Confirmed" && reg.gymClass.status === "Scheduled") {
        const windowStatus = getCheckInWindowStatus(
          reg.gymClass.startTime,
          reg.gymClass.endTime
        );
        if (windowStatus === "too_early") {
          throw new AppError(
            400,
            `Chưa tới giờ điểm danh lớp "${reg.gymClass.className}". Chỉ mở điểm danh trước giờ bắt đầu tối đa ${CHECK_IN_EARLY_WINDOW_MINUTES} phút.`,
            "CHECKIN_TOO_EARLY"
          );
        }
        if (windowStatus === "expired") {
          throw new AppError(
            400,
            `Lớp "${reg.gymClass.className}" đã quá giờ kết thúc, không thể điểm danh.`,
            "CHECKIN_WINDOW_EXPIRED"
          );
        }
      }
    }
  }
  // Case D (hasPt && hasClass): để PostgreSQL chk_checkin_exclusive_source (23514) xử lý trực tiếp

  // Dung Raw SQL INSERT de Trigger trg_after_check_in (P0001),
  // chk_checkin_exclusive_source (23514) va UNIQUE (23505) tra loi truc tiep
  const inserted = await prisma.$queryRaw<
    Array<{
      id: number;
      membership_id: number;
      pt_booking_id: number | null;
      class_registration_id: number | null;
      verified_by: number | null;
      check_in_time: Date;
      check_out_time: Date | null;
    }>
  >`
    INSERT INTO check_ins (membership_id, pt_booking_id, class_registration_id, verified_by)
    VALUES (
      ${input.membershipId}::INT,
      ${input.ptBookingId}::INT,
      ${input.classRegistrationId}::INT,
      ${user.userId}::INT
    )
    RETURNING id, membership_id, pt_booking_id, class_registration_id, verified_by, check_in_time, check_out_time
  `;

  const row = inserted[0];
  const updatedMembership = await prisma.membership.findUnique({
    where: { id: input.membershipId },
    select: { id: true, status: true, sessionsLeft: true },
  });

  return {
    checkIn: {
      id: row.id,
      membershipId: row.membership_id,
      ptBookingId: row.pt_booking_id,
      classRegistrationId: row.class_registration_id,
      verifiedBy: row.verified_by,
      checkInTime: row.check_in_time,
      checkOutTime: row.check_out_time,
    },
    updatedMembership,
  };
}

export async function checkOut(user: AuthUser, checkInId: number) {
  const existing = await prisma.checkIn.findUnique({
    where: { id: checkInId },
    select: {
      id: true,
      checkOutTime: true,
      ptBooking: {
        select: { pt: { select: { userId: true } } },
      },
      classRegistration: {
        select: {
          gymClass: {
            select: { instructor: { select: { userId: true } } },
          },
        },
      },
    },
  });

  if (!existing) {
    throw new AppError(404, "Không tìm thấy lượt điểm danh.", "CHECK_IN_NOT_FOUND");
  }

  if (user.role === "PT") {
    const ownsPtBooking = existing.ptBooking?.pt.userId === user.userId;
    const ownsGymClass =
      existing.classRegistration?.gymClass.instructor.userId === user.userId;

    if (!ownsPtBooking && !ownsGymClass) {
      throw new AppError(
        403,
        "Bạn chỉ được Check-out cho lượt điểm danh thuộc buổi PT hoặc lớp do chính mình phụ trách.",
        "FORBIDDEN_CHECKOUT"
      );
    }
  }

  if (existing.checkOutTime !== null) {
    throw new AppError(
      400,
      "Lượt điểm danh này đã check-out trước đó.",
      "ALREADY_CHECKED_OUT"
    );
  }

  const updated = await prisma.$queryRaw<
    Array<{
      id: number;
      membership_id: number;
      check_in_time: Date;
      check_out_time: Date | null;
    }>
  >`
    UPDATE check_ins
    SET check_out_time = NOW()
    WHERE id = ${checkInId}::INT
    RETURNING id, membership_id, check_in_time, check_out_time
  `;

  const row = updated[0];
  return {
    id: row.id,
    membershipId: row.membership_id,
    checkInTime: row.check_in_time,
    checkOutTime: row.check_out_time,
  };
}

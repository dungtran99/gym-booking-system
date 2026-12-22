import { prisma } from "../config/prisma";

export interface ScheduleSyncSummary {
  completedClasses: number;
  settledNoShowClassRegistrations: number;
  settledNoShowPtBookings: number;
}

/**
 * Tự động đồng bộ lịch quá giờ & trừ 1 buổi đối với các ca đặt chỗ nhưng vắng mặt (no-show):
 * 1) Lớp học nhóm đã qua end_time (Scheduled -> Completed): trừ 1 buổi cho học viên Confirmed
 *    chưa check-in (nếu dùng gói có giới hạn buổi; về 0 tự chuyển Expired).
 * 2) Lịch PT 1-1 đã qua end_time (Pending/Confirmed -> Completed mà không có check_ins):
 *    trừ 1 buổi của thẻ PT 1-1 (về 0 tự chuyển Expired).
 *
 * Tất cả chạy trong 1 transaction và dùng FOR UPDATE SKIP LOCKED nên đảm bảo
 * idempotent 100% — KHÔNG BAO GIỜ trừ buổi trùng lặp.
 */
export async function syncExpiredSchedulesAndNoShows(): Promise<ScheduleSyncSummary> {
  return prisma.$transaction(async (tx) => {
    let settledNoShowClassRegistrations = 0;
    let settledNoShowPtBookings = 0;

    // 1. Chốt các lớp học nhóm đã qua end_time & trừ buổi học viên vắng mặt
    const endedClasses = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT id::INT
      FROM gym_classes
      WHERE status = 'Scheduled'
        AND end_time < NOW()
      FOR UPDATE SKIP LOCKED
    `;

    if (endedClasses.length > 0) {
      const classIds = endedClasses.map((c) => c.id);

      const absentMemberships = await tx.$queryRaw<
        Array<{ reg_id: number; membership_id: number }>
      >`
        SELECT cr.id::INT AS reg_id, cr.membership_id::INT AS membership_id
        FROM class_registrations cr
        WHERE cr.class_id = ANY(${classIds}::INT[])
          AND cr.status = 'Confirmed'
          AND NOT EXISTS (
            SELECT 1 FROM check_ins ci WHERE ci.class_registration_id = cr.id
          )
        ORDER BY cr.membership_id ASC, cr.id ASC
      `;

      for (const row of absentMemberships) {
        const deducted = await tx.$queryRaw<Array<{ id: number }>>`
          UPDATE memberships
          SET sessions_left = sessions_left - 1,
              status = CASE
                WHEN status = 'Active' AND sessions_left - 1 <= 0 THEN 'Expired'
                ELSE status
              END
          WHERE id = ${row.membership_id}::INT
            AND sessions_left IS NOT NULL
            AND sessions_left > 0
          RETURNING id::INT
        `;
        if (deducted.length > 0) {
          settledNoShowClassRegistrations += 1;
        }
      }

      await tx.$executeRaw`
        UPDATE gym_classes
        SET status = 'Completed'
        WHERE id = ANY(${classIds}::INT[])
      `;
    }

    // 2. Chốt các lịch PT 1-1 quá giờ không check-in & trừ buổi thẻ PT 1-1
    const expiredPtBookings = await tx.$queryRaw<
      Array<{ id: number; membership_id: number }>
    >`
      SELECT pb.id::INT AS id, pb.membership_id::INT AS membership_id
      FROM pt_bookings pb
      WHERE pb.status IN ('Pending', 'Confirmed')
        AND pb.end_time < NOW()
        AND NOT EXISTS (
          SELECT 1 FROM check_ins ci WHERE ci.pt_booking_id = pb.id
        )
      ORDER BY pb.membership_id ASC, pb.id ASC
      FOR UPDATE OF pb SKIP LOCKED
    `;

    if (expiredPtBookings.length > 0) {
      const bookingIds = expiredPtBookings.map((b) => b.id);

      for (const row of expiredPtBookings) {
        const deducted = await tx.$queryRaw<Array<{ id: number }>>`
          UPDATE memberships
          SET sessions_left = sessions_left - 1,
              status = CASE
                WHEN status = 'Active' AND sessions_left - 1 <= 0 THEN 'Expired'
                ELSE status
              END
          WHERE id = ${row.membership_id}::INT
            AND sessions_left IS NOT NULL
            AND sessions_left > 0
          RETURNING id::INT
        `;
        if (deducted.length > 0) {
          settledNoShowPtBookings += 1;
        }
      }

      await tx.$executeRaw`
        UPDATE pt_bookings
        SET status = 'Completed'
        WHERE id = ANY(${bookingIds}::INT[])
      `;
    }

    return {
      completedClasses: endedClasses.length,
      settledNoShowClassRegistrations,
      settledNoShowPtBookings,
    };
  });
}

import { prisma } from "../../config/prisma";
import { syncExpiredGymClasses } from "../gym-classes/gym-classes.service";

interface CountRow {
  count: number;
}

interface SumRow {
  total: number;
}

interface MonthlyRevenueRow {
  revenue_month: string;
  payment_method: string;
  total_transactions: number;
  total_revenue: number;
}

interface TopPtRow {
  pt_id: number;
  pt_name: string;
  specialty: string;
  experience_years: number;
  total_1on1_sessions: number;
  total_group_classes: number;
  total_teaching_sessions: number;
}

interface ClassFillRateRow {
  class_id: number;
  class_name: string;
  instructor_name: string;
  start_time: Date;
  end_time: Date;
  status: string;
  max_capacity: number;
  enrolled_count: number;
  remaining_slots: number;
  fill_rate_percent: number;
}

export async function getOverview() {
  await syncExpiredGymClasses();
  const [
    memberRows,
    ptRows,
    activeMemRows,
    revenueRows,
    upcomingClassRows,
    todayCheckInRows,
  ] = await Promise.all([
    prisma.$queryRaw<CountRow[]>`
      SELECT COUNT(*)::INT AS count FROM users WHERE role = 'Member'
    `,
    prisma.$queryRaw<CountRow[]>`
      SELECT COUNT(*)::INT AS count FROM pt_profiles WHERE is_active = TRUE
    `,
    prisma.$queryRaw<CountRow[]>`
      SELECT COUNT(*)::INT AS count FROM v_memberships_effective_status WHERE effective_status = 'Active'
    `,
    prisma.$queryRaw<SumRow[]>`
      SELECT COALESCE(SUM(amount), 0)::FLOAT AS total FROM payments WHERE status = 'Paid'
    `,
    prisma.$queryRaw<CountRow[]>`
      SELECT COUNT(*)::INT AS count FROM gym_classes WHERE status = 'Scheduled' AND start_time >= NOW()
    `,
    prisma.$queryRaw<CountRow[]>`
      SELECT COUNT(*)::INT AS count
      FROM check_ins
      WHERE (check_in_time AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE = (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE
    `,
  ]);

  return {
    totalMembers: memberRows[0].count,
    totalActivePts: ptRows[0].count,
    activeMemberships: activeMemRows[0].count,
    totalRevenue: revenueRows[0].total,
    upcomingClasses: upcomingClassRows[0].count,
    todayCheckIns: todayCheckInRows[0].count,
  };
}

export async function getMonthlyRevenue() {
  const rows = await prisma.$queryRaw<MonthlyRevenueRow[]>`
    SELECT
      revenue_month,
      payment_method,
      total_transactions::INT,
      total_revenue::FLOAT
    FROM v_monthly_revenue
  `;

  const monthMap = new Map<
    string,
    { month: string; totalRevenue: number; totalTransactions: number }
  >();
  const methodMap = new Map<
    string,
    { paymentMethod: string; totalRevenue: number; totalTransactions: number }
  >();

  for (const row of rows) {
    const m = monthMap.get(row.revenue_month) ?? {
      month: row.revenue_month,
      totalRevenue: 0,
      totalTransactions: 0,
    };
    m.totalRevenue += row.total_revenue;
    m.totalTransactions += row.total_transactions;
    monthMap.set(row.revenue_month, m);

    const pm = methodMap.get(row.payment_method) ?? {
      paymentMethod: row.payment_method,
      totalRevenue: 0,
      totalTransactions: 0,
    };
    pm.totalRevenue += row.total_revenue;
    pm.totalTransactions += row.total_transactions;
    methodMap.set(row.payment_method, pm);
  }

  return {
    details: rows.map((row) => ({
      revenueMonth: row.revenue_month,
      paymentMethod: row.payment_method,
      totalTransactions: row.total_transactions,
      totalRevenue: row.total_revenue,
    })),
    byMonth: Array.from(monthMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month)
    ),
    byMethod: Array.from(methodMap.values()).sort(
      (a, b) => b.totalRevenue - a.totalRevenue
    ),
  };
}

export async function getTopPts() {
  await syncExpiredGymClasses();
  const rows = await prisma.$queryRaw<TopPtRow[]>`
    SELECT
      pt_id::INT,
      pt_name,
      specialty,
      experience_years::INT,
      total_1on1_sessions::INT,
      total_group_classes::INT,
      total_teaching_sessions::INT
    FROM v_top_pts
  `;

  return rows.map((row) => ({
    ptId: row.pt_id,
    ptName: row.pt_name,
    specialty: row.specialty,
    experienceYears: row.experience_years,
    total1on1Sessions: row.total_1on1_sessions,
    totalGroupClasses: row.total_group_classes,
    totalTeachingSessions: row.total_teaching_sessions,
  }));
}

export async function getClassFillRate() {
  await syncExpiredGymClasses();
  const rows = await prisma.$queryRaw<ClassFillRateRow[]>`
    SELECT
      class_id::INT,
      class_name,
      instructor_name,
      start_time,
      end_time,
      status,
      max_capacity::INT,
      enrolled_count::INT,
      remaining_slots::INT,
      fill_rate_percent::FLOAT
    FROM v_class_fill_rate
  `;

  return rows.map((row) => ({
    classId: row.class_id,
    className: row.class_name,
    instructorName: row.instructor_name,
    startTime: row.start_time,
    endTime: row.end_time,
    status: row.status,
    maxCapacity: row.max_capacity,
    enrolledCount: row.enrolled_count,
    remainingSlots: row.remaining_slots,
    fillRatePercent: row.fill_rate_percent,
  }));
}

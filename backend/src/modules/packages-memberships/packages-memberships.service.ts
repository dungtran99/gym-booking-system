import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { AuthUser } from "../../middlewares/auth.middleware";
import { AppError } from "../../utils/app-error";
import { syncExpiredSchedulesAndNoShows } from "../../utils/schedule-sync";

export type PackageType = "Monthly" | "Session" | "PT_1on1";

export const listPackagesQuerySchema = z.object({
  includeInactive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

export const createPackageSchema = z.object({
  name: z.string().trim().min(2, "Tên gói phải có ít nhất 2 ký tự.").max(100),
  packageType: z.enum(["Monthly", "Session", "PT_1on1"]),
  durationDays: z.coerce
    .number()
    .int()
    .positive("Thời hạn gói phải lớn hơn 0 ngày."),
  totalSessions: z.preprocess(
    (v) => (v === "" || v === undefined || v === null ? null : Number(v)),
    z.number().int().nullable()
  ),
  price: z.coerce.number().min(0, "Giá gói không được âm."),
  isActive: z.boolean().optional().default(true),
});

export const updatePackageSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  packageType: z.enum(["Monthly", "Session", "PT_1on1"]).optional(),
  durationDays: z.coerce.number().int().positive().optional(),
  totalSessions: z
    .preprocess(
      (v) => (v === "" || v === null ? null : v === undefined ? undefined : Number(v)),
      z.number().int().nullable().optional()
    ),
  price: z.coerce.number().min(0).optional(),
  isActive: z.boolean().optional(),
});

export const purchaseMembershipSchema = z.object({
  packageId: z.coerce.number().int().positive(),
  paymentMethod: z.enum(["Cash", "BankTransfer", "Card", "EWallet"]),
  userId: z.coerce.number().int().positive().optional(),
  startDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày bắt đầu phải theo định dạng YYYY-MM-DD.")
    .optional(),
});

export const listMembershipsQuerySchema = z.object({
  userId: z.coerce.number().int().positive().optional(),
  activeOnly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  packageType: z.enum(["Monthly", "Session", "PT_1on1"]).optional(),
});

export type CreatePackageInput = z.infer<typeof createPackageSchema>;
export type UpdatePackageInput = z.infer<typeof updatePackageSchema>;
export type PurchaseMembershipInput = z.infer<typeof purchaseMembershipSchema>;
export type ListMembershipsQuery = z.infer<typeof listMembershipsQuerySchema>;

interface PackageRow {
  id: number;
  name: string;
  package_type: string;
  duration_days: number;
  total_sessions: number | null;
  price: number;
  is_active: boolean;
}

function mapPackageRow(row: PackageRow) {
  return {
    id: row.id,
    name: row.name,
    packageType: row.package_type as PackageType,
    durationDays: row.duration_days,
    totalSessions: row.total_sessions,
    price: row.price,
    isActive: row.is_active,
  };
}

export async function listPackages(includeInactive = false) {
  const packages = await prisma.package.findMany({
    where: includeInactive ? undefined : { isActive: true },
    orderBy: [{ isActive: "desc" }, { price: "asc" }, { id: "asc" }],
  });

  return packages.map((pkg) => ({
    id: pkg.id,
    name: pkg.name,
    packageType: pkg.packageType as PackageType,
    durationDays: pkg.durationDays,
    totalSessions: pkg.totalSessions,
    price: Number(pkg.price),
    isActive: pkg.isActive,
  }));
}

export async function createPackage(input: CreatePackageInput) {
  // Dung Raw SQL de rang buoc chk_packages_sessions_by_type (23514) va UNIQUE name (23505)
  // tra loi truc tiep tu PostgreSQL qua error.middleware.ts
  const rows = await prisma.$queryRaw<PackageRow[]>`
    INSERT INTO packages (name, package_type, duration_days, total_sessions, price, is_active)
    VALUES (
      ${input.name},
      ${input.packageType},
      ${input.durationDays}::INT,
      ${input.totalSessions}::INT,
      ${input.price}::NUMERIC(12, 2),
      ${input.isActive}::BOOLEAN
    )
    RETURNING id, name, package_type, duration_days, total_sessions, price::FLOAT AS price, is_active
  `;

  return mapPackageRow(rows[0]);
}

export async function updatePackage(id: number, input: UpdatePackageInput) {
  const existing = await prisma.package.findUnique({ where: { id } });
  if (!existing) {
    throw new AppError(404, "Không tìm thấy gói tập.", "PACKAGE_NOT_FOUND");
  }

  const nextName = input.name ?? existing.name;
  const nextType = input.packageType ?? existing.packageType;
  const nextDurationDays = input.durationDays ?? existing.durationDays;
  const nextTotalSessions =
    input.totalSessions !== undefined
      ? input.totalSessions
      : existing.totalSessions;
  const nextPrice =
    input.price !== undefined ? input.price : Number(existing.price);
  const nextIsActive = input.isActive ?? existing.isActive;

  const rows = await prisma.$queryRaw<PackageRow[]>`
    UPDATE packages
    SET
      name = ${nextName},
      package_type = ${nextType},
      duration_days = ${nextDurationDays}::INT,
      total_sessions = ${nextTotalSessions}::INT,
      price = ${nextPrice}::NUMERIC(12, 2),
      is_active = ${nextIsActive}::BOOLEAN
    WHERE id = ${id}::INT
    RETURNING id, name, package_type, duration_days, total_sessions, price::FLOAT AS price, is_active
  `;

  return mapPackageRow(rows[0]);
}

export async function purchaseMembership(
  user: AuthUser,
  input: PurchaseMembershipInput
) {
  const targetUserId =
    user.role === "Admin" && input.userId ? input.userId : user.userId;

  const isAdminPurchase = user.role === "Admin";
  const initialMembershipStatus = isAdminPurchase ? "Active" : "Pending";
  const initialPaymentStatus = isAdminPurchase ? "Paid" : "Pending";

  return prisma.$transaction(async (tx) => {
    // Khóa dòng user để tuần tự hóa các đơn mua đồng thời của cùng 1 hội viên
    await tx.$queryRaw`
      SELECT id FROM users WHERE id = ${targetUserId}::INT FOR UPDATE
    `;

    const pkgRows = await tx.$queryRaw<PackageRow[]>`
      SELECT id, name, package_type, duration_days, total_sessions, price::FLOAT AS price, is_active
      FROM packages
      WHERE id = ${input.packageId}::INT
    `;

    if (pkgRows.length === 0) {
      throw new AppError(404, "Không tìm thấy gói tập.", "PACKAGE_NOT_FOUND");
    }

    const pkg = pkgRows[0];
    if (!pkg.is_active) {
      throw new AppError(
        400,
        "Gói tập này hiện đã ngừng bán.",
        "PACKAGE_INACTIVE"
      );
    }

    if (user.role === "Admin" && input.userId) {
      const targetUser = await tx.user.findUnique({
        where: { id: targetUserId },
        select: { id: true },
      });
      if (!targetUser) {
        throw new AppError(
          404,
          "Không tìm thấy hội viên cần mua hộ thẻ.",
          "USER_NOT_FOUND"
        );
      }
    }

    // Kiểm tra ngày hiện tại theo múi giờ Việt Nam để chặn ngày quá khứ
    const todayRows = await tx.$queryRaw<Array<{ today: string }>>`
      SELECT TO_CHAR((NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE, 'YYYY-MM-DD') AS today
    `;
    const todayIso = todayRows[0].today;

    if (input.startDate && input.startDate < todayIso) {
      throw new AppError(
        400,
        "Ngày bắt đầu hiệu lực không được nằm trong quá khứ.",
        "PAST_START_DATE"
      );
    }

    // Nối thời gian cho gói Monthly nếu hội viên đã có thẻ Monthly Active/Pending còn hạn
    let chainedFromEndDate: string | null = null;
    if (pkg.package_type === "Monthly") {
      const latestRows = await tx.$queryRaw<
        Array<{ latest_end_date: string | null }>
      >`
        SELECT TO_CHAR(MAX(m.end_date), 'YYYY-MM-DD') AS latest_end_date
        FROM memberships m
        JOIN packages p ON p.id = m.package_id
        WHERE m.user_id = ${targetUserId}::INT
          AND p.package_type = 'Monthly'
          AND m.status IN ('Active', 'Pending')
          AND m.end_date >= (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE
      `;
      chainedFromEndDate = latestRows[0]?.latest_end_date ?? null;
    }

    // KHONG truyen end_date va sessions_left de Trigger trg_init_membership_from_package tu tinh!
    const memRows = chainedFromEndDate
      ? await tx.$queryRaw<
          Array<{
            id: number;
            user_id: number;
            package_id: number;
            start_date: Date;
            end_date: Date;
            sessions_left: number | null;
            status: string;
            created_at: Date;
          }>
        >`
          INSERT INTO memberships (user_id, package_id, start_date, status)
          VALUES (
            ${targetUserId}::INT,
            ${input.packageId}::INT,
            GREATEST(
              COALESCE(${input.startDate ?? null}::DATE, (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE),
              (${chainedFromEndDate}::DATE + 1)
            ),
            ${initialMembershipStatus}
          )
          RETURNING id, user_id, package_id, start_date, end_date, sessions_left, status, created_at
        `
      : await tx.$queryRaw<
          Array<{
            id: number;
            user_id: number;
            package_id: number;
            start_date: Date;
            end_date: Date;
            sessions_left: number | null;
            status: string;
            created_at: Date;
          }>
        >`
          INSERT INTO memberships (user_id, package_id, start_date, status)
          VALUES (
            ${targetUserId}::INT,
            ${input.packageId}::INT,
            COALESCE(${input.startDate ?? null}::DATE, (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE),
            ${initialMembershipStatus}
          )
          RETURNING id, user_id, package_id, start_date, end_date, sessions_left, status, created_at
        `;

    const mem = memRows[0];

    // Luu snapshot so tien thuc thu tai thoi diem mua
    const payRows = await tx.$queryRaw<
      Array<{
        id: number;
        membership_id: number;
        amount: number;
        payment_method: string;
        status: string;
        paid_at: Date;
      }>
    >`
      INSERT INTO payments (membership_id, amount, payment_method, status, paid_at)
      VALUES (
        ${mem.id}::INT,
        ${pkg.price}::NUMERIC(12, 2),
        ${input.paymentMethod},
        ${initialPaymentStatus},
        NOW()
      )
      RETURNING id, membership_id, amount::FLOAT AS amount, payment_method, status, paid_at
    `;

    const pay = payRows[0];

    return {
      membership: {
        id: mem.id,
        userId: mem.user_id,
        packageId: mem.package_id,
        startDate: mem.start_date,
        endDate: mem.end_date,
        sessionsLeft: mem.sessions_left,
        status: mem.status,
        createdAt: mem.created_at,
      },
      payment: {
        id: pay.id,
        membershipId: pay.membership_id,
        amount: pay.amount,
        paymentMethod: pay.payment_method,
        status: pay.status,
        paidAt: pay.paid_at,
      },
      package: mapPackageRow(pkg),
      chainedFromEndDate,
    };
  });
}

export async function approvePayment(paymentId: number) {
  return prisma.$transaction(async (tx) => {
    const payRows = await tx.$queryRaw<
      Array<{
        id: number;
        membership_id: number;
        amount: number;
        payment_method: string;
        status: string;
        paid_at: Date;
      }>
    >`
      SELECT id, membership_id, amount::FLOAT AS amount, payment_method, status, paid_at
      FROM payments
      WHERE id = ${paymentId}::INT
      FOR UPDATE
    `;

    if (payRows.length === 0) {
      throw new AppError(404, "Không tìm thấy giao dịch thanh toán.", "PAYMENT_NOT_FOUND");
    }

    const payment = payRows[0];
    if (payment.status !== "Pending") {
      throw new AppError(
        400,
        "Chỉ có thể duyệt các giao dịch đang ở trạng thái Chờ thanh toán.",
        "PAYMENT_NOT_PENDING"
      );
    }

    const memRows = await tx.$queryRaw<
      Array<{
        id: number;
        start_date: string;
        duration_days: number;
        today: string;
      }>
    >`
      SELECT
        m.id,
        TO_CHAR(m.start_date, 'YYYY-MM-DD') AS start_date,
        p.duration_days::INT AS duration_days,
        TO_CHAR((NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE, 'YYYY-MM-DD') AS today
      FROM memberships m
      JOIN packages p ON p.id = m.package_id
      WHERE m.id = ${payment.membership_id}::INT
      FOR UPDATE OF m
    `;

    const memInfo = memRows[0];
    const updatedMemRows =
      memInfo.start_date < memInfo.today
        ? await tx.$queryRaw<
            Array<{
              id: number;
              start_date: Date;
              end_date: Date;
              status: string;
            }>
          >`
            UPDATE memberships
            SET status = 'Active',
                start_date = (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE,
                end_date = (NOW() AT TIME ZONE 'Asia/Ho_Chi_Minh')::DATE + ${memInfo.duration_days}::INT
            WHERE id = ${payment.membership_id}::INT
            RETURNING id, start_date, end_date, status
          `
        : await tx.$queryRaw<
            Array<{
              id: number;
              start_date: Date;
              end_date: Date;
              status: string;
            }>
          >`
            UPDATE memberships
            SET status = 'Active'
            WHERE id = ${payment.membership_id}::INT
            RETURNING id, start_date, end_date, status
          `;

    const updatedPayRows = await tx.$queryRaw<
      Array<{
        id: number;
        membership_id: number;
        amount: number;
        payment_method: string;
        status: string;
        paid_at: Date;
      }>
    >`
      UPDATE payments
      SET status = 'Paid',
          paid_at = NOW()
      WHERE id = ${paymentId}::INT
      RETURNING id, membership_id, amount::FLOAT AS amount, payment_method, status, paid_at
    `;

    return {
      payment: {
        id: updatedPayRows[0].id,
        membershipId: updatedPayRows[0].membership_id,
        amount: updatedPayRows[0].amount,
        paymentMethod: updatedPayRows[0].payment_method,
        status: updatedPayRows[0].status,
        paidAt: updatedPayRows[0].paid_at,
      },
      membership: {
        id: updatedMemRows[0].id,
        startDate: updatedMemRows[0].start_date,
        endDate: updatedMemRows[0].end_date,
        status: updatedMemRows[0].status,
      },
    };
  });
}

export async function rejectPayment(paymentId: number) {
  return prisma.$transaction(async (tx) => {
    const payRows = await tx.$queryRaw<
      Array<{
        id: number;
        membership_id: number;
        amount: number;
        payment_method: string;
        status: string;
        paid_at: Date;
      }>
    >`
      SELECT id, membership_id, amount::FLOAT AS amount, payment_method, status, paid_at
      FROM payments
      WHERE id = ${paymentId}::INT
      FOR UPDATE
    `;

    if (payRows.length === 0) {
      throw new AppError(404, "Không tìm thấy giao dịch thanh toán.", "PAYMENT_NOT_FOUND");
    }

    const payment = payRows[0];
    if (payment.status !== "Pending") {
      throw new AppError(
        400,
        "Chỉ có thể từ chối các giao dịch đang ở trạng thái Chờ thanh toán.",
        "PAYMENT_NOT_PENDING"
      );
    }

    const updatedPayRows = await tx.$queryRaw<
      Array<{
        id: number;
        membership_id: number;
        amount: number;
        payment_method: string;
        status: string;
        paid_at: Date;
      }>
    >`
      UPDATE payments
      SET status = 'Failed'
      WHERE id = ${paymentId}::INT
      RETURNING id, membership_id, amount::FLOAT AS amount, payment_method, status, paid_at
    `;

    const updatedMemRows = await tx.$queryRaw<
      Array<{
        id: number;
        start_date: Date;
        end_date: Date;
        status: string;
      }>
    >`
      UPDATE memberships
      SET status = 'Cancelled'
      WHERE id = ${payment.membership_id}::INT
        AND status = 'Pending'
      RETURNING id, start_date, end_date, status
    `;

    return {
      payment: {
        id: updatedPayRows[0].id,
        membershipId: updatedPayRows[0].membership_id,
        amount: updatedPayRows[0].amount,
        paymentMethod: updatedPayRows[0].payment_method,
        status: updatedPayRows[0].status,
        paidAt: updatedPayRows[0].paid_at,
      },
      membership: updatedMemRows[0]
        ? {
            id: updatedMemRows[0].id,
            startDate: updatedMemRows[0].start_date,
            endDate: updatedMemRows[0].end_date,
            status: updatedMemRows[0].status,
          }
        : null,
    };
  });
}

interface EffectiveMembershipRow {
  membership_id: number;
  user_id: number;
  member_name: string;
  package_name: string;
  package_type: string;
  start_date: Date;
  end_date: Date;
  sessions_left: number | null;
  stored_status: string;
  effective_status: string;
}

export async function listMemberships(
  user: AuthUser,
  query: ListMembershipsQuery
) {
  await syncExpiredSchedulesAndNoShows();
  const conditions: Prisma.Sql[] = [];

  if (user.role === "Member") {
    conditions.push(Prisma.sql`user_id = ${user.userId}::INT`);
  } else if (query.userId) {
    conditions.push(Prisma.sql`user_id = ${query.userId}::INT`);
  }

  if (query.activeOnly) {
    conditions.push(Prisma.sql`effective_status = 'Active'`);
  }

  if (query.packageType) {
    conditions.push(Prisma.sql`package_type = ${query.packageType}`);
  }

  const whereClause =
    conditions.length > 0
      ? Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`
      : Prisma.empty;

  const rows = await prisma.$queryRaw<EffectiveMembershipRow[]>`
    SELECT
      membership_id::INT,
      user_id::INT,
      member_name,
      package_name,
      package_type,
      start_date,
      end_date,
      sessions_left::INT,
      stored_status,
      effective_status
    FROM v_memberships_effective_status
    ${whereClause}
    ORDER BY membership_id DESC
  `;

  return rows.map((row) => ({
    membershipId: row.membership_id,
    userId: row.user_id,
    memberName: row.member_name,
    packageName: row.package_name,
    packageType: row.package_type as PackageType,
    startDate: row.start_date,
    endDate: row.end_date,
    sessionsLeft: row.sessions_left,
    storedStatus: row.stored_status,
    effectiveStatus: row.effective_status,
  }));
}

export async function listPayments(user: AuthUser) {
  const payments = await prisma.payment.findMany({
    where:
      user.role === "Member"
        ? { membership: { userId: user.userId } }
        : undefined,
    orderBy: { paidAt: "desc" },
    include: {
      membership: {
        select: {
          id: true,
          startDate: true,
          endDate: true,
          status: true,
          user: { select: { id: true, fullName: true } },
          package: { select: { id: true, name: true, packageType: true } },
        },
      },
    },
  });

  return payments.map((p) => ({
    id: p.id,
    membershipId: p.membershipId,
    membershipStartDate: p.membership.startDate,
    membershipEndDate: p.membership.endDate,
    membershipStatus: p.membership.status,
    memberName: p.membership.user.fullName,
    packageName: p.membership.package.name,
    packageType: p.membership.package.packageType as PackageType,
    amount: Number(p.amount),
    paymentMethod: p.paymentMethod,
    status: p.status,
    paidAt: p.paidAt,
  }));
}

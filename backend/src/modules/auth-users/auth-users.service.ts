import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../../config/prisma";
import { AuthUser, UserRole } from "../../middlewares/auth.middleware";
import { AppError } from "../../utils/app-error";

export const loginSchema = z.object({
  email: z.string().trim().email("Email không đúng định dạng."),
  password: z.string().min(1, "Vui lòng nhập mật khẩu."),
});

export const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Họ tên phải có ít nhất 2 ký tự.")
    .max(100, "Họ tên không vượt quá 100 ký tự."),
  email: z.string().trim().email("Email không đúng định dạng.").max(150),
  password: z
    .string()
    .min(6, "Mật khẩu phải có ít nhất 6 ký tự.")
    .max(100),
  phone: z
    .string()
    .trim()
    .max(15, "Số điện thoại tối đa 15 ký tự.")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const createUserByAdminSchema = registerSchema.extend({
  role: z.enum(["Admin", "PT", "Member"]),
});

export const listUsersQuerySchema = z.object({
  role: z.enum(["Admin", "PT", "Member"]).optional(),
});

export const listPtsQuerySchema = z.object({
  activeOnly: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
});

export const createPtProfileSchema = z.object({
  userId: z.coerce.number().int().positive("userId phải là số nguyên dương."),
  specialty: z
    .string()
    .trim()
    .min(2, "Chuyên môn phải có ít nhất 2 ký tự.")
    .max(100),
  experienceYears: z.coerce.number().int().default(0),
  bio: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
  isActive: z.boolean().optional().default(true),
});

export const updatePtProfileSchema = z.object({
  specialty: z.string().trim().min(2).max(100).optional(),
  experienceYears: z.coerce.number().int().min(0).optional(),
  bio: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v === undefined ? undefined : v && v.length > 0 ? v : null)),
  isActive: z.boolean().optional(),
});

export const updateMeSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Họ tên phải có ít nhất 2 ký tự.")
    .max(100, "Họ tên không vượt quá 100 ký tự."),
  phone: z
    .string()
    .trim()
    .max(15, "Số điện thoại tối đa 15 ký tự.")
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại."),
  newPassword: z
    .string()
    .min(6, "Mật khẩu mới phải có ít nhất 6 ký tự.")
    .max(100),
});

export const updateMyPtProfileSchema = z.object({
  specialty: z
    .string()
    .trim()
    .min(2, "Chuyên môn phải có ít nhất 2 ký tự.")
    .max(100),
  experienceYears: z.coerce
    .number()
    .int()
    .min(0, "Số năm kinh nghiệm không được âm."),
  bio: z
    .string()
    .trim()
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null)),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type CreateUserByAdminInput = z.infer<typeof createUserByAdminSchema>;
export type CreatePtProfileInput = z.infer<typeof createPtProfileSchema>;
export type UpdatePtProfileInput = z.infer<typeof updatePtProfileSchema>;
export type UpdateMeInput = z.infer<typeof updateMeSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;
export type UpdateMyPtProfileInput = z.infer<typeof updateMyPtProfileSchema>;

function signUserToken(user: {
  id: number;
  email: string;
  role: string;
  fullName: string;
}): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new AppError(
      500,
      "Chưa cấu hình JWT_SECRET trên máy chủ.",
      "JWT_CONFIG_ERROR"
    );
  }

  const expiresIn = (process.env.JWT_EXPIRES_IN ||
    "7d") as jwt.SignOptions["expiresIn"];

  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
      role: user.role,
      fullName: user.fullName,
    },
    secret,
    { expiresIn }
  );
}

export async function login(input: LoginInput) {
  const user = await prisma.user.findUnique({
    where: { email: input.email.toLowerCase() },
    include: {
      ptProfile: {
        select: {
          id: true,
          specialty: true,
          experienceYears: true,
          bio: true,
          isActive: true,
        },
      },
    },
  });

  if (!user) {
    throw new AppError(
      401,
      "Email hoặc mật khẩu không chính xác.",
      "INVALID_CREDENTIALS"
    );
  }

  const isPasswordValid = await bcrypt.compare(
    input.password,
    user.passwordHash
  );
  if (!isPasswordValid) {
    throw new AppError(
      401,
      "Email hoặc mật khẩu không chính xác.",
      "INVALID_CREDENTIALS"
    );
  }

  const token = signUserToken(user);

  return {
    token,
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      role: user.role,
      createdAt: user.createdAt,
      ptProfile: user.ptProfile,
    },
  };
}

export async function register(input: RegisterInput) {
  const passwordHash = await bcrypt.hash(input.password, 10);

  const user = await prisma.user.create({
    data: {
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      passwordHash,
      phone: input.phone,
      role: "Member",
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      role: true,
      createdAt: true,
    },
  });

  const token = signUserToken(user);

  return {
    token,
    user: {
      ...user,
      ptProfile: null,
    },
  };
}

export async function getMe(userId: number) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      role: true,
      createdAt: true,
      ptProfile: {
        select: {
          id: true,
          specialty: true,
          experienceYears: true,
          bio: true,
          isActive: true,
        },
      },
    },
  });

  if (!user) {
    throw new AppError(404, "Không tìm thấy người dùng.", "USER_NOT_FOUND");
  }

  return user;
}

export async function updateMe(userId: number, input: UpdateMeInput) {
  await prisma.user.update({
    where: { id: userId },
    data: {
      fullName: input.fullName,
      phone: input.phone,
    },
  });
  return getMe(userId);
}

export async function changePassword(
  userId: number,
  input: ChangePasswordInput
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, passwordHash: true },
  });

  if (!user) {
    throw new AppError(404, "Không tìm thấy người dùng.", "USER_NOT_FOUND");
  }

  const isValidCurrent = await bcrypt.compare(
    input.currentPassword,
    user.passwordHash
  );
  if (!isValidCurrent) {
    throw new AppError(
      400,
      "Mật khẩu hiện tại không chính xác.",
      "INVALID_CURRENT_PASSWORD"
    );
  }

  if (input.newPassword === input.currentPassword) {
    throw new AppError(
      400,
      "Mật khẩu mới phải khác mật khẩu hiện tại.",
      "SAME_PASSWORD"
    );
  }

  const newHash = await bcrypt.hash(input.newPassword, 10);
  await prisma.user.update({
    where: { id: userId },
    data: { passwordHash: newHash },
  });

  return { updated: true };
}

export async function updateMyPtProfile(
  userId: number,
  input: UpdateMyPtProfileInput
) {
  const profile = await prisma.ptProfile.findUnique({
    where: { userId },
    select: { id: true },
  });

  if (!profile) {
    throw new AppError(
      404,
      "Tài khoản này chưa có hồ sơ PT.",
      "PT_PROFILE_NOT_FOUND"
    );
  }

  await prisma.ptProfile.update({
    where: { id: profile.id },
    data: {
      specialty: input.specialty,
      experienceYears: input.experienceYears,
      bio: input.bio,
    },
  });

  return getMe(userId);
}

export async function listPts(activeOnly = true) {
  const profiles = await prisma.ptProfile.findMany({
    where: activeOnly ? { isActive: true } : undefined,
    orderBy: [{ experienceYears: "desc" }, { id: "asc" }],
    include: {
      user: {
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
        },
      },
    },
  });

  return profiles.map((p) => ({
    id: p.id,
    userId: p.userId,
    fullName: p.user.fullName,
    email: p.user.email,
    phone: p.user.phone,
    specialty: p.specialty,
    experienceYears: p.experienceYears,
    bio: p.bio,
    isActive: p.isActive,
  }));
}

export async function listUsers(role?: UserRole) {
  return prisma.user.findMany({
    where: role ? { role } : undefined,
    orderBy: { id: "asc" },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      role: true,
      createdAt: true,
      ptProfile: {
        select: {
          id: true,
          specialty: true,
          experienceYears: true,
          bio: true,
          isActive: true,
        },
      },
    },
  });
}

export async function createUserByAdmin(input: CreateUserByAdminInput) {
  const passwordHash = await bcrypt.hash(input.password, 10);

  return prisma.user.create({
    data: {
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      passwordHash,
      phone: input.phone,
      role: input.role,
    },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      role: true,
      createdAt: true,
    },
  });
}

export async function createPtProfile(input: CreatePtProfileInput) {
  // Dung Raw SQL de kich hoat truc tiep Trigger trg_validate_pt_role (P0001),
  // CHECK experience_years >= 0 (23514) va UNIQUE user_id (23505)
  const inserted = await prisma.$queryRaw<
    Array<{
      id: number;
      user_id: number;
      specialty: string;
      experience_years: number;
      bio: string | null;
      is_active: boolean;
    }>
  >`
    INSERT INTO pt_profiles (user_id, specialty, experience_years, bio, is_active)
    VALUES (
      ${input.userId}::INT,
      ${input.specialty},
      ${input.experienceYears}::INT,
      ${input.bio ?? null},
      ${input.isActive}::BOOLEAN
    )
    RETURNING id, user_id, specialty, experience_years, bio, is_active
  `;

  const row = inserted[0];
  return {
    id: row.id,
    userId: row.user_id,
    specialty: row.specialty,
    experienceYears: row.experience_years,
    bio: row.bio,
    isActive: row.is_active,
  };
}

export async function updatePtProfile(
  ptProfileId: number,
  input: UpdatePtProfileInput
) {
  return prisma.$transaction(async (tx) => {
    // Khóa dòng PT để tránh race condition khi có request đặt lịch/xếp lớp đồng thời
    const ptRows = await tx.$queryRaw<
      Array<{ id: number; is_active: boolean }>
    >`
      SELECT id, is_active
      FROM pt_profiles
      WHERE id = ${ptProfileId}::INT
      FOR UPDATE
    `;

    if (ptRows.length === 0) {
      throw new AppError(404, "Không tìm thấy hồ sơ PT.", "PT_PROFILE_NOT_FOUND");
    }

    const currentlyActive = ptRows[0].is_active;

    if (input.isActive === false && currentlyActive) {
      const now = new Date();
      const [upcomingBookingsCount, upcomingClassesCount] = await Promise.all([
        tx.ptBooking.count({
          where: {
            ptId: ptProfileId,
            status: { in: ["Pending", "Confirmed"] },
            endTime: { gt: now },
          },
        }),
        tx.gymClass.count({
          where: {
            instructorId: ptProfileId,
            status: "Scheduled",
            endTime: { gt: now },
          },
        }),
      ]);

      if (upcomingBookingsCount > 0 || upcomingClassesCount > 0) {
        const parts: string[] = [];
        if (upcomingBookingsCount > 0) {
          parts.push(`${upcomingBookingsCount} lịch PT 1-1 chưa hoàn thành`);
        }
        if (upcomingClassesCount > 0) {
          parts.push(`${upcomingClassesCount} lớp học nhóm đã lên lịch`);
        }
        throw new AppError(
          409,
          `Không thể tạm ngừng PT này vì vẫn còn ${parts.join(
            " và "
          )}. Vui lòng hủy hết lịch/lớp trước khi tạm ngừng.`,
          "PT_HAS_UPCOMING_SCHEDULE"
        );
      }
    }

    return tx.ptProfile.update({
      where: { id: ptProfileId },
      data: {
        ...(input.specialty !== undefined ? { specialty: input.specialty } : {}),
        ...(input.experienceYears !== undefined
          ? { experienceYears: input.experienceYears }
          : {}),
        ...(input.bio !== undefined ? { bio: input.bio } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });
  });
}

export async function deleteUserByAdmin(
  actor: AuthUser,
  targetUserId: number
) {
  if (actor.userId === targetUserId) {
    throw new AppError(
      400,
      "Bạn không thể tự xóa tài khoản Admin đang đăng nhập.",
      "CANNOT_DELETE_SELF"
    );
  }

  const target = await prisma.user.findUnique({
    where: { id: targetUserId },
    select: {
      id: true,
      fullName: true,
      email: true,
      role: true,
      ptProfile: { select: { id: true } },
    },
  });

  if (!target) {
    throw new AppError(404, "Không tìm thấy tài khoản.", "USER_NOT_FOUND");
  }

  const membershipsCount = await prisma.membership.count({
    where: { userId: targetUserId },
  });

  let ptBookingsCount = 0;
  let gymClassesCount = 0;
  if (target.ptProfile) {
    [ptBookingsCount, gymClassesCount] = await Promise.all([
      prisma.ptBooking.count({ where: { ptId: target.ptProfile.id } }),
      prisma.gymClass.count({ where: { instructorId: target.ptProfile.id } }),
    ]);
  }

  const reasons: string[] = [];
  if (membershipsCount > 0) {
    reasons.push(`${membershipsCount} thẻ hội viên`);
  }
  if (ptBookingsCount > 0) {
    reasons.push(`${ptBookingsCount} lịch PT 1-1`);
  }
  if (gymClassesCount > 0) {
    reasons.push(`${gymClassesCount} lớp học nhóm`);
  }

  if (reasons.length > 0) {
    throw new AppError(
      409,
      `Không thể xóa tài khoản "${target.fullName}" vì vẫn còn ${reasons.join(
        ", "
      )} liên quan (CSDL bảo toàn lịch sử theo ràng buộc ON DELETE RESTRICT).`,
      "USER_HAS_RELATED_RECORDS"
    );
  }

  // PostgreSQL tự động CASCADE xóa pt_profiles và SET NULL ở check_ins.verified_by
  await prisma.user.delete({ where: { id: targetUserId } });

  return {
    id: target.id,
    fullName: target.fullName,
    email: target.email,
    role: target.role,
  };
}

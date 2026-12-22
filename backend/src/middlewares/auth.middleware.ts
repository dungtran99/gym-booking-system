import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { AppError } from "../utils/app-error";

export type UserRole = "Admin" | "PT" | "Member";

export interface AuthUser {
  userId: number;
  email: string;
  role: UserRole;
  fullName: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    next(
      new AppError(
        401,
        "Vui lòng đăng nhập (thiếu Bearer token).",
        "UNAUTHORIZED"
      )
    );
    return;
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    next(new AppError(401, "Token xác thực không hợp lệ.", "UNAUTHORIZED"));
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret) {
    next(
      new AppError(
        500,
        "Chưa cấu hình JWT_SECRET trên máy chủ.",
        "JWT_CONFIG_ERROR"
      )
    );
    return;
  }

  try {
    const decoded = jwt.verify(token, secret) as Partial<AuthUser>;
    if (
      typeof decoded.userId !== "number" ||
      typeof decoded.email !== "string" ||
      typeof decoded.role !== "string" ||
      typeof decoded.fullName !== "string"
    ) {
      next(new AppError(401, "Payload token không hợp lệ.", "INVALID_TOKEN"));
      return;
    }

    req.user = {
      userId: decoded.userId,
      email: decoded.email,
      role: decoded.role as UserRole,
      fullName: decoded.fullName,
    };
    next();
  } catch {
    next(
      new AppError(
        401,
        "Phiên đăng nhập đã hết hạn hoặc token không hợp lệ.",
        "INVALID_TOKEN"
      )
    );
  }
}

export function authorize(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, "Chưa xác thực người dùng.", "UNAUTHORIZED"));
      return;
    }

    if (!roles.includes(req.user.role)) {
      next(
        new AppError(
          403,
          "Bạn không có quyền thực hiện chức năng này.",
          "FORBIDDEN"
        )
      );
      return;
    }

    next();
  };
}

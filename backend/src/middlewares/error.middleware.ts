import { Prisma } from "@prisma/client";
import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { AppError } from "../utils/app-error";

interface PgErrorInfo {
  code?: string;
  message: string;
}

function cleanPgMessage(rawMessage: string): string {
  return rawMessage
    .replace(/^ERROR:\s*/i, "")
    .replace(/\s*\(SQLSTATE\s+[0-9A-Z]{5}\)$/i, "")
    .trim();
}

function extractPgError(err: unknown): PgErrorInfo | null {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2010") {
      const meta = (err.meta ?? {}) as Record<string, unknown>;
      const pgCode =
        typeof meta.code === "string"
          ? meta.code
          : err.message.match(/code:\s*"?([0-9A-Z]{5})"?/i)?.[1];
      const pgMessage =
        typeof meta.message === "string"
          ? meta.message
          : err.message.match(/message:\s*"([^"]+)"/)?.[1] ?? err.message;
      return { code: pgCode, message: cleanPgMessage(pgMessage) };
    }

    if (err.code === "P2004") {
      const meta = (err.meta ?? {}) as Record<string, unknown>;
      const raw =
        typeof meta.database_error === "string"
          ? meta.database_error
          : err.message;
      const pgCode = raw.match(/code:\s*"?([0-9A-Z]{5})"?/i)?.[1];
      const pgMessage =
        raw.match(/message:\s*"([^"]+)"/)?.[1] ?? cleanPgMessage(raw);
      return { code: pgCode, message: cleanPgMessage(pgMessage) };
    }
  }

  if (err instanceof Prisma.PrismaClientUnknownRequestError) {
    const pgCode = err.message.match(/code:\s*"?([0-9A-Z]{5})"?/i)?.[1];
    const pgMessage =
      err.message.match(/message:\s*"([^"]+)"/)?.[1] ?? err.message;
    if (pgCode || pgMessage) {
      return { code: pgCode, message: cleanPgMessage(pgMessage) };
    }
  }

  return null;
}

function getUniqueConflictMessage(meta?: Record<string, unknown>): string {
  const target = Array.isArray(meta?.target)
    ? meta?.target.join(",")
    : String(meta?.target ?? "");

  if (target.includes("email")) {
    return "Email này đã được sử dụng.";
  }
  if (target.includes("phone")) {
    return "Số điện thoại này đã được đăng ký.";
  }
  if (target.includes("uq_class_membership") || target.includes("class_id")) {
    return "Thẻ hội viên này đã đăng ký lớp học này rồi.";
  }
  if (target.includes("name")) {
    return "Tên gói tập đã tồn tại.";
  }
  if (target.includes("user_id")) {
    return "Tài khoản này đã có hồ sơ PT.";
  }
  return "Dữ liệu đã tồn tại (vi phạm ràng buộc duy nhất).";
}

function mapPgErrorToResponse(pg: PgErrorInfo): {
  statusCode: number;
  message: string;
  code: string;
} {
  switch (pg.code) {
    case "23P01":
      return {
        statusCode: 409,
        code: "PG_EXCLUSION_VIOLATION",
        message:
          "Khung giờ bị trùng lịch! Huấn luyện viên đã có lịch trong khoảng thời gian này.",
      };
    case "23505":
      return {
        statusCode: 409,
        code: "PG_UNIQUE_VIOLATION",
        message: "Dữ liệu đã tồn tại (vi phạm ràng buộc duy nhất).",
      };
    case "P0001": {
      const lower = pg.message.toLowerCase();
      const isConflict =
        lower.includes("da day") ||
        lower.includes("trung lich") ||
        lower.includes("da dang ky") ||
        lower.includes("da dat du");
      return {
        statusCode: isConflict ? 409 : 400,
        code: "PG_BUSINESS_RULE",
        message:
          pg.message || "Vi phạm quy tắc nghiệp vụ trong cơ sở dữ liệu.",
      };
    }
    case "23514":
      return {
        statusCode: 400,
        code: "PG_CHECK_VIOLATION",
        message:
          "Dữ liệu không hợp lệ (vi phạm ràng buộc kiểm tra CHECK trong CSDL).",
      };
    case "23503":
      return {
        statusCode: 400,
        code: "PG_FOREIGN_KEY_VIOLATION",
        message:
          "Dữ liệu tham chiếu không tồn tại hoặc đang được sử dụng ở bản ghi khác.",
      };
    default:
      return {
        statusCode: 400,
        code: pg.code ? `PG_${pg.code}` : "PG_ERROR",
        message: pg.message || "Lỗi truy vấn cơ sở dữ liệu PostgreSQL.",
      };
  }
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      code: err.code ?? "APP_ERROR",
      message: err.message,
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      code: "VALIDATION_ERROR",
      message: "Dữ liệu đầu vào không hợp lệ.",
      details: err.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    });
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      res.status(409).json({
        success: false,
        code: "PRISMA_UNIQUE_VIOLATION",
        message: getUniqueConflictMessage(
          err.meta as Record<string, unknown> | undefined
        ),
      });
      return;
    }

    if (err.code === "P2003") {
      res.status(400).json({
        success: false,
        code: "PRISMA_FK_VIOLATION",
        message:
          "Dữ liệu tham chiếu không tồn tại hoặc đang được sử dụng ở bản ghi khác.",
      });
      return;
    }

    if (err.code === "P2025") {
      res.status(404).json({
        success: false,
        code: "NOT_FOUND",
        message: "Không tìm thấy bản ghi yêu cầu.",
      });
      return;
    }
  }

  const pgError = extractPgError(err);
  if (pgError) {
    const mapped = mapPgErrorToResponse(pgError);
    res.status(mapped.statusCode).json({
      success: false,
      code: mapped.code,
      message: mapped.message,
    });
    return;
  }

  console.error("[Unhandled Error]", err);
  res.status(500).json({
    success: false,
    code: "INTERNAL_SERVER_ERROR",
    message: "Lỗi hệ thống nội bộ.",
    ...(process.env.NODE_ENV !== "production" && err instanceof Error
      ? { details: err.message }
      : {}),
  });
}

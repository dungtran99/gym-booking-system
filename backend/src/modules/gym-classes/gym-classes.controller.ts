import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { AuthUser, UserRole } from "../../middlewares/auth.middleware";
import * as gymClassesService from "./gym-classes.service";

const idParamSchema = z.coerce.number().int().positive();

function extractOptionalUser(req: Request): AuthUser | undefined {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ") || !process.env.JWT_SECRET) {
    return undefined;
  }

  try {
    const decoded = jwt.verify(
      authHeader.slice(7).trim(),
      process.env.JWT_SECRET
    ) as Partial<AuthUser>;
    if (
      typeof decoded.userId === "number" &&
      typeof decoded.email === "string" &&
      typeof decoded.role === "string" &&
      typeof decoded.fullName === "string"
    ) {
      return {
        userId: decoded.userId,
        email: decoded.email,
        role: decoded.role as UserRole,
        fullName: decoded.fullName,
      };
    }
  } catch {
    return undefined;
  }

  return undefined;
}

export async function listGymClasses(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = gymClassesService.listGymClassesQuerySchema.parse(req.query);
    const classes = await gymClassesService.listGymClasses(query);
    res.status(200).json({
      success: true,
      data: classes,
    });
  } catch (err) {
    next(err);
  }
}

export async function getGymClassById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const classId = idParamSchema.parse(req.params.id);
    const optionalUser = req.user ?? extractOptionalUser(req);
    const gymClass = await gymClassesService.getGymClassById(
      classId,
      optionalUser
    );
    res.status(200).json({
      success: true,
      data: gymClass,
    });
  } catch (err) {
    next(err);
  }
}

export async function createGymClass(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = gymClassesService.createGymClassSchema.parse(req.body);
    const gymClass = await gymClassesService.createGymClass(payload);
    res.status(201).json({
      success: true,
      message: "Tạo lớp học nhóm thành công.",
      data: gymClass,
    });
  } catch (err) {
    next(err);
  }
}

export async function cancelGymClass(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const classId = idParamSchema.parse(req.params.id);
    const result = await gymClassesService.cancelGymClass(classId);
    res.status(200).json({
      success: true,
      message: `Đã hủy lớp học và ${result.cancelledRegistrationsCount} lượt đăng ký chờ tham gia.`,
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function registerGymClass(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const classId = idParamSchema.parse(req.params.id);
    const { membershipId } = gymClassesService.classMembershipBodySchema.parse(
      req.body
    );
    const registration = await gymClassesService.registerGymClass(
      req.user!,
      classId,
      membershipId
    );
    res.status(201).json({
      success: true,
      message: "Đăng ký lớp học nhóm thành công.",
      data: registration,
    });
  } catch (err) {
    next(err);
  }
}

export async function cancelClassRegistration(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const classId = idParamSchema.parse(req.params.id);
    const { membershipId } = gymClassesService.classMembershipBodySchema.parse(
      req.body
    );
    const updated = await gymClassesService.cancelClassRegistration(
      req.user!,
      classId,
      membershipId
    );
    res.status(200).json({
      success: true,
      message: "Hủy đăng ký lớp học thành công.",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

export async function listMyRegistrations(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const registrations = await gymClassesService.listMyRegistrations(
      req.user!
    );
    res.status(200).json({
      success: true,
      data: registrations,
    });
  } catch (err) {
    next(err);
  }
}

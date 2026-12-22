import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import * as authUsersService from "./auth-users.service";

const idParamSchema = z.coerce.number().int().positive();

export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = authUsersService.loginSchema.parse(req.body);
    const result = await authUsersService.login(payload);
    res.status(200).json({
      success: true,
      message: "Đăng nhập thành công.",
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function register(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = authUsersService.registerSchema.parse(req.body);
    const result = await authUsersService.register(payload);
    res.status(201).json({
      success: true,
      message: "Đăng ký tài khoản thành công.",
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function getMe(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const user = await authUsersService.getMe(req.user!.userId);
    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateMe(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = authUsersService.updateMeSchema.parse(req.body);
    const user = await authUsersService.updateMe(req.user!.userId, payload);
    res.status(200).json({
      success: true,
      message: "Cập nhật thông tin cá nhân thành công.",
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

export async function changePassword(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = authUsersService.changePasswordSchema.parse(req.body);
    const result = await authUsersService.changePassword(
      req.user!.userId,
      payload
    );
    res.status(200).json({
      success: true,
      message: "Đổi mật khẩu thành công.",
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function updateMyPtProfile(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = authUsersService.updateMyPtProfileSchema.parse(req.body);
    const user = await authUsersService.updateMyPtProfile(
      req.user!.userId,
      payload
    );
    res.status(200).json({
      success: true,
      message: "Cập nhật hồ sơ chuyên môn PT thành công.",
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

export async function listPts(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = authUsersService.listPtsQuerySchema.parse(req.query);
    const pts = await authUsersService.listPts(query.activeOnly ?? true);
    res.status(200).json({
      success: true,
      data: pts,
    });
  } catch (err) {
    next(err);
  }
}

export async function listUsers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = authUsersService.listUsersQuerySchema.parse(req.query);
    const users = await authUsersService.listUsers(query.role);
    res.status(200).json({
      success: true,
      data: users,
    });
  } catch (err) {
    next(err);
  }
}

export async function createUserByAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = authUsersService.createUserByAdminSchema.parse(req.body);
    const user = await authUsersService.createUserByAdmin(payload);
    res.status(201).json({
      success: true,
      message: "Tạo tài khoản thành công.",
      data: user,
    });
  } catch (err) {
    next(err);
  }
}

export async function createPtProfile(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = authUsersService.createPtProfileSchema.parse(req.body);
    const profile = await authUsersService.createPtProfile(payload);
    res.status(201).json({
      success: true,
      message: "Tạo hồ sơ PT thành công.",
      data: profile,
    });
  } catch (err) {
    next(err);
  }
}

export async function updatePtProfile(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const ptProfileId = idParamSchema.parse(req.params.id);
    const payload = authUsersService.updatePtProfileSchema.parse(req.body);
    const updated = await authUsersService.updatePtProfile(
      ptProfileId,
      payload
    );
    res.status(200).json({
      success: true,
      message: "Cập nhật hồ sơ PT thành công.",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

export async function deleteUserByAdmin(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const targetUserId = idParamSchema.parse(req.params.id);
    const deleted = await authUsersService.deleteUserByAdmin(
      req.user!,
      targetUserId
    );
    res.status(200).json({
      success: true,
      message: `Đã xóa tài khoản "${deleted.fullName}" thành công.`,
      data: deleted,
    });
  } catch (err) {
    next(err);
  }
}

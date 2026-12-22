import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import * as packagesMembershipsService from "./packages-memberships.service";

const idParamSchema = z.coerce.number().int().positive();

export async function listPackages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = packagesMembershipsService.listPackagesQuerySchema.parse(
      req.query
    );
    const packages = await packagesMembershipsService.listPackages(
      query.includeInactive ?? false
    );
    res.status(200).json({
      success: true,
      data: packages,
    });
  } catch (err) {
    next(err);
  }
}

export async function createPackage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = packagesMembershipsService.createPackageSchema.parse(
      req.body
    );
    const created = await packagesMembershipsService.createPackage(payload);
    res.status(201).json({
      success: true,
      message: "Tạo gói tập mới thành công.",
      data: created,
    });
  } catch (err) {
    next(err);
  }
}

export async function updatePackage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = idParamSchema.parse(req.params.id);
    const payload = packagesMembershipsService.updatePackageSchema.parse(
      req.body
    );
    const updated = await packagesMembershipsService.updatePackage(id, payload);
    res.status(200).json({
      success: true,
      message: "Cập nhật gói tập thành công.",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

export async function purchaseMembership(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = packagesMembershipsService.purchaseMembershipSchema.parse(
      req.body
    );
    const result = await packagesMembershipsService.purchaseMembership(
      req.user!,
      payload
    );
    res.status(201).json({
      success: true,
      message:
        req.user!.role === "Admin"
          ? "Mua gói tập và thanh toán thành công."
          : "Đã tạo đơn đăng ký gói tập. Vui lòng quét mã QR thanh toán và chờ Admin xác nhận.",
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function listMyMemberships(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = packagesMembershipsService.listMembershipsQuerySchema.parse(
      req.query
    );
    const memberships = await packagesMembershipsService.listMemberships(
      req.user!,
      query
    );
    res.status(200).json({
      success: true,
      data: memberships,
    });
  } catch (err) {
    next(err);
  }
}

export async function listPayments(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payments = await packagesMembershipsService.listPayments(req.user!);
    res.status(200).json({
      success: true,
      data: payments,
    });
  } catch (err) {
    next(err);
  }
}

export async function approvePayment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const paymentId = idParamSchema.parse(req.params.id);
    const result = await packagesMembershipsService.approvePayment(paymentId);
    res.status(200).json({
      success: true,
      message: "Đã duyệt thanh toán và kích hoạt thẻ hội viên.",
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function rejectPayment(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const paymentId = idParamSchema.parse(req.params.id);
    const result = await packagesMembershipsService.rejectPayment(paymentId);
    res.status(200).json({
      success: true,
      message: "Đã từ chối thanh toán và hủy thẻ chờ duyệt.",
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

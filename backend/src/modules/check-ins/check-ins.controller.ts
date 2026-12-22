import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import * as checkInsService from "./check-ins.service";

const idParamSchema = z.coerce.number().int().positive();

export async function listCheckIns(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = checkInsService.listCheckInsQuerySchema.parse(req.query);
    const checkIns = await checkInsService.listCheckIns(req.user!, query);
    res.status(200).json({
      success: true,
      data: checkIns,
    });
  } catch (err) {
    next(err);
  }
}

export async function getEligibleCheckInOptions(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const options = await checkInsService.getEligibleCheckInOptions(req.user!);
    res.status(200).json({
      success: true,
      data: options,
    });
  } catch (err) {
    next(err);
  }
}

export async function createCheckIn(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = checkInsService.createCheckInSchema.parse(req.body);
    const result = await checkInsService.createCheckIn(req.user!, payload);
    res.status(201).json({
      success: true,
      message: "Điểm danh Check-in thành công.",
      data: result,
    });
  } catch (err) {
    next(err);
  }
}

export async function checkOut(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const checkInId = idParamSchema.parse(req.params.id);
    const updated = await checkInsService.checkOut(req.user!, checkInId);
    res.status(200).json({
      success: true,
      message: "Ghi nhận Check-out thành công.",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

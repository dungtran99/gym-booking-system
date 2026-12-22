import { NextFunction, Request, Response } from "express";
import * as adminStatsService from "./admin-stats.service";

export async function getOverview(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const data = await adminStatsService.getOverview();
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

export async function getMonthlyRevenue(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const data = await adminStatsService.getMonthlyRevenue();
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

export async function getTopPts(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const data = await adminStatsService.getTopPts();
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

export async function getClassFillRate(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const data = await adminStatsService.getClassFillRate();
    res.status(200).json({
      success: true,
      data,
    });
  } catch (err) {
    next(err);
  }
}

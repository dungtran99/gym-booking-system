import { NextFunction, Request, Response } from "express";
import { z } from "zod";
import * as ptBookingsService from "./pt-bookings.service";

const idParamSchema = z.coerce.number().int().positive();

export async function listPtBookings(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const query = ptBookingsService.listPtBookingsQuerySchema.parse(req.query);
    const bookings = await ptBookingsService.listPtBookings(req.user!, query);
    res.status(200).json({
      success: true,
      data: bookings,
    });
  } catch (err) {
    next(err);
  }
}

export async function getPtSchedule(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const ptId = idParamSchema.parse(req.params.ptId);
    const query = ptBookingsService.ptScheduleQuerySchema.parse(req.query);
    const schedule = await ptBookingsService.getPtSchedule(
      ptId,
      query.from,
      query.to
    );
    res.status(200).json({
      success: true,
      data: schedule,
    });
  } catch (err) {
    next(err);
  }
}

export async function createPtBooking(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const payload = ptBookingsService.createPtBookingSchema.parse(req.body);
    const booking = await ptBookingsService.createPtBooking(
      req.user!,
      payload
    );
    res.status(201).json({
      success: true,
      message: "Đặt lịch tập 1-1 với PT thành công.",
      data: booking,
    });
  } catch (err) {
    next(err);
  }
}

export async function cancelPtBooking(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const bookingId = idParamSchema.parse(req.params.id);
    const updated = await ptBookingsService.cancelPtBooking(
      req.user!,
      bookingId
    );
    res.status(200).json({
      success: true,
      message: "Hủy lịch PT thành công.",
      data: updated,
    });
  } catch (err) {
    next(err);
  }
}

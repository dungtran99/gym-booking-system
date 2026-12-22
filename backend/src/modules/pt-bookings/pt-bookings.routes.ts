import { Router } from "express";
import { authenticate, authorize } from "../../middlewares/auth.middleware";
import * as ptBookingsController from "./pt-bookings.controller";

const router = Router();

router.use(authenticate);

router.get("/", ptBookingsController.listPtBookings);
router.get("/pt/:ptId/schedule", ptBookingsController.getPtSchedule);
router.post(
  "/",
  authorize("Member", "Admin"),
  ptBookingsController.createPtBooking
);
router.patch("/:id/cancel", ptBookingsController.cancelPtBooking);

export default router;

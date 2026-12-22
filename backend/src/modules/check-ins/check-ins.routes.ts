import { Router } from "express";
import { authenticate, authorize } from "../../middlewares/auth.middleware";
import * as checkInsController from "./check-ins.controller";

const router = Router();

router.use(authenticate);

router.get("/", checkInsController.listCheckIns);
router.get(
  "/eligible-options",
  authorize("PT", "Admin"),
  checkInsController.getEligibleCheckInOptions
);
router.post("/", authorize("PT", "Admin"), checkInsController.createCheckIn);
router.patch(
  "/:id/check-out",
  authorize("PT", "Admin"),
  checkInsController.checkOut
);

export default router;

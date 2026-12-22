import { Router } from "express";
import { authenticate, authorize } from "../../middlewares/auth.middleware";
import * as packagesMembershipsController from "./packages-memberships.controller";

const router = Router();

router.get("/packages", packagesMembershipsController.listPackages);
router.post(
  "/packages",
  authenticate,
  authorize("Admin"),
  packagesMembershipsController.createPackage
);
router.patch(
  "/packages/:id",
  authenticate,
  authorize("Admin"),
  packagesMembershipsController.updatePackage
);
router.post(
  "/purchase",
  authenticate,
  authorize("Member", "Admin"),
  packagesMembershipsController.purchaseMembership
);
router.get(
  "/my-memberships",
  authenticate,
  packagesMembershipsController.listMyMemberships
);
router.get(
  "/payments",
  authenticate,
  authorize("Member", "Admin"),
  packagesMembershipsController.listPayments
);
router.patch(
  "/payments/:id/approve",
  authenticate,
  authorize("Admin"),
  packagesMembershipsController.approvePayment
);
router.patch(
  "/payments/:id/reject",
  authenticate,
  authorize("Admin"),
  packagesMembershipsController.rejectPayment
);

export default router;

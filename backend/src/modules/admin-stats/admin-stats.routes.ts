import { Router } from "express";
import { authenticate, authorize } from "../../middlewares/auth.middleware";
import * as adminStatsController from "./admin-stats.controller";

const router = Router();

router.use(authenticate, authorize("Admin"));

router.get("/overview", adminStatsController.getOverview);
router.get("/revenue", adminStatsController.getMonthlyRevenue);
router.get("/top-pts", adminStatsController.getTopPts);
router.get("/class-fill-rate", adminStatsController.getClassFillRate);

export default router;

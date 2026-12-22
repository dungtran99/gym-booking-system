import "dotenv/config";
import cors from "cors";
import express, { Request, Response } from "express";
import { prisma } from "./config/prisma";
import { errorMiddleware } from "./middlewares/error.middleware";
import adminStatsRoutes from "./modules/admin-stats/admin-stats.routes";
import authUsersRoutes from "./modules/auth-users/auth-users.routes";
import checkInsRoutes from "./modules/check-ins/check-ins.routes";
import gymClassesRoutes from "./modules/gym-classes/gym-classes.routes";
import { syncExpiredGymClasses } from "./modules/gym-classes/gym-classes.service";
import packagesMembershipsRoutes from "./modules/packages-memberships/packages-memberships.routes";
import ptBookingsRoutes from "./modules/pt-bookings/pt-bookings.routes";

const app = express();
const PORT = Number(process.env.PORT) || 5000;

app.use(
  cors({
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    credentials: true,
  })
);
app.use(express.json());

app.get("/api/health", async (_req: Request, res: Response, next) => {
  try {
    await prisma.$queryRaw`SELECT 1 AS ok`;
    res.status(200).json({
      success: true,
      status: "ok",
      database: "connected",
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    next(err);
  }
});

app.use("/api/auth", authUsersRoutes);
app.use("/api/pt-bookings", ptBookingsRoutes);
app.use("/api/gym-classes", gymClassesRoutes);
app.use("/api/packages-memberships", packagesMembershipsRoutes);
app.use("/api/check-ins", checkInsRoutes);
app.use("/api/admin-stats", adminStatsRoutes);

app.use((req: Request, res: Response) => {
  res.status(404).json({
    success: false,
    code: "ROUTE_NOT_FOUND",
    message: `Không tìm thấy đường dẫn ${req.method} ${req.originalUrl}`,
  });
});

app.use(errorMiddleware);

app.listen(PORT, () => {
  console.log(`[Server] Gym Booking API đang chạy tại http://localhost:${PORT}`);
  void syncExpiredGymClasses().catch((err) => {
    console.error("[Sync Gym Classes Error]", err);
  });
  const syncTimer = setInterval(() => {
    void syncExpiredGymClasses().catch((err) => {
      console.error("[Sync Gym Classes Error]", err);
    });
  }, 60_000);
  syncTimer.unref();
});

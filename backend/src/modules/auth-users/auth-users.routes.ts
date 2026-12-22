import { Router } from "express";
import { authenticate, authorize } from "../../middlewares/auth.middleware";
import * as authUsersController from "./auth-users.controller";

const router = Router();

router.post("/login", authUsersController.login);
router.post("/register", authUsersController.register);
router.get("/me", authenticate, authUsersController.getMe);
router.patch("/me", authenticate, authUsersController.updateMe);
router.patch(
  "/change-password",
  authenticate,
  authUsersController.changePassword
);
router.patch(
  "/me/pt-profile",
  authenticate,
  authorize("PT"),
  authUsersController.updateMyPtProfile
);
router.get("/pts", authUsersController.listPts);

router.get(
  "/users",
  authenticate,
  authorize("Admin"),
  authUsersController.listUsers
);
router.post(
  "/users",
  authenticate,
  authorize("Admin"),
  authUsersController.createUserByAdmin
);
router.delete(
  "/users/:id",
  authenticate,
  authorize("Admin"),
  authUsersController.deleteUserByAdmin
);
router.post(
  "/pt-profiles",
  authenticate,
  authorize("Admin"),
  authUsersController.createPtProfile
);
router.patch(
  "/pt-profiles/:id",
  authenticate,
  authorize("Admin"),
  authUsersController.updatePtProfile
);

export default router;

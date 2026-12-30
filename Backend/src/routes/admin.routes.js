import { Router } from "express";
import { verifyToken } from "../middlewares/verifyToken.js";
import { verificarAdmin } from "../middlewares/verificarAdmin.js";
import {
  metrics,
  users,
  role,
  status,
  projects,
  patchProject,
  deleteProject,
} from "../controllers/admin.controller.js";

const router = Router();
router.use(verifyToken, verificarAdmin);

router.get("/metrics", metrics);
router.get("/users", users);
router.patch("/users/:id/role", role);
router.patch("/users/:id/status", status);
router.get("/projects", projects);
router.patch("/projects/:id", patchProject);
router.delete("/projects/:id", deleteProject);

export default router;

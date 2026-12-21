import { Router } from "express";
import { googleLogin, register, login, me } from "../controllers/auth.controller.js";
import { verifyToken } from "../middlewares/verifyToken.js";

const router = Router();

router.post("/google", googleLogin);
router.post("/register", register);
router.post("/login", login);
router.get("/me", verifyToken, me);

export default router;
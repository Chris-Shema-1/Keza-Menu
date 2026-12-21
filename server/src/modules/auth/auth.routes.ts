import { Router } from "express";

import { login, register } from "./auth.controller.js";
import { authenticate } from "../../middleware/auth.middleware.js";

const router = Router();

router.post("/register", register);
router.post("/login", login);

router.get("/me", authenticate, (req, res) => {
  return res.status(200).json({
    message: "Authenticated successfully.",
    user: req.auth,
  });
});

export default router;

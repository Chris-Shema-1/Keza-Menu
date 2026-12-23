import { Router } from "express";
import { rateLimit } from "express-rate-limit";

import {
  accessTableByQr,
  getPublicRestaurant,
} from "./public.controller.js";

const router = Router();

// Rate-limit public endpoints to blunt enumeration/bot abuse.
const publicLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { message: "Too many requests. Try again shortly." },
});

router.use(publicLimiter);

router.get("/restaurants/:slug", getPublicRestaurant);
router.post("/restaurants/:slug/tables/:qrToken/access", accessTableByQr);

export default router;

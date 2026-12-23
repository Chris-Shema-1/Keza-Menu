import { Router } from "express";

import { authenticate, authorize } from "../../middleware/auth.middleware.js";
import { getOverview } from "./overview.controller.js";

const router = Router();

router.use(authenticate, authorize("MANAGER"));

router.get("/overview", getOverview);

export default router;

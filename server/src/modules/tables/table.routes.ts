import { Router } from "express";

import { authenticate, authorize } from "../../middleware/auth.middleware.js";
import { requireActiveSubscriptionForWrites } from "../../middleware/subscription.middleware.js";
import {
  createTable,
  deleteTable,
  getTable,
  listTables,
  regenerateQr,
  updateTable,
} from "./table.controller.js";

const router = Router();

router.use(authenticate, authorize("MANAGER"), requireActiveSubscriptionForWrites);

router.get("/", listTables);
router.post("/", createTable);
router.get("/:id", getTable);
router.patch("/:id", updateTable);
router.delete("/:id", deleteTable);
router.post("/:id/regenerate-qr", regenerateQr);

export default router;

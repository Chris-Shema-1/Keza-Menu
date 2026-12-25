import { Router } from "express";

import { authenticate } from "../../middleware/auth.middleware.js";
import {
  listNotifications,
  markAllRead,
  markRead,
  unreadCount,
} from "./notification.controller.js";

const router = Router();

router.use(authenticate);

router.get("/", listNotifications);
router.get("/unread-count", unreadCount);
router.post("/read-all", markAllRead);
router.post("/:id/read", markRead);

export default router;

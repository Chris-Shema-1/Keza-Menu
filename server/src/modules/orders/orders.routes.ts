import { Router } from "express";

import { authenticate, authorize } from "../../middleware/auth.middleware.js";

import {
  getKitchenQueue,
  acceptKitchenItem,
  startPreparingItem,
  markItemReady,
} from "./kitchen.controller.js";
import {
  getIncomingOrders,
  acknowledgeOrder,
  acceptDrink,
  readyDrink,
  deliverItem,
} from "./service.controller.js";
import { listOpenSessions, closeSession } from "./session.controller.js";

export const kitchenRouter = Router();

// Chef-only. Managers can also look in (useful for supervision).
kitchenRouter.use(authenticate);
kitchenRouter.get("/queue", authorize("CHEF", "MANAGER"), getKitchenQueue);
kitchenRouter.post("/items/:id/accept", authorize("CHEF"), acceptKitchenItem);
kitchenRouter.post("/items/:id/start", authorize("CHEF", "MANAGER"), startPreparingItem);
kitchenRouter.post("/items/:id/ready", authorize("CHEF", "MANAGER"), markItemReady);

export const serviceRouter = Router();

// Waiter-first; managers can also act.
serviceRouter.use(authenticate);
serviceRouter.get("/orders", authorize("WAITER", "MANAGER"), getIncomingOrders);
serviceRouter.post("/orders/:id/acknowledge", authorize("WAITER", "MANAGER"), acknowledgeOrder);
serviceRouter.post("/items/:id/accept-drink", authorize("WAITER", "MANAGER"), acceptDrink);
serviceRouter.post("/items/:id/ready-drink", authorize("WAITER", "MANAGER"), readyDrink);
serviceRouter.post("/items/:id/deliver", authorize("WAITER", "MANAGER"), deliverItem);

export const sessionRouter = Router();

sessionRouter.use(authenticate);
sessionRouter.get("/open", authorize("WAITER", "MANAGER"), listOpenSessions);
sessionRouter.post("/:id/close", authorize("WAITER", "MANAGER"), closeSession);

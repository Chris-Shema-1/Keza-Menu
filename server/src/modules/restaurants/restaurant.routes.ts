import { Router } from "express";

import { prisma } from "../../config/prisma.js";
import { authenticate } from "../../middleware/auth.middleware.js";

const router = Router();

router.get("/me", authenticate, async (req, res) => {
  try {
    const restaurant = await prisma.restaurant.findUnique({
      where: {
        id: req.auth!.restaurantId,
      },
      select: {
        id: true,
        name: true,
        slug: true,
        email: true,
        phone: true,
        currency: true,
        createdAt: true,
      },
    });

    if (!restaurant) {
      return res.status(404).json({
        message: "Restaurant not found.",
      });
    }

    return res.json({ restaurant });
  } catch (error) {
    console.error("Restaurant lookup error:", error);

    return res.status(500).json({
      message: "Unable to retrieve restaurant.",
    });
  }
});

export default router;

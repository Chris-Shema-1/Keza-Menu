import type { Request, Response } from "express";

import { prisma } from "../../config/prisma.js";
import { updateRestaurantSchema } from "./restaurant.validation.js";

const restaurantSelect = {
  id: true,
  name: true,
  slug: true,
  email: true,
  phone: true,
  description: true,
  address: true,
  logoUrl: true,
  currency: true,
  createdAt: true,
  updatedAt: true,
} as const;

export const getMyRestaurant = async (req: Request, res: Response) => {
  try {
    const restaurant = await prisma.restaurant.findUnique({
      where: { id: req.auth!.restaurantId },
      select: restaurantSelect,
    });

    if (!restaurant) {
      return res.status(404).json({ message: "Restaurant not found." });
    }

    return res.status(200).json({ restaurant });
  } catch (error) {
    console.error("Restaurant lookup error:", error);
    return res.status(500).json({
      message: "Unable to retrieve restaurant.",
    });
  }
};

export const updateMyRestaurant = async (req: Request, res: Response) => {
  const validation = updateRestaurantSchema.safeParse(req.body);

  if (!validation.success) {
    return res.status(400).json({
      message: "Invalid restaurant profile data.",
      errors: validation.error.flatten().fieldErrors,
    });
  }

  try {
    const restaurant = await prisma.restaurant.update({
      where: { id: req.auth!.restaurantId },
      data: validation.data,
      select: restaurantSelect,
    });

    return res.status(200).json({
      message: "Restaurant profile updated successfully.",
      restaurant,
    });
  } catch (error) {
    console.error("Restaurant update error:", error);
    return res.status(500).json({
      message: "Unable to update restaurant profile.",
    });
  }
};

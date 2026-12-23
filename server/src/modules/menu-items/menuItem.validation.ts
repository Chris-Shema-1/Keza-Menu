import { z } from "zod";

const priceString = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, "Price must be a non-negative decimal with up to 2 places.");

export const createMenuItemSchema = z
  .object({
    categoryId: z.string().min(1).max(50),
    name: z.string().trim().min(2).max(120),
    description: z.string().trim().max(1000).nullable().optional(),
    price: priceString,
    imageUrl: z
      .union([z.string().url().max(2048), z.literal(""), z.null()])
      .optional(),
    type: z.enum(["FOOD", "DRINK", "OTHER"]).default("FOOD"),
    isAvailable: z.boolean().optional(),
  })
  .strict();

export const updateMenuItemSchema = z
  .object({
    categoryId: z.string().min(1).max(50).optional(),
    name: z.string().trim().min(2).max(120).optional(),
    description: z.string().trim().max(1000).nullable().optional(),
    price: priceString.optional(),
    imageUrl: z
      .union([z.string().url().max(2048), z.literal(""), z.null()])
      .optional(),
    type: z.enum(["FOOD", "DRINK", "OTHER"]).optional(),
    isAvailable: z.boolean().optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: "Provide at least one field to update.",
  });

export type CreateMenuItemInput = z.infer<typeof createMenuItemSchema>;
export type UpdateMenuItemInput = z.infer<typeof updateMenuItemSchema>;

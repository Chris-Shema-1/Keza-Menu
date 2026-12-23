import { z } from "zod";

const optionalText = (max: number) =>
  z.string().trim().max(max).nullable().optional();

export const updateRestaurantSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),

    email: z
      .union([z.string().trim().email().max(255), z.literal(""), z.null()])
      .optional(),

    phone: optionalText(30),

    description: optionalText(1000),

    address: optionalText(300),

    logoUrl: z
      .union([z.string().url().max(2048), z.literal(""), z.null()])
      .optional(),

    currency: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{3}$/)
      .transform((value) => value.toUpperCase())
      .optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: "Provide at least one field to update.",
  });

export type UpdateRestaurantInput = z.infer<typeof updateRestaurantSchema>;

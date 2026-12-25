import { z } from "zod";

export const adminLoginSchema = z.object({
  email: z.string().trim().email().max(255).transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128),
});

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const createRestaurantSchema = z.object({
  restaurantName: z.string().trim().min(2).max(100),
  slug: z.string().trim().min(2).max(80).regex(slugRegex, {
    message: "Slug must be lowercase letters, numbers and hyphens only.",
  }).optional(),
  email: z.string().trim().email().max(255).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  address: z.string().trim().max(300).optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable(),
  managerName: z.string().trim().min(2).max(100),
  managerEmail: z.string().trim().email().max(255).transform((v) => v.toLowerCase()),
  managerPassword: z.string().min(10).max(128),
});

export const updateRestaurantSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    email: z.string().trim().email().max(255).nullable().optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    address: z.string().trim().max(300).nullable().optional(),
    description: z.string().trim().max(1000).nullable().optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: "Provide at least one field to update.",
  });

export const statusSchema = z.object({
  isActive: z.boolean(),
});

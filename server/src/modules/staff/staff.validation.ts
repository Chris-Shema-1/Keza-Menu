import { z } from "zod";

export const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z
    .string()
    .trim()
    .email()
    .max(255)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(10).max(128),
  role: z.enum(["WAITER", "CHEF"]),
});

export const staffStatusSchema = z.object({
  isActive: z.boolean(),
});

export const staffRoleSchema = z.object({
  role: z.enum(["WAITER", "CHEF"]),
});

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type StaffStatusInput = z.infer<typeof staffStatusSchema>;
export type StaffRoleInput = z.infer<typeof staffRoleSchema>;

import { z } from "zod";

export const createTableSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    isActive: z.boolean().optional(),
  })
  .strict();

export const updateTableSchema = z
  .object({
    name: z.string().trim().min(1).max(40).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((d) => Object.keys(d).length > 0, {
    message: "Provide at least one field to update.",
  });

export type CreateTableInput = z.infer<typeof createTableSchema>;
export type UpdateTableInput = z.infer<typeof updateTableSchema>;

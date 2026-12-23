import { z } from "zod";

export const createGuestOrderSchema = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1).max(50),
        quantity: z.number().int().min(1).max(50),
        notes: z.string().trim().max(500).optional(),
      }),
    )
    .min(1)
    .max(50),
  notes: z.string().trim().max(500).optional(),
});

export type CreateGuestOrderInput = z.infer<typeof createGuestOrderSchema>;

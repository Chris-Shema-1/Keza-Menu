import { z } from "zod";

const decimalString = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, "Amount must be a positive decimal with up to 2 places.");

export const confirmPaymentSchema = z.object({
  amount: decimalString,
  method: z.enum(["CASH", "MOBILE_MONEY", "CARD", "OTHER"]),
});

export type ConfirmPaymentInput = z.infer<typeof confirmPaymentSchema>;

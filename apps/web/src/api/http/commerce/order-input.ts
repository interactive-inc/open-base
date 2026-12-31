import { z } from "zod"

export const orderInputSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.union([z.literal(0), z.literal(1)]),
  quotation_id: z.uuid().lowercase(),
  quotation_revision: z.number().int().min(2).max(2147483647),
  /** 見積の承認の申請番号。承認を省いて受注するなら null。 */
  application_number: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).nullable(),
  contract: z
    .strictObject({
      id: z.uuid().lowercase(),
      revision: z.number().int().positive().max(2147483647),
    })
    .nullable()
    .optional(),
  confirmation_reference: z.string().trim().min(1).max(300),
  status: z.enum(["confirmed", "cancelled"]),
  reason: z.string().trim().min(1).max(1000),
})

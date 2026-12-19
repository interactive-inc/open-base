import { z } from "zod"

export const opportunityCommandSchema = z
  .strictObject({
    id: z.uuid(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: z.string().trim().min(1).max(200),
    customer_id: z.uuid().nullable(),
    stage: z.enum(["lead", "qualified", "negotiating", "lost", "cancelled"]),
    expected_close_on: z.iso.date().nullable(),
    loss_reason: z.string().trim().min(1).max(1000).optional(),
    reason: z.string().trim().min(1).max(3000),
  })
  .refine(
    (item) => (item.stage === "lost") === (item.loss_reason !== undefined),
    "provide a loss reason only when lost",
  )
  .refine(
    (item) => item.customer_id !== null || !["qualified", "negotiating"].includes(item.stage),
    "a qualified opportunity requires a customer",
  )
export type OpportunityCommand = z.infer<typeof opportunityCommandSchema>

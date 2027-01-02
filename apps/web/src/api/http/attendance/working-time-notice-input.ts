import { z } from "zod"

const delivery = z.strictObject({
  at: z.iso.datetime({ precision: 3 }),
  evidence_id: z.uuid().lowercase(),
})

export const workingTimeNoticeInputSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative().max(2147483646),
  employee_id: z.string().regex(/^\S{1,128}$/),
  month: z.string().regex(/^(19|[2-9]\d)\d{2}-(0[1-9]|1[0-2])$/),
  shifts: z
    .array(z.strictObject({ id: z.uuid().lowercase(), revision: z.number().int().positive() }))
    .min(1)
    .max(500),
  employee_notice: delivery
    .extend({
      channel: z.enum(["electronic", "paper", "in_person", "other"]),
      outcome: z.enum(["delivered", "failed", "unknown"]),
      health_excess_ms: z.number().positive(),
    })
    .nullable(),
  physician_provision: delivery.nullable(),
  status: z.enum(["recorded", "voided"]),
  reason: z.enum(["calculated", "delivery", "correction", "cancelled"]),
})

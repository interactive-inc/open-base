import { z } from "zod"

export const responseCommandSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    reason: z.string().trim().min(1).max(500),
    survey_id: z.uuid().lowercase(),
    survey_revision: z.number().int().positive(),
    action: z.enum(["submit", "amend", "withdraw"]),
    answers: z.array(z.string().trim().min(1).max(1200)).max(20),
  })
  .refine((c) => (c.action === "withdraw") === (c.answers.length === 0))
export type ResponseCommand = z.infer<typeof responseCommandSchema>

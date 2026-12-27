import { z } from "zod"

/** 報告を分けるラベルの版。 */
export const feedbackLabelInputSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  name: z
    .string()
    .trim()
    .min(1)
    .max(40)
    .regex(/^[^\r\n]*$/),
})

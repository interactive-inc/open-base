import { ResponseChangeValue } from "@open-base/core/talent/survey/domain/values/response-change.value"
import { z } from "zod"

/** 調査への回答を変える依頼。 */
export const surveyResponseInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(500).optional(),
    survey_id: z.uuid().lowercase(),
    survey_revision: z.number().int().positive(),
    action: z.enum(["submit", "amend", "withdraw"]),
    answers: z.array(z.string().trim().min(1).max(1200)).max(20),
  })
  .refine((c) => (c.action === "withdraw") === (c.answers.length === 0))
  .refine(ResponseChangeValue.acceptsText, "individual_number_detected")

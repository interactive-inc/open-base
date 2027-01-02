import { SurveyChangeValue } from "@open-base/core/people/survey/domain/values/survey-change.value"
import { z } from "zod"

const label = z.string().trim().min(1).max(200)

/** 調査を変える依頼。 */
export const surveyInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(500).optional(),
    name: label,
    action: z.enum(["draft", "open", "close", "cancel"]),
    questions: z.array(label).min(1).max(20),
    participants: z
      .array(z.string().regex(/^\S{1,128}$/))
      .min(1)
      .max(90),
    deadline: z.iso.datetime({ precision: 3 }),
  })
  .refine(
    (c) =>
      new Set(c.questions).size === c.questions.length &&
      new Set(c.participants).size === c.participants.length,
  )
  .refine(SurveyChangeValue.acceptsText, "individual_number_detected")

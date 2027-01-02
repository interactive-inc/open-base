import { z } from "zod"
import { ApplicationChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/application-change.value"
import { RECRUITMENT_FREE_TEXT_GUIDANCE } from "@/api/http/talent/recruitment-free-text-guidance"
import { workingConditionsInputSchema } from "@/api/http/talent/working-conditions-input"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 選考を終えた日。求人の消去までの日数（最長3650日）を足しても、年が4桁に収まる範囲に限る。 */
const closedOn = date.refine((value) => value < "9990-01-01", "date out of range")

const employeeId = z.string().regex(/^\S{1,128}$/)

/** 候補者について書く自由記述。個人番号に見える数字の並びを拒否する。 */
const freeText = z
  .string()
  .trim()
  .min(1)
  .max(2000)
  .refine(
    (value) => !ApplicationChangeValue.containsIndividualNumber(value),
    "individual number is not collected",
  )

/**
 * 候補者の情報。氏名と連絡先と選考の覚え書きだけを持ち、法令が収集を禁じる項目の欄を持たない。
 */
const candidateSchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  email: z.email().max(254).nullable(),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9() -]{6,30}$/u)
    .nullable(),
  note: freeText.nullable().describe(RECRUITMENT_FREE_TEXT_GUIDANCE),
})

/** 面接の評価。評価した人が自分の名前で記録し、合否は別の版で人が決める。 */
const evaluationSchema = z.strictObject({
  stage: z.string().trim().min(1).max(100),
  evaluator_id: employeeId,
  recommendation: z.enum(["advance", "undecided", "not_advance"]),
  comment: freeText.nullable().describe(RECRUITMENT_FREE_TEXT_GUIDANCE),
  evaluated_on: date,
})

/** 内定で示す条件。募集の時の条件と違えば、版にその項目を残す。 */
const offerSchema = z.strictObject({
  conditions: workingConditionsInputSchema,
  starts_on: date,
  response_due_on: date.nullable(),
})

const changeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("applied") }),
  z.strictObject({ type: z.literal("evaluated") }),
  z.strictObject({ type: z.literal("advanced") }),
  z.strictObject({ type: z.literal("rejected") }),
  z.strictObject({ type: z.literal("withdrawn") }),
  z.strictObject({ type: z.literal("offer_proposed") }),
  z.strictObject({
    type: z.literal("offered"),
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("responded") }),
  z.strictObject({ type: z.literal("handed_over") }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("cancelled") }),
])

/** 候補者と応募の版を足す依頼。 */
export const recruitmentApplicationInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    posting_id: z.uuid().lowercase(),
    posting_revision: z.number().int().min(1).max(2147483647),
    candidate_id: z.uuid().lowercase(),
    documents: z
      .array(
        z.strictObject({
          attachment_id: z.uuid().lowercase(),
          sha256: z.string().regex(/^[a-f0-9]{64}$/),
        }),
      )
      .min(1)
      .max(10)
      .refine(
        (items) => new Set(items.map((item) => item.attachment_id)).size === items.length,
        "duplicate document",
      )
      .optional(),
    candidate: candidateSchema,
    applied_on: date,
    stage: z.string().trim().min(1).max(100),
    status: z.enum([
      "screening",
      "offer_proposed",
      "offered",
      "accepted",
      "handed_over",
      "rejected",
      "declined",
      "withdrawn",
      "cancelled",
    ]),
    evaluations: z.array(evaluationSchema).max(50),
    offer: offerSchema.nullable(),
    response: z
      .strictObject({
        answer: z.enum(["accepted", "declined"]),
        responded_on: date,
      })
      .nullable(),
    closed_on: closedOn.nullable(),
    handover: z
      .strictObject({
        employee_id: employeeId,
        handed_over_on: date,
      })
      .nullable(),
    change: changeSchema,
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(ApplicationChangeValue.isConsistent, "inconsistent application")

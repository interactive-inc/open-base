import { z } from "zod"
import { FREE_TEXT_GUIDANCE, freeText } from "@open-base/core/talent/recruitment/domain/free-text"
import { workingConditionsSchema } from "@open-base/core/talent/recruitment/domain/working-conditions"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const employeeId = z.uuid().lowercase()

/**
 * 候補者の情報。氏名と連絡先と選考の覚え書きだけを持ち、法令が収集を禁じる項目の欄を持たない。
 */
export const candidateSchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  email: z.email().max(254).nullable(),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9() -]{6,30}$/u)
    .nullable(),
  note: freeText(2000).nullable().describe(FREE_TEXT_GUIDANCE),
})

/** 面接の評価。評価した人が自分の名前で記録し、合否は別の版で人が決める。 */
export const evaluationSchema = z.strictObject({
  stage: z.string().trim().min(1).max(100),
  evaluator_id: employeeId,
  recommendation: z.enum(["advance", "undecided", "not_advance"]),
  comment: freeText(2000).nullable().describe(FREE_TEXT_GUIDANCE),
  evaluated_on: date,
})

/** 内定で示す条件。募集の時の条件と違えば、版にその項目を残す。 */
export const offerSchema = z.strictObject({
  conditions: workingConditionsSchema,
  starts_on: date,
  response_due_on: date.nullable(),
})

const change = z.discriminatedUnion("type", [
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

export const APPLICATION_STATUSES = [
  "screening",
  "offer_proposed",
  "offered",
  "accepted",
  "handed_over",
  "rejected",
  "declined",
  "withdrawn",
  "cancelled",
] as const
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number]

/** 選考を終えた状態。消去の期限はこの状態になった日から数える。 */
export const CLOSED_STATUSES: readonly ApplicationStatus[] = [
  "rejected",
  "declined",
  "withdrawn",
  "cancelled",
]
const OFFER_STATUSES: readonly ApplicationStatus[] = [
  "offer_proposed",
  "offered",
  "accepted",
  "handed_over",
]
const STATUS_BY_CHANGE: Readonly<Record<string, readonly ApplicationStatus[]>> = {
  applied: ["screening"],
  evaluated: ["screening"],
  advanced: ["screening"],
  rejected: ["rejected"],
  withdrawn: ["withdrawn"],
  offer_proposed: ["offer_proposed"],
  offered: ["offered"],
  responded: ["accepted", "declined"],
  handed_over: ["handed_over"],
  corrected: [
    "screening",
    "offer_proposed",
    "offered",
    "accepted",
    "rejected",
    "declined",
    "withdrawn",
    "cancelled",
  ],
  cancelled: ["cancelled"],
}

/**
 * 候補者と一件の応募の版。同じ人が別の求人に応募したら別の応募にし、`candidate_id` で結び付ける。
 * 消去は候補者の単位で行う。
 */
export const applicationFieldsSchema = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().min(0).max(2147483646),
  posting_id: z.uuid().lowercase(),
  posting_revision: z.number().int().min(1).max(2147483647),
  candidate_id: z.uuid().lowercase(),
  candidate: candidateSchema,
  applied_on: date,
  stage: z.string().trim().min(1).max(100),
  status: z.enum(APPLICATION_STATUSES),
  evaluations: z.array(evaluationSchema).max(50),
  offer: offerSchema.nullable(),
  response: z
    .strictObject({ answer: z.enum(["accepted", "declined"]), responded_on: date })
    .nullable(),
  closed_on: date.nullable(),
  handover: z.strictObject({ employee_id: employeeId, handed_over_on: date }).nullable(),
  change,
  reason: z.string().trim().min(1).max(1000),
})
type ApplicationFields = z.infer<typeof applicationFieldsSchema>

/** 一つの版の中で成り立つ規則。版をまたぐ規則は `ApplicationEntity` が持つ。 */
export function isConsistentApplication(application: ApplicationFields) {
  const { status, response, closed_on, offer, handover } = application
  const responded = status === "accepted" || status === "handed_over" || status === "declined"
  return (
    (STATUS_BY_CHANGE[application.change.type] ?? []).includes(status) &&
    CLOSED_STATUSES.includes(status) === (closed_on !== null) &&
    (closed_on === null || closed_on >= application.applied_on) &&
    (!OFFER_STATUSES.includes(status) || offer !== null) &&
    responded === (response !== null) &&
    (response === null || (response.answer === "declined") === (status === "declined")) &&
    (status !== "declined" || closed_on === response?.responded_on) &&
    (status === "handed_over") === (handover !== null) &&
    application.evaluations.every((evaluation) => evaluation.evaluated_on >= application.applied_on)
  )
}

export const applicationCommandSchema = applicationFieldsSchema.refine(
  isConsistentApplication,
  "inconsistent application",
)
export type ApplicationCommand = z.infer<typeof applicationCommandSchema>

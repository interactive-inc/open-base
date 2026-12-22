import { z } from "zod"
import { freeTextRules } from "@open-base/core/talent/recruitment/lib/free-text-rules"
import { workingConditionsRules } from "@open-base/core/talent/recruitment/lib/working-conditions-rules"

export type ApplicationStatus = (typeof ApplicationChangeValue.APPLICATION_STATUSES)[number]
type ApplicationFields = z.infer<typeof ApplicationChangeValue.applicationFieldsSchema>

export type Offer = z.infer<typeof ApplicationChangeValue.offerSchema>

type Props = Readonly<{
  id: string
  expected_revision: number
  posting_id: string
  posting_revision: number
  candidate_id: string
  candidate: { name: string; email: string | null; phone: string | null; note: string | null }
  applied_on: string
  stage: string
  status:
    | "cancelled"
    | "withdrawn"
    | "screening"
    | "offer_proposed"
    | "offered"
    | "accepted"
    | "handed_over"
    | "rejected"
    | "declined"
  evaluations: {
    stage: string
    evaluator_id: string
    recommendation: "advance" | "undecided" | "not_advance"
    comment: string | null
    evaluated_on: string
  }[]
  offer: {
    conditions: {
      employer: string
      duties: string
      duties_scope: string
      work_place: string
      work_place_scope: string
      contract:
        | { type: "indefinite" }
        | {
            type: "fixed"
            term: string
            renewal: string
            renewal_limit: string | null
            conversion: string | null
          }
      part_time: boolean
      dispatch: boolean
      trial_period: string | null
      hours: string
      holidays: string
      wages: string
      insurance: string
      smoking: string
      non_regular: {
        pay_raise: boolean
        retirement_allowance: boolean
        bonus: boolean
        consultation_contact: string
        treatment_explanation: string
      } | null
    }
    starts_on: string
    response_due_on: string | null
  } | null
  response: { answer: "accepted" | "declined"; responded_on: string } | null
  closed_on: string | null
  handover: { employee_id: string; handed_over_on: string } | null
  change:
    | { type: "applied" }
    | { type: "evaluated" }
    | { type: "advanced" }
    | { type: "rejected" }
    | { type: "withdrawn" }
    | { type: "offer_proposed" }
    | { type: "offered"; application_number: number }
    | { type: "responded" }
    | { type: "handed_over" }
    | { type: "corrected" }
    | { type: "cancelled" }
  reason: string
}>

export class ApplicationChangeValue {
  readonly id
  readonly expected_revision
  readonly posting_id
  readonly posting_revision
  readonly candidate_id
  readonly candidate
  readonly applied_on
  readonly stage
  readonly status
  readonly evaluations
  readonly offer
  readonly response
  readonly closed_on
  readonly handover
  readonly change
  readonly reason

  constructor(props: Props) {
    const value = ApplicationChangeValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.posting_id = value.posting_id
    this.posting_revision = value.posting_revision
    this.candidate_id = value.candidate_id
    this.candidate = value.candidate
    this.applied_on = value.applied_on
    this.stage = value.stage
    this.status = value.status
    this.evaluations = value.evaluations
    this.offer = value.offer
    this.response = value.response
    this.closed_on = value.closed_on
    this.handover = value.handover
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }

  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  private static readonly employeeId = z.uuid().lowercase()

  /**
   * 候補者の情報。氏名と連絡先と選考の覚え書きだけを持ち、法令が収集を禁じる項目の欄を持たない。
   */
  static readonly candidateSchema = z.strictObject({
    name: z.string().trim().min(1).max(200),
    email: z.email().max(254).nullable(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9() -]{6,30}$/u)
      .nullable(),
    note: freeTextRules.freeText(2000).nullable().describe(freeTextRules.FREE_TEXT_GUIDANCE),
  })

  /** 面接の評価。評価した人が自分の名前で記録し、合否は別の版で人が決める。 */
  static readonly evaluationSchema = z.strictObject({
    stage: z.string().trim().min(1).max(100),
    evaluator_id: ApplicationChangeValue.employeeId,
    recommendation: z.enum(["advance", "undecided", "not_advance"]),
    comment: freeTextRules.freeText(2000).nullable().describe(freeTextRules.FREE_TEXT_GUIDANCE),
    evaluated_on: ApplicationChangeValue.date,
  })

  /** 内定で示す条件。募集の時の条件と違えば、版にその項目を残す。 */
  static readonly offerSchema = z.strictObject({
    conditions: workingConditionsRules.schema,
    starts_on: ApplicationChangeValue.date,
    response_due_on: ApplicationChangeValue.date.nullable(),
  })

  private static readonly change = z.discriminatedUnion("type", [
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

  static readonly APPLICATION_STATUSES = [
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

  /** 選考を終えた状態。消去の期限はこの状態になった日から数える。 */
  static readonly CLOSED_STATUSES: readonly ApplicationStatus[] = [
    "rejected",
    "declined",
    "withdrawn",
    "cancelled",
  ]

  private static readonly OFFER_STATUSES: readonly ApplicationStatus[] = [
    "offer_proposed",
    "offered",
    "accepted",
    "handed_over",
  ]

  private static readonly STATUS_BY_CHANGE: Readonly<Record<string, readonly ApplicationStatus[]>> =
    {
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
  static readonly applicationFieldsSchema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    posting_id: z.uuid().lowercase(),
    posting_revision: z.number().int().min(1).max(2147483647),
    candidate_id: z.uuid().lowercase(),
    candidate: ApplicationChangeValue.candidateSchema,
    applied_on: ApplicationChangeValue.date,
    stage: z.string().trim().min(1).max(100),
    status: z.enum(ApplicationChangeValue.APPLICATION_STATUSES),
    evaluations: z.array(ApplicationChangeValue.evaluationSchema).max(50),
    offer: ApplicationChangeValue.offerSchema.nullable(),
    response: z
      .strictObject({
        answer: z.enum(["accepted", "declined"]),
        responded_on: ApplicationChangeValue.date,
      })
      .nullable(),
    closed_on: ApplicationChangeValue.date.nullable(),
    handover: z
      .strictObject({
        employee_id: ApplicationChangeValue.employeeId,
        handed_over_on: ApplicationChangeValue.date,
      })
      .nullable(),
    change: ApplicationChangeValue.change,
    reason: z.string().trim().min(1).max(1000),
  })

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `ApplicationEntity` が持つ。 */
  static isConsistentApplication(this: void, application: ApplicationFields) {
    const status = application.status
    const response = application.response
    const closed_on = application.closed_on
    const offer = application.offer
    const handover = application.handover
    const responded = status === "accepted" || status === "handed_over" || status === "declined"

    return (
      (ApplicationChangeValue.STATUS_BY_CHANGE[application.change.type] ?? []).includes(status) &&
      ApplicationChangeValue.CLOSED_STATUSES.includes(status) === (closed_on !== null) &&
      (closed_on === null || closed_on >= application.applied_on) &&
      (!ApplicationChangeValue.OFFER_STATUSES.includes(status) || offer !== null) &&
      responded === (response !== null) &&
      (response === null || (response.answer === "declined") === (status === "declined")) &&
      (status !== "declined" || closed_on === response?.responded_on) &&
      (status === "handed_over") === (handover !== null) &&
      application.evaluations.every(
        (evaluation) => evaluation.evaluated_on >= application.applied_on,
      )
    )
  }

  static readonly schema = ApplicationChangeValue.applicationFieldsSchema.refine(
    ApplicationChangeValue.isConsistentApplication,
    "inconsistent application",
  )
}

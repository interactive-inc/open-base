import { WorkingConditionsValue } from "@open-base/core/talent/recruitment/domain/values/working-conditions.value"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  posting_id: string
  posting_revision: number
  candidate_id: string
  documents?: { attachment_id: string; sha256: string }[] | undefined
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

type Status = Props["status"]

/** 選考を終えた状態。消去の期限はこの状態になった日から数える。 */
const CLOSED_STATUSES: readonly Status[] = ["rejected", "declined", "withdrawn", "cancelled"]

const OFFER_STATUSES: readonly Status[] = ["offer_proposed", "offered", "accepted", "handed_over"]

const STATUS_BY_CHANGE: Readonly<Record<string, readonly Status[]>> = {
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

/** 12桁の数字の並び。区切りに空白とハイフンを許す。個人番号の紛れ込みを見つける。 */
const INDIVIDUAL_NUMBER = /(?<!\d)\d{4}[\s-]?\d{4}[\s-]?\d{4}(?!\d)/u

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 選考を終えた日。求人の消去までの日数（最長3650日）を足しても、年が4桁に収まる範囲に限る。 */
const closedOn = date.refine((value) => value < "9990-01-01", "date out of range")

const employeeId = z.uuid().lowercase()

/** 候補者について書く自由記述。個人番号に見える数字の並びを拒否する。 */
const freeText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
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
  note: freeText(2000).nullable(),
})

/** 面接の評価。評価した人が自分の名前で記録し、合否は別の版で人が決める。 */
const evaluationSchema = z.strictObject({
  stage: z.string().trim().min(1).max(100),
  evaluator_id: employeeId,
  recommendation: z.enum(["advance", "undecided", "not_advance"]),
  comment: freeText(2000).nullable(),
  evaluated_on: date,
})

/** 内定で示す日付。条件は `WorkingConditionsValue` が確かめる。募集の時の条件と違えば、版にその項目を残す。 */
const offerSchema = z.strictObject({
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

const schema = z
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
  .refine((value) => ApplicationChangeValue.isConsistent(value), "inconsistent application")

/**
 * 候補者と一件の応募の版。同じ人が別の求人に応募したら別の応募にし、`candidate_id` で結び付ける。
 * 消去は候補者の単位で行う。
 */
export class ApplicationChangeValue {
  readonly id
  readonly expected_revision
  readonly posting_id
  readonly posting_revision
  declare readonly documents?: Props["documents"]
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
    const value = schema.parse({
      ...props,
      offer: props.offer === null ? null : omitKeys(props.offer, ["conditions"]),
    })

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.posting_id = value.posting_id
    this.posting_revision = value.posting_revision
    this.candidate_id = value.candidate_id

    if (value.documents) {
      this.documents = value.documents
    }

    this.candidate = value.candidate
    this.applied_on = value.applied_on
    this.stage = value.stage
    this.status = value.status
    this.evaluations = value.evaluations

    this.offer =
      props.offer === null || value.offer === null
        ? null
        : { conditions: new WorkingConditionsValue(props.offer.conditions), ...value.offer }

    this.response = value.response
    this.closed_on = value.closed_on
    this.handover = value.handover
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: ApplicationChangeValue) {
    return sameJson(this, other)
  }

  /** 選考を終えた版か。消去の期限はこの状態になった日から数える。 */
  get isClosed() {
    return ApplicationChangeValue.isClosedStatus(this.status)
  }

  static isClosedStatus(this: void, status: Status) {
    return CLOSED_STATUSES.includes(status)
  }

  /** 個人番号に見える数字の並びを含むか。選考の段階では個人番号を集めない（番号法15条、20条）。 */
  static containsIndividualNumber(this: void, value: string) {
    return INDIVIDUAL_NUMBER.test(value)
  }

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `ApplicationEntity` が持つ。 */
  static isConsistent(
    this: void,
    application: Readonly<{
      applied_on: string
      status: Status
      evaluations: readonly Readonly<{ evaluated_on: string }>[]
      offer: object | null
      response: Readonly<{ answer: "accepted" | "declined"; responded_on: string }> | null
      closed_on: string | null
      handover: object | null
      change: Readonly<{ type: string }>
    }>,
  ) {
    const responded =
      application.status === "accepted" ||
      application.status === "handed_over" ||
      application.status === "declined"

    return (
      (STATUS_BY_CHANGE[application.change.type] ?? []).includes(application.status) &&
      CLOSED_STATUSES.includes(application.status) === (application.closed_on !== null) &&
      (application.closed_on === null || application.closed_on >= application.applied_on) &&
      (!OFFER_STATUSES.includes(application.status) || application.offer !== null) &&
      responded === (application.response !== null) &&
      (application.response === null ||
        (application.response.answer === "declined") === (application.status === "declined")) &&
      (application.status !== "declined" ||
        application.closed_on === application.response?.responded_on) &&
      (application.status === "handed_over") === (application.handover !== null) &&
      application.evaluations.every(
        (evaluation) => evaluation.evaluated_on >= application.applied_on,
      )
    )
  }
}

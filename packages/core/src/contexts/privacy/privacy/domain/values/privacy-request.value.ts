import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = (max: number) => z.string().trim().min(1).max(max)
/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")
/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .min(1)
    .max(max)
    .refine((values) => hasUniqueKeys(values, (value) => JSON.stringify(value)), "duplicate")

/**
 * 請求の種類。開示（33条）、訂正・追加・削除（34条）、利用の停止（35条1項）、消去（35条1項）、第三者への提供の停止
 * （35条3項）、第三者提供の記録の開示（33条5項）。
 */
const PRIVACY_REQUEST_KINDS = [
  "disclosure",
  "correction",
  "suspension",
  "erasure",
  "third_party_stop",
  "provision_record_disclosure",
] as const

/** 請求の状態。受付、本人確認中、対応中、対応済み、一部の対応、拒否、取り下げ。 */
const PRIVACY_REQUEST_STATUSES = [
  "received",
  "verifying",
  "in_progress",
  "responded",
  "partially_responded",
  "refused",
  "withdrawn",
] as const

/** 応じない部分を含む終わり方。Systemの承認を要する。 */
const PRIVACY_NON_COMPLIANCE_STATUSES = ["refused", "partially_responded"] as const

/** 対象のデータの区分。本人の識別、連絡先、雇用、問い合わせ、取引、第三者提供の記録、その他。 */
const PRIVACY_DATA_CATEGORIES = [
  "identity",
  "contact",
  "employment",
  "inquiry",
  "transaction",
  "provision_record",
  "health",
  "other",
] as const

/**
 * 請求者。社外の人物、従業員、台帳にいない人のどれか。台帳にいない人は、名乗った名前と連絡先を受け取ったまま残し、
 * 名前の一致で人物や従業員に結び付けない。
 */
const privacyRequesterSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("person"), person_id: id }),
  z.strictObject({ type: z.literal("employee"), employee_id: z.string().regex(/^\S{1,128}$/) }),
  z.strictObject({
    type: z.literal("unknown"),
    name: asGiven(200),
    contact: asGiven(500).nullable(),
  }),
])

/**
 * 代理人。法定代理人（未成年者の親権者、成年後見人など）か、本人が委任した代理人。代理の権限を示す書類の種類を持つ。
 * 書類が本物かどうかは判定しない。
 */
const privacyAgentSchema = z.strictObject({
  kind: z.enum(["legal_representative", "delegated_agent"]),
  name: asGiven(200),
  authority_evidence: z.enum([
    "family_register",
    "guardianship_registration",
    "power_of_attorney",
    "other",
  ]),
})

/**
 * 請求の版。種類、請求者、代理人、受け付けた日時は最初の版から変えない。期限は利用者が決めた日で、法定の期限を
 * 計算しない。応じない部分を含めて終えるときは、前の版で終わり方と理由を `proposal` に書き、その版をSystemの申請で
 * 承認してから、承認の番号を付けて終える。
 */
const schema = z.strictObject({
  id,
  expected_revision: revision,
  kind: z.enum(PRIVACY_REQUEST_KINDS),
  requester: privacyRequesterSchema,
  agent: privacyAgentSchema.nullable(),
  scope: z.strictObject({
    description: text(3000),
    categories: distinct(z.enum(PRIVACY_DATA_CATEGORIES), PRIVACY_DATA_CATEGORIES.length),
  }),
  received_at: z.iso.datetime({ offset: true }),
  due_on: date.nullable(),
  status: z.enum(PRIVACY_REQUEST_STATUSES),
  /** 応じない部分を含めて終えるときの案。承認に回す版で書く。 */
  proposal: z
    .strictObject({
      status: z.enum(PRIVACY_NON_COMPLIANCE_STATUSES),
      non_compliance_reason: text(3000),
    })
    .nullable(),
  /** 終えた版で、本人に伝えた内容の要約と、応じなかった理由と、承認の番号を持つ。 */
  response: z
    .strictObject({
      summary: text(3000),
      non_compliance_reason: text(3000).nullable(),
      application_number: z.number().int().positive().max(2147483647).nullable(),
    })
    .nullable(),
  reason: text(3000),
})

type Props = Readonly<{
  id: string
  expected_revision: number
  kind:
    | "disclosure"
    | "correction"
    | "suspension"
    | "erasure"
    | "third_party_stop"
    | "provision_record_disclosure"
  requester:
    | { type: "person"; person_id: string }
    | { type: "employee"; employee_id: string }
    | { type: "unknown"; name: string; contact: string | null }
  agent: {
    kind: "legal_representative" | "delegated_agent"
    name: string
    authority_evidence:
      | "family_register"
      | "guardianship_registration"
      | "power_of_attorney"
      | "other"
  } | null
  scope: {
    description: string
    categories: (
      | "contact"
      | "other"
      | "identity"
      | "employment"
      | "inquiry"
      | "transaction"
      | "provision_record"
      | "health"
    )[]
  }
  received_at: string
  due_on: string | null
  status:
    | "received"
    | "verifying"
    | "in_progress"
    | "responded"
    | "partially_responded"
    | "refused"
    | "withdrawn"
  proposal: { status: "partially_responded" | "refused"; non_compliance_reason: string } | null
  response: {
    summary: string
    non_compliance_reason: string | null
    application_number: number | null
  } | null
  reason: string
}>

export class PrivacyRequestValue {
  /** 応じない部分を含む終わり方。Systemの承認を要する。 */
  private static readonly NON_COMPLIANCE: ReadonlyArray<string> = PRIVACY_NON_COMPLIANCE_STATUSES

  readonly id
  readonly expected_revision
  readonly kind
  readonly requester
  readonly agent
  readonly scope
  readonly received_at
  readonly due_on
  readonly status
  readonly proposal
  readonly response
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.kind = value.kind
    this.requester = value.requester
    this.agent = value.agent
    this.scope = value.scope
    this.received_at = value.received_at
    this.due_on = value.due_on
    this.status = value.status
    this.proposal = value.proposal
    this.response = value.response
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 応じない部分を含めて終える版か。 */
  get isNonCompliance() {
    return PrivacyRequestValue.NON_COMPLIANCE.includes(this.status)
  }
}

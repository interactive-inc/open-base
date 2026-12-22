import { z } from "zod"
import { privacyFieldsRules } from "@open-base/core/compliance/privacy/lib/privacy-fields-rules"

export type PrivacyRequestKind = (typeof PrivacyRequestValue.PRIVACY_REQUEST_KINDS)[number]

export type PrivacyRequestStatus = (typeof PrivacyRequestValue.PRIVACY_REQUEST_STATUSES)[number]

export type PrivacyNonComplianceStatus =
  (typeof PrivacyRequestValue.PRIVACY_NON_COMPLIANCE_STATUSES)[number]

export type PrivacyRequester = z.infer<typeof PrivacyRequestValue.privacyRequesterSchema>

export type PrivacyRequestChange = Props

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
    const value = PrivacyRequestValue.schema.parse(props)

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

  /**
   * 請求の種類。開示（33条）、訂正・追加・削除（34条）、利用の停止（35条1項）、消去（35条1項）、第三者への提供の停止
   * （35条3項）、第三者提供の記録の開示（33条5項）。
   */
  static readonly PRIVACY_REQUEST_KINDS = [
    "disclosure",
    "correction",
    "suspension",
    "erasure",
    "third_party_stop",
    "provision_record_disclosure",
  ] as const

  /** 請求の状態。受付、本人確認中、対応中、対応済み、一部の対応、拒否、取り下げ。 */
  static readonly PRIVACY_REQUEST_STATUSES = [
    "received",
    "verifying",
    "in_progress",
    "responded",
    "partially_responded",
    "refused",
    "withdrawn",
  ] as const

  /** 応じない部分を含む終わり方。Systemの承認を要する。 */
  static readonly PRIVACY_NON_COMPLIANCE_STATUSES = ["refused", "partially_responded"] as const

  /** 対象のデータの区分。本人の識別、連絡先、雇用、問い合わせ、取引、第三者提供の記録、その他。 */
  static readonly PRIVACY_DATA_CATEGORIES = [
    "identity",
    "contact",
    "employment",
    "inquiry",
    "transaction",
    "provision_record",
    "other",
  ] as const

  /**
   * 請求者。社外の人物、従業員、台帳にいない人のどれか。台帳にいない人は、名乗った名前と連絡先を受け取ったまま残し、
   * 名前の一致で人物や従業員に結び付けない。
   */
  static readonly privacyRequesterSchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("person"), person_id: privacyFieldsRules.id }),
    z.strictObject({ type: z.literal("employee"), employee_id: privacyFieldsRules.id }),
    z.strictObject({
      type: z.literal("unknown"),
      name: privacyFieldsRules.asGiven(200),
      contact: privacyFieldsRules.asGiven(500).nullable(),
    }),
  ])

  /**
   * 代理人。法定代理人（未成年者の親権者、成年後見人など）か、本人が委任した代理人。代理の権限を示す書類の種類を持つ。
   * 書類が本物かどうかは判定しない。
   */
  static readonly privacyAgentSchema = z.strictObject({
    kind: z.enum(["legal_representative", "delegated_agent"]),
    name: privacyFieldsRules.asGiven(200),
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
  static readonly schema = z.strictObject({
    id: privacyFieldsRules.id,
    expected_revision: privacyFieldsRules.revision,
    kind: z.enum(PrivacyRequestValue.PRIVACY_REQUEST_KINDS),
    requester: PrivacyRequestValue.privacyRequesterSchema,
    agent: PrivacyRequestValue.privacyAgentSchema.nullable(),
    scope: z.strictObject({
      description: privacyFieldsRules.text(3000),
      categories: privacyFieldsRules.distinct(
        z.enum(PrivacyRequestValue.PRIVACY_DATA_CATEGORIES),
        PrivacyRequestValue.PRIVACY_DATA_CATEGORIES.length,
      ),
    }),
    received_at: z.iso.datetime({ offset: true }),
    due_on: privacyFieldsRules.date.nullable(),
    status: z.enum(PrivacyRequestValue.PRIVACY_REQUEST_STATUSES),
    /** 応じない部分を含めて終えるときの案。承認に回す版で書く。 */
    proposal: z
      .strictObject({
        status: z.enum(PrivacyRequestValue.PRIVACY_NON_COMPLIANCE_STATUSES),
        non_compliance_reason: privacyFieldsRules.text(3000),
      })
      .nullable(),
    /** 終えた版で、本人に伝えた内容の要約と、応じなかった理由と、承認の番号を持つ。 */
    response: z
      .strictObject({
        summary: privacyFieldsRules.text(3000),
        non_compliance_reason: privacyFieldsRules.text(3000).nullable(),
        application_number: z.number().int().positive().max(2147483647).nullable(),
      })
      .nullable(),
    reason: privacyFieldsRules.reason,
  })
}

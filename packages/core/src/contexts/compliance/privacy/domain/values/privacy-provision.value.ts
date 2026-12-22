import { z } from "zod"
import { privacyFieldsRules } from "@open-base/core/compliance/privacy/lib/privacy-fields-rules"

export type PrivacyRecordingMethod =
  (typeof PrivacyProvisionValue.PRIVACY_RECORDING_METHODS)[number]

export type PrivacyProvisionChange = Props

export type StoredPrivacyProvision = z.infer<
  typeof PrivacyProvisionValue.storedPrivacyProvisionSchema
>

type Props = Readonly<{
  id: string
  expected_revision: number
  direction: "received" | "provided"
  counterparty:
    | { type: "organization"; organization_id: string }
    | { type: "person"; person_id: string }
    | { type: "text"; name: string; address: string | null }
  counterparty_representative: string | null
  country: string
  subjects: (
    | { type: "person"; person_id: string }
    | { type: "employee"; employee_id: string }
    | { type: "text"; description: string }
  )[]
  data_items: string[]
  legal_basis: "other" | "consent" | "opt_out" | "statutory_exception"
  recording_method: "each" | "bulk" | "contract"
  contract_reference: string | null
  first_provided_on: string
  last_provided_on: string
  acquisition: { method: "other" | "declaration" | "document"; description: string } | null
  opt_out_published: boolean | null
  reason: string
}>

export class PrivacyProvisionValue {
  readonly id
  readonly expected_revision
  readonly direction
  readonly counterparty
  readonly counterparty_representative
  readonly country
  readonly subjects
  readonly data_items
  readonly legal_basis
  readonly recording_method
  readonly contract_reference
  readonly first_provided_on
  readonly last_provided_on
  readonly acquisition
  readonly opt_out_published
  readonly reason

  constructor(props: Props) {
    const value = PrivacyProvisionValue.schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.direction = value.direction
    this.counterparty = value.counterparty
    this.counterparty_representative = value.counterparty_representative
    this.country = value.country
    this.subjects = value.subjects
    this.data_items = value.data_items
    this.legal_basis = value.legal_basis
    this.recording_method = value.recording_method
    this.contract_reference = value.contract_reference
    this.first_provided_on = value.first_provided_on
    this.last_provided_on = value.last_provided_on
    this.acquisition = value.acquisition
    this.opt_out_published = value.opt_out_published
    this.reason = value.reason
    Object.freeze(this)
  }

  /** 第三者提供と受領の相手。社外の組織か人物か、台帳にいない相手の名前と住所。 */
  private static readonly counterpartySchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("organization"), organization_id: privacyFieldsRules.id }),
    z.strictObject({ type: z.literal("person"), person_id: privacyFieldsRules.id }),
    z.strictObject({
      type: z.literal("text"),
      name: privacyFieldsRules.asGiven(200),
      address: privacyFieldsRules.asGiven(500).nullable(),
    }),
  ])

  /** 記録の本人。社外の人物、従業員か、本人を特定するに足りる事項の文字。 */
  static readonly privacyProvisionSubjectSchema = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("person"), person_id: privacyFieldsRules.id }),
    z.strictObject({ type: z.literal("employee"), employee_id: privacyFieldsRules.id }),
    z.strictObject({ type: z.literal("text"), description: privacyFieldsRules.asGiven(500) }),
  ])

  /**
   * 提供の根拠。本人の同意（27条1項、28条1項）、オプトアウトの届出による提供（27条2項）、法令に基づくなどの例外
   * （27条1項各号）、その他。例外による提供は記録の義務が無いが、記録してもよい。
   */
  static readonly PRIVACY_LEGAL_BASES = [
    "consent",
    "opt_out",
    "statutory_exception",
    "other",
  ] as const

  /**
   * 記録の作り方（施行規則19条、23条）。提供のたびに作る（each）、継続か反復の提供を一括して作る（bulk）、本人への物品
   * か役務の提供に関する契約書などで代える（contract）。
   */
  static readonly PRIVACY_RECORDING_METHODS = ["each", "bulk", "contract"] as const

  /**
   * 第三者提供（provided）と第三者からの受領（received）の記録の版。向きは最初の版から変えない。受領では、提供者が
   * どう取得したかの確認（法30条1項2号、施行規則22条）を持つ。保存の期限は施行規則21条と25条で計算して保存する。
   */
  static readonly schema = z.strictObject({
    id: privacyFieldsRules.id,
    expected_revision: privacyFieldsRules.revision,
    direction: z.enum(["provided", "received"]),
    counterparty: PrivacyProvisionValue.counterpartySchema,
    /** 相手が法人のときの代表者の氏名。 */
    counterparty_representative: privacyFieldsRules.asGiven(200).nullable(),
    /** 相手の所在国。ISO 3166-1 の2文字。 */
    country: z.string().regex(/^[A-Z]{2}$/u),
    subjects: privacyFieldsRules.distinct(PrivacyProvisionValue.privacyProvisionSubjectSchema, 100),
    data_items: privacyFieldsRules.distinct(privacyFieldsRules.text(200), 50),
    legal_basis: z.enum(PrivacyProvisionValue.PRIVACY_LEGAL_BASES),
    recording_method: z.enum(PrivacyProvisionValue.PRIVACY_RECORDING_METHODS),
    /** 記録に代えた契約書などの参照。契約書で代えたときだけ持つ。 */
    contract_reference: privacyFieldsRules.text(500).nullable(),
    first_provided_on: privacyFieldsRules.date,
    last_provided_on: privacyFieldsRules.date,
    /** 受領で、提供者が個人データを取得した経緯を確かめた方法と内容。 */
    acquisition: z
      .strictObject({
        method: z.enum(["declaration", "document", "other"]),
        description: privacyFieldsRules.text(3000),
      })
      .nullable(),
    /** オプトアウトによる受領で、提供者の届出が公表されていることを確かめたか。 */
    opt_out_published: z.boolean().nullable(),
    reason: privacyFieldsRules.reason,
  })

  /** 保存した記録の版。保存の期限を持つ。 */
  static readonly storedPrivacyProvisionSchema = PrivacyProvisionValue.schema.extend({
    retain_until: privacyFieldsRules.date,
  })
}

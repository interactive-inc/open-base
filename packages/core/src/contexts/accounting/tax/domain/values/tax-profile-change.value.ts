import { z } from "zod"
import { taxLineRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-line-rules"
import { taxRatioRules } from "@open-base/core/accounting/tax/lib/consumption-tax/tax-ratio-rules"

type TaxProfileFields = z.infer<typeof TaxProfileChangeValue.fieldsSchema>
type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  subject:
    | { type: "self" }
    | {
        type: "counterparty"
        counterparty_id: string
        counterparty_revision: number
        counterparty_name: string
      }
  taxable: "unknown" | "taxable" | "exempt"
  registrations: { number: string; effective_on: string; expires_on: string | null }[]
  confirmation: {
    checked_on: string
    source: "invoice" | "public_registry" | "declaration"
    note: string | null
  } | null
  invoice_rounding: "floor" | "ceil" | "half_up" | null
  status: "active" | "voided"
  change: { type: "registered" } | { type: "updated" } | { type: "corrected" } | { type: "voided" }
  reason: string
}>
export type TaxRegistration = z.infer<typeof TaxProfileChangeValue.registrationSchema>

export class TaxProfileChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly subject
  readonly taxable
  readonly registrations
  readonly confirmation
  readonly invoice_rounding
  readonly status
  readonly change
  readonly reason

  constructor(props: Props) {
    const fields = TaxProfileChangeValue.schema.parse(props)

    this.id = fields.id
    this.expected_revision = fields.expected_revision
    this.name = fields.name
    this.subject = fields.subject
    this.taxable = fields.taxable
    this.registrations = fields.registrations
    this.confirmation = fields.confirmation
    this.invoice_rounding = fields.invoice_rounding
    this.status = fields.status
    this.change = fields.change
    this.reason = fields.reason
    Object.freeze(this)
  }

  private static readonly text = z.string().trim().min(1).max(200)
  private static readonly note = z.string().trim().min(1).max(1000)

  /**
   * 適格請求書発行事業者の登録の期間。`expires_on` は登録の効力を失う日で、その日から登録が無い。
   * 番号は T と13桁の数字の形だけを確かめ、実在するかは公表サイトで確かめた結果として `confirmation` に残す。
   */
  static readonly registrationSchema = z
    .strictObject({
      number: z.string().regex(/^T\d{13}$/),
      effective_on: taxLineRules.taxDateSchema,
      expires_on: taxLineRules.taxDateSchema.nullable(),
    })
    .refine((value) => value.expires_on === null || value.effective_on < value.expires_on, {
      message: "registration expires before it takes effect",
    })

  private static readonly subject = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("self") }),
    z.strictObject({
      type: z.literal("counterparty"),
      counterparty_id: z.uuid(),
      counterparty_revision: z.number().int().min(1).max(2147483647),
      counterparty_name: TaxProfileChangeValue.text,
    }),
  ])

  /** 登録の有無を確かめた日と方法。公表サイト、受け取った請求書、相手の申告。 */
  private static readonly confirmation = z.strictObject({
    checked_on: taxLineRules.taxDateSchema,
    source: z.enum(["public_registry", "invoice", "declaration"]),
    note: TaxProfileChangeValue.note.nullable(),
  })

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("registered") }),
    z.strictObject({ type: z.literal("updated") }),
    z.strictObject({ type: z.literal("corrected") }),
    z.strictObject({ type: z.literal("voided") }),
  ])

  /**
   * 自社か取引先の、消費税の登録情報の一つの版。`taxable` は課税事業者か、`registrations` は登録の期間、
   * `invoice_rounding` は自社の請求書の端数処理。登録、変更、訂正、取消を `change` で区別する。
   */
  static readonly fieldsSchema = z.strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: TaxProfileChangeValue.text,
    subject: TaxProfileChangeValue.subject,
    taxable: z.enum(["taxable", "exempt", "unknown"]),
    registrations: z.array(TaxProfileChangeValue.registrationSchema).max(20),
    confirmation: TaxProfileChangeValue.confirmation.nullable(),
    invoice_rounding: z.enum(taxRatioRules.TAX_ROUNDINGS).nullable(),
    status: z.enum(["active", "voided"]),
    change: TaxProfileChangeValue.change,
    reason: TaxProfileChangeValue.note,
  })

  /** 登録の期間が古い順に並び、重ならない。前の期間が終わらないまま次の期間を始めない。 */
  private static isOrdered(this: void, registrations: TaxProfileFields["registrations"]) {
    return registrations.every((current, index) => {
      const previous = registrations[index - 1]

      return (
        !previous || (previous.expires_on !== null && previous.expires_on <= current.effective_on)
      )
    })
  }

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `TaxProfileEntity` が持つ。 */
  static isConsistent(this: void, profile: TaxProfileFields) {
    const self = profile.subject.type === "self"
    const open = profile.registrations.at(-1)?.expires_on === null

    return (
      TaxProfileChangeValue.isOrdered(profile.registrations) &&
      (!open || profile.taxable === "taxable") &&
      (self ? profile.taxable !== "unknown" : profile.invoice_rounding === null) &&
      (self || profile.confirmation !== null) &&
      (profile.change.type === "voided") === (profile.status === "voided")
    )
  }

  static readonly schema = TaxProfileChangeValue.fieldsSchema.refine(
    TaxProfileChangeValue.isConsistent,
    "inconsistent tax profile",
  )
}

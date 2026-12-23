import { z } from "zod"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { TaxRegistrationValue } from "@open-base/core/accounting/tax/domain/values/tax-registration.value"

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

/**
 * 自社か取引先の、消費税の登録情報の一つの版。`taxable` は課税事業者か、`registrations` は登録の期間、
 * `invoice_rounding` は自社の請求書の端数処理。登録、変更、訂正、取消を `change` で区別する。
 */
export class TaxProfileChangeValue {
  private static readonly text = z.string().trim().min(1).max(200)
  private static readonly note = z.string().trim().min(1).max(1000)

  private static readonly date = z.iso
    .date()
    .refine((value) => value >= "1900-01-01", "date out of range")

  private static readonly subject = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("self") }),
    z.strictObject({
      type: z.literal("counterparty"),
      counterparty_id: z.uuid().lowercase(),
      counterparty_revision: z.number().int().min(1).max(2147483647),
      counterparty_name: TaxProfileChangeValue.text,
    }),
  ])

  /** 登録の有無を確かめた日と方法。公表サイト、受け取った請求書、相手の申告。 */
  private static readonly confirmation = z.strictObject({
    checked_on: TaxProfileChangeValue.date,
    source: z.enum(["public_registry", "invoice", "declaration"]),
    note: TaxProfileChangeValue.note.nullable(),
  })

  private static readonly change = z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("registered") }),
    z.strictObject({ type: z.literal("updated") }),
    z.strictObject({ type: z.literal("corrected") }),
    z.strictObject({ type: z.literal("voided") }),
  ])

  private static readonly schema = z
    .strictObject({
      id: z.uuid().lowercase(),
      expected_revision: z.number().int().min(0).max(2147483646),
      name: TaxProfileChangeValue.text,
      subject: TaxProfileChangeValue.subject,
      taxable: z.enum(["taxable", "exempt", "unknown"]),
      registrations: z
        .array(
          z.strictObject({
            number: z.string(),
            effective_on: z.string(),
            expires_on: z.string().nullable(),
          }),
        )
        .max(20),
      confirmation: TaxProfileChangeValue.confirmation.nullable(),
      invoice_rounding: z.enum(["floor", "ceil", "half_up"]).nullable(),
      status: z.enum(["active", "voided"]),
      change: TaxProfileChangeValue.change,
      reason: TaxProfileChangeValue.note,
    })
    .refine((value) => TaxProfileChangeValue.isConsistent(value), "inconsistent tax profile")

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
    this.registrations = fields.registrations.map((it) => new TaxRegistrationValue(it))
    this.confirmation = fields.confirmation
    this.invoice_rounding = fields.invoice_rounding
    this.status = fields.status
    this.change = fields.change
    this.reason = fields.reason
    Object.freeze(this)
  }

  /** 登録の期間が古い順に並び、重ならない。前の期間が終わらないまま次の期間を始めない。 */
  private static isOrdered(this: void, registrations: Props["registrations"]) {
    return registrations.every((current, index) => {
      const previous = registrations[index - 1]

      return (
        !previous || (previous.expires_on !== null && previous.expires_on <= current.effective_on)
      )
    })
  }

  /** 一つの版の中で成り立つ規則。版をまたぐ規則は `TaxProfileEntity` が持つ。 */
  static isConsistent(this: void, profile: Props) {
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

  /** 自社か取引先かを表す一つの文字列。同じ相手の有効な登録情報は一つに限る。 */
  get subjectKey() {
    return this.subject.type === "self" ? "self" : `counterparty:${this.subject.counterparty_id}`
  }

  /** その日に効力のあった登録。無ければnullで、呼び出し側は登録の無い相手として扱う。 */
  registrationOn(date: string) {
    return this.registrations.find((registration) => registration.isEffectiveOn(date)) ?? null
  }

  /**
   * 前の版の終わった登録の期間を書き換えていないか。最後の期間には効力を失う日だけを足せ、新しい期間は
   * 後ろに足す。過去の期間を直すのは訂正の版に限る。
   */
  keepsHistoryOf(previous: TaxProfileChangeValue) {
    return previous.registrations.every((registration, index) => {
      const kept = this.registrations[index]

      return index === previous.registrations.length - 1
        ? kept?.keepsHistoryOf(registration)
        : sameJson(kept, registration)
    })
  }

  /** 前の版と内容が同じか。取消の版は、取り消す前の内容を変えない。 */
  hasSameContent(other: TaxProfileChangeValue) {
    return sameJson(this.content, other.content)
  }

  private get content() {
    return omitKeys(this, ["expected_revision", "status", "change", "reason"])
  }
}

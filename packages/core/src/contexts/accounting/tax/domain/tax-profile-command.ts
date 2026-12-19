import { z } from "zod"
import { taxDateSchema } from "@open-base/core/accounting/tax/domain/schemas/tax-line.schema"
import { TAX_ROUNDINGS } from "@open-base/core/accounting/tax/domain/values/tax-ratio.value"

const text = z.string().trim().min(1).max(200)
const note = z.string().trim().min(1).max(1000)

/**
 * 適格請求書発行事業者の登録の期間。`expires_on` は登録の効力を失う日で、その日から登録が無い。
 * 番号は T と13桁の数字の形だけを確かめ、実在するかは公表サイトで確かめた結果として `confirmation` に残す。
 */
export const taxRegistrationSchema = z
  .strictObject({
    number: z.string().regex(/^T\d{13}$/),
    effective_on: taxDateSchema,
    expires_on: taxDateSchema.nullable(),
  })
  .refine((value) => value.expires_on === null || value.effective_on < value.expires_on, {
    message: "registration expires before it takes effect",
  })

const subject = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("self") }),
  z.strictObject({
    type: z.literal("counterparty"),
    counterparty_id: z.uuid(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: text,
  }),
])

/** 登録の有無を確かめた日と方法。公表サイト、受け取った請求書、相手の申告。 */
const confirmation = z.strictObject({
  checked_on: taxDateSchema,
  source: z.enum(["public_registry", "invoice", "declaration"]),
  note: note.nullable(),
})

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("registered") }),
  z.strictObject({ type: z.literal("updated") }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("voided") }),
])

/**
 * 自社か取引先の、消費税の登録情報の一つの版。`taxable` は課税事業者か、`registrations` は登録の期間、
 * `invoice_rounding` は自社の請求書の端数処理。登録、変更、訂正、取消を `change` で区別する。
 */
export const taxProfileFieldsSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().min(0).max(2147483646),
  name: text,
  subject,
  taxable: z.enum(["taxable", "exempt", "unknown"]),
  registrations: z.array(taxRegistrationSchema).max(20),
  confirmation: confirmation.nullable(),
  invoice_rounding: z.enum(TAX_ROUNDINGS).nullable(),
  status: z.enum(["active", "voided"]),
  change,
  reason: note,
})
type TaxProfileFields = z.infer<typeof taxProfileFieldsSchema>

/** 登録の期間が古い順に並び、重ならない。前の期間が終わらないまま次の期間を始めない。 */
function isOrdered(registrations: TaxProfileFields["registrations"]) {
  return registrations.every((current, index) => {
    const previous = registrations[index - 1]
    return (
      !previous || (previous.expires_on !== null && previous.expires_on <= current.effective_on)
    )
  })
}

/** 一つの版の中で成り立つ規則。版をまたぐ規則は `TaxProfileEntity` が持つ。 */
export function isConsistentTaxProfile(profile: TaxProfileFields) {
  const self = profile.subject.type === "self"
  const open = profile.registrations.at(-1)?.expires_on === null
  return (
    isOrdered(profile.registrations) &&
    (!open || profile.taxable === "taxable") &&
    (self ? profile.taxable !== "unknown" : profile.invoice_rounding === null) &&
    (self || profile.confirmation !== null) &&
    (profile.change.type === "voided") === (profile.status === "voided")
  )
}

export const taxProfileCommandSchema = taxProfileFieldsSchema.refine(
  isConsistentTaxProfile,
  "inconsistent tax profile",
)
export type TaxProfileCommand = z.infer<typeof taxProfileCommandSchema>
export type TaxRegistration = z.infer<typeof taxRegistrationSchema>

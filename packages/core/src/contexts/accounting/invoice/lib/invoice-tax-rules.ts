import { z } from "zod"
import { invoiceFieldRules } from "@open-base/core/accounting/invoice/lib/invoice-field-rules"

type InvoiceTaxGroup = InvoiceTaxResult["groups"][number]
export type InvoiceTaxResult = z.infer<typeof resultSchema>

const amount = z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER)

const ratio = z.strictObject({
  numerator: z.number().int().min(0),
  denominator: z.number().int().min(1),
})

const token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

/** 税率ごと（課税でない明細は区分ごと）に一回だけ端数処理した組。`lines` は明細の番号（0から）。 */
const group = z.strictObject({
  kind: token,
  reduced: z.boolean(),
  rate: ratio.nullable(),
  rate_percent: z.number().nullable(),
  national_rate: ratio.nullable(),
  consideration_minor: amount,
  tax_minor: amount,
  total_minor: amount,
  lines: z.array(z.number().int().min(0)),
})

/** 明細ごとに当てた税率と規則の版。軽減税率の対象である旨は `reduced` で示す。 */
const line = z.strictObject({
  index: z.number().int().min(0),
  category: token,
  taxed_on: invoiceFieldRules.dateSchema,
  date_basis: token,
  transitional: z.record(token, z.string().min(1).max(40)).nullable(),
  rule_version: invoiceFieldRules.dateSchema,
  rate: ratio.nullable(),
  reduced: z.boolean(),
})

/**
 * 消費税の公開操作で計算し、請求書の版に固定した税額。一枚の請求書につき税率ごとに一回だけ
 * 端数処理した結果と、明細ごとに当てた規則の版を持つ。規則の版を足しても変わらない。
 */
const resultSchema = z.strictObject({
  currency: z.literal("JPY"),
  price_basis: z.enum(["exclusive", "inclusive"]),
  rounding: z.enum(["floor", "ceil", "half_up"]),
  groups: z.array(group).min(1),
  consideration_minor: amount,
  tax_minor: amount,
  total_minor: amount,
  lines: z.array(line).min(1),
  rule_versions: z.array(invoiceFieldRules.dateSchema),
})

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))

/** 税率の組を一つに決める鍵。返還の請求書を元の請求書の組と突き合わせるのに使う。 */
function groupKey(group: Pick<InvoiceTaxGroup, "kind" | "reduced" | "rate">) {
  const divisor = group.rate ? gcd(group.rate.numerator, group.rate.denominator) || 1 : 1
  const fraction = group.rate
    ? `${group.rate.numerator / divisor}/${group.rate.denominator / divisor}`
    : "-"
  return `${group.kind}:${group.reduced}:${fraction}`
}
export const invoiceTaxRules = Object.freeze({ resultSchema, groupKey })

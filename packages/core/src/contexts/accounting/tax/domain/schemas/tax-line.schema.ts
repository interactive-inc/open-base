import { z } from "zod"
import { TAX_CATEGORIES } from "@open-base/core/accounting/tax/domain/catalogs/tax-rate.catalog"
import { TAX_ROUNDINGS } from "@open-base/core/accounting/tax/domain/values/tax-ratio.value"

export const taxDateSchema = z.iso
  .date()
  .refine((value) => value >= "1900-01-01", "date out of range")

/**
 * 税率を選んだ日付の根拠。引渡し（出荷や検収など継続して使う計上の基準）、役務の提供の完了、
 * 返品・値引き・貸倒れのもとになった販売の日。
 */
export const TAX_DATE_BASES = ["delivery", "service_completion", "original_sale"] as const

/** 経過措置で8%のまま残す取引と、その判定に使った日付。 */
export const taxTransitionalSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("subscription"),
    concluded_on: taxDateSchema,
    received_on: taxDateSchema,
  }),
  z.strictObject({
    type: z.literal("mail_order"),
    presented_on: taxDateSchema,
    applied_on: taxDateSchema,
  }),
])

/** 一つの明細。金額は円の整数で、値引きは負の値で書ける。 */
export const taxLineSchema = z.strictObject({
  category: z.enum(TAX_CATEGORIES),
  amount_minor: z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
  taxed_on: taxDateSchema,
  date_basis: z.enum(TAX_DATE_BASES),
  transitional: taxTransitionalSchema.nullable(),
})
export type TaxLine = z.infer<typeof taxLineSchema>

/**
 * 一枚の請求書の税額を計算する入力。`price_basis` は明細の金額が税抜か税込か、`rounding` は
 * 税率ごとに一回だけ行う端数処理。
 */
export const invoiceTaxInputSchema = z.strictObject({
  currency: z.literal("JPY"),
  price_basis: z.enum(["exclusive", "inclusive"]),
  rounding: z.enum(TAX_ROUNDINGS),
  lines: z.array(taxLineSchema).min(1).max(1000),
})
export type InvoiceTaxInput = z.infer<typeof invoiceTaxInputSchema>

/** API、CLI、MCPで受ける形。端数処理を省くと、自社の登録情報に記録した端数処理を使う。 */
export const invoiceTaxRequestSchema = invoiceTaxInputSchema.extend({
  rounding: z.enum(TAX_ROUNDINGS).optional(),
})

import { z } from "zod"
import {
  expenseDateSchema,
  expenseMinorSchema,
  expenseRegistrationNumberSchema,
} from "@open-base/core/accounting/expense/domain/schemas/expense-field.schema"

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
export type ExpenseTaxGroup = z.infer<typeof group>

/** 明細ごとに当てた税率と規則の版。 */
const line = z.strictObject({
  index: z.number().int().min(0),
  category: token,
  taxed_on: expenseDateSchema,
  date_basis: token,
  transitional: z.record(token, z.string().min(1).max(40)).nullable(),
  rule_version: expenseDateSchema,
  rate: ratio.nullable(),
  reduced: z.boolean(),
})

/**
 * 消費税の公開操作で、領収書の税込の記載から税率ごとに一回だけ端数処理して割り戻した税額。
 * `rounding` は領収書に書かれた税額を再現する端数処理で、書かれていなければ切り捨て。
 */
export const expenseTaxResultSchema = z.strictObject({
  currency: z.literal("JPY"),
  price_basis: z.literal("inclusive"),
  rounding: z.enum(["floor", "ceil", "half_up"]),
  groups: z.array(group).min(1),
  consideration_minor: amount,
  tax_minor: amount,
  total_minor: amount,
  lines: z.array(line).min(1),
  rule_versions: z.array(expenseDateSchema),
})
export type ExpenseTaxResult = z.infer<typeof expenseTaxResultSchema>

/**
 * 支払先が支払った日に適格請求書の発行者だったか。領収書に登録番号が無ければ登録の無い相手とする。
 * `basis` が `profile` なら取引先の消費税の登録情報で登録の期間を確かめた結果、`receipt` なら領収書の
 * 登録番号の形だけを確かめた結果。
 */
export const expenseSupplierSchema = z
  .strictObject({
    status: z.enum(["registered", "unregistered"]),
    registration_number: expenseRegistrationNumberSchema.nullable(),
    basis: z.enum(["profile", "receipt"]),
    profile: z
      .strictObject({ id: z.uuid(), revision: z.number().int().min(1).max(2147483647) })
      .nullable(),
  })
  .refine(
    (supplier) =>
      (supplier.status === "registered") === (supplier.registration_number !== null) &&
      (supplier.basis === "profile") === (supplier.profile !== null),
    "inconsistent supplier",
  )
export type ExpenseSupplier = z.infer<typeof expenseSupplierSchema>

/**
 * 課税の組ごとに、消費税の公開操作で求めた控除できる割合。割合と上限の中と外の額だけを示し、
 * 控除する税額の計算と特例の選択は導入先が行う。`group` は税額の組の番号（0から）。
 */
export const expenseDeductionSchema = z.strictObject({
  group: z.number().int().min(0),
  rule_version: expenseDateSchema,
  cap_version: expenseDateSchema.nullable(),
  reason: z.enum(["registered", "unregistered", "records_missing", "not_taxable"]),
  portions: z
    .array(z.strictObject({ inclusive_minor: expenseMinorSchema, ratio }))
    .min(1)
    .max(2),
})
export type ExpenseDeduction = z.infer<typeof expenseDeductionSchema>

/**
 * 登録の無い相手からの仕入の上限を数えた課税期間。`prior_inclusive_minor` は、この課税期間に同じ
 * 取引先へ立て替えた他の経費の税込の合計。取引先を指さない経費は0円で数える。
 */
export const expenseTaxPeriodSchema = z.strictObject({
  starts_on: expenseDateSchema,
  prior_inclusive_minor: expenseMinorSchema,
})

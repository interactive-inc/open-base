import { z } from "zod"

const id = z.uuid().lowercase()
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const text = (max: number) => z.string().trim().min(1).max(max)
/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .min(1)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/**
 * 訂正の参照。訂正は所有する業務の操作で行い、ここには訂正した版を指す参照だけを残す。社外の人物の版、従業員の版、
 * 問い合わせの訂正の経過、それ以外の業務（所有者と参照を文字で持つ）。
 */
const privacyCorrectionTargetSchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("person"),
    person_id: id,
    revision: z.number().int().positive(),
  }),
  z.strictObject({
    type: z.literal("employee"),
    employee_id: z.string().regex(/^\S{1,128}$/),
    revision: z.number().int().positive(),
  }),
  z.strictObject({
    type: z.literal("inquiry_entry"),
    inquiry_id: id,
    entry_id: id,
  }),
  z.strictObject({
    type: z.literal("other"),
    owner: text(100),
    reference: text(500),
  }),
])

/**
 * 請求に応じて行ったことの記録のうち、利用者が直接書くもの。訂正の参照と、利用や第三者への提供を止めた範囲。
 * 開示と消去の記録は、書き出しと引き渡しの操作が作る。
 */
const privacyCorrectionActionSchema = z.strictObject({
  kind: z.literal("correction"),
  target: privacyCorrectionTargetSchema,
  description: text(3000),
})

const privacySuspensionActionSchema = z.strictObject({
  kind: z.literal("suspension"),
  scope: z.enum(["use", "third_party_provision"]),
  categories: distinct(
    z.enum([
      "identity",
      "contact",
      "employment",
      "inquiry",
      "transaction",
      "provision_record",
      "other",
    ]),
    7,
  ),
  description: text(3000),
  effective_on: date,
})

export const privacyActionCommandSchema = z.strictObject({
  id,
  expected_revision: z.literal(0),
  request_id: id,
  action: z.discriminatedUnion("kind", [
    privacyCorrectionActionSchema,
    privacySuspensionActionSchema,
  ]),
})

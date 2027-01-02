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
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/** 第三者提供か受領の記録の一つの版。保存の期限は受け取らず、サーバーが計算する。 */
export const privacyProvisionInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  direction: z.enum(["provided", "received"]),
  counterparty: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("organization"), organization_id: id }),
    z.strictObject({ type: z.literal("person"), person_id: id }),
    z.strictObject({
      type: z.literal("text"),
      name: asGiven(200),
      address: asGiven(500).nullable(),
    }),
  ]),
  /** 相手が法人のときの代表者の氏名。 */
  counterparty_representative: asGiven(200).nullable(),
  /** 相手の所在国。ISO 3166-1 の2文字。 */
  country: z.string().regex(/^[A-Z]{2}$/u),
  subjects: distinct(
    z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: id }),
      z.strictObject({ type: z.literal("employee"), employee_id: z.string().regex(/^\S{1,128}$/) }),
      z.strictObject({ type: z.literal("text"), description: asGiven(500) }),
    ]),
    100,
  ),
  data_items: distinct(text(200), 50),
  legal_basis: z.enum(["consent", "opt_out", "statutory_exception", "other"]),
  recording_method: z.enum(["each", "bulk", "contract"]),
  /** 記録に代えた契約書などの参照。契約書で代えたときだけ持つ。 */
  contract_reference: text(500).nullable(),
  first_provided_on: date,
  last_provided_on: date,
  /** 受領で、提供者が個人データを取得した経緯を確かめた方法と内容。 */
  acquisition: z
    .strictObject({
      method: z.enum(["declaration", "document", "other"]),
      description: text(3000),
    })
    .nullable(),
  /** オプトアウトによる受領で、提供者の届出が公表されていることを確かめたか。 */
  opt_out_published: z.boolean().nullable(),
  reason: text(3000),
})

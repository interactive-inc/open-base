import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const text = (max: number) => z.string().trim().min(1).max(max)

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/**
 * 担当者の指定の一つの版。変更は、案、案の取り下げ、承認を受けた指定、指定された本人による受諾、解除の案、解除の案の
 * 取り下げ、承認を受けた解除。指定と解除は、案を書いた人が申請した番号を送る。
 */
export const whistleblowingDesignationInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  employee_id: z.string().regex(/^\S{1,128}$/),
  kinds: distinct(
    z.enum([
      "public_interest",
      "power_harassment",
      "sexual_harassment",
      "maternity_harassment",
      "customer_harassment",
      "other",
    ]),
    6,
  ).min(1),
  status: z.enum(["proposed", "withdrawn", "designated", "release_proposed", "released"]),
  acknowledged_on: date.nullable(),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("proposed") }),
    z.strictObject({ type: z.literal("withdrawn") }),
    z.strictObject({
      type: z.literal("designated"),
      application_number: z.number().int().positive().max(2147483647),
    }),
    z.strictObject({ type: z.literal("acknowledged") }),
    z.strictObject({ type: z.literal("release_proposed") }),
    z.strictObject({ type: z.literal("release_withdrawn") }),
    z.strictObject({
      type: z.literal("released"),
      application_number: z.number().int().positive().max(2147483647),
    }),
  ]),
  reason: text(1000),
})

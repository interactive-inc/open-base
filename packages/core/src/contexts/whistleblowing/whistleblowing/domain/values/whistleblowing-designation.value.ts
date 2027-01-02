import { hasUniqueKeys } from "@open-base/core/lib/utils"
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
    .refine((values) => hasUniqueKeys(values, (value) => JSON.stringify(value)), "duplicate")

/**
 * 担当者の指定の変更。案、案の取り下げ、承認を受けた指定、指定された本人による受諾、解除の案、解除の案の取り下げ、
 * 承認を受けた解除。指定と解除はSystemの申請の番号で、案を書いた人が申請し別の人が承認したことを確かめる。
 */
const changeSchema = z.discriminatedUnion("type", [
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
])

/**
 * 担当者（公益通報対応業務従事者）の指定の版。指定する従業員と受け持つ種類は最初の版から変えない。受け持ちを
 * 変えるときは解除して指定し直す。受諾した日は指定された本人が受諾した版で決まり、その後の版でも変えない。
 */
const schema = z.strictObject({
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
  change: changeSchema,
  reason: text(1000),
})

type Props = Readonly<z.infer<typeof schema>>

/** 担当者の指定の一つの版の内容。状態は案、取り下げ、指定、解除の案、解除のどれか。 */
export class WhistleblowingDesignationValue {
  readonly id
  readonly expected_revision
  readonly employee_id
  readonly kinds
  readonly status
  readonly acknowledged_on
  readonly change
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.employee_id = value.employee_id
    this.kinds = value.kinds
    this.status = value.status
    this.acknowledged_on = value.acknowledged_on
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }
}

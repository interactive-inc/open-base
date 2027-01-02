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
 * 担当者の指定の変更。案、案の取り下げ、承認を受けた指定、指定された本人による受諾、解除。指定はSystemの申請の
 * 番号で、案を書いた人が申請し別の人が承認したことを確かめる。解除は読める人を減らすだけなので承認を求めない。
 */
const changeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("proposed") }),
  z.strictObject({ type: z.literal("withdrawn") }),
  z.strictObject({
    type: z.literal("designated"),
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("acknowledged") }),
  z.strictObject({ type: z.literal("released") }),
])

const schema = z.strictObject({
  id,
  expected_revision: revision,
  employee_id: z.string().regex(/^\S{1,128}$/),
  /**
   * 担当者の立場。産業医、衛生管理者、人事の担当者、その他の事務の担当者。立場は記録するだけで、読める範囲は受け持つ
   * 範囲（`scopes`）で決まる。
   */
  role: z.enum(["occupational_physician", "health_supervisor", "personnel_staff", "other_staff"]),
  /** 担当者が受け持つ記録の範囲。健康診断、面接指導、ストレスチェック。指定はこの範囲の記録だけを読み書きさせる。 */
  scopes: distinct(z.enum(["checkup", "interview", "stress_check"]), 3).min(1),
  status: z.enum(["proposed", "withdrawn", "designated", "released"]),
  acknowledged_on: date.nullable(),
  change: changeSchema,
  reason: text(1000),
})

type Props = Readonly<z.infer<typeof schema>>

/**
 * 健康の情報の担当者の指定の一つの版の内容。指定する従業員、立場、受け持つ範囲は最初の版から変えない。受諾した日は
 * 指定された本人が受諾した版で決まり、その後の版でも変えない。
 */
export class HealthDesignationValue {
  readonly id
  readonly expected_revision
  readonly employee_id
  readonly role
  readonly scopes
  readonly status
  readonly acknowledged_on
  readonly change
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.employee_id = value.employee_id
    this.role = value.role
    this.scopes = value.scopes
    this.status = value.status
    this.acknowledged_on = value.acknowledged_on
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }
}

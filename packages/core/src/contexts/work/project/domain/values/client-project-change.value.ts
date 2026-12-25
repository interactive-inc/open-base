import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<
  | {
      kind: "project"
      name: string
      customer_id: string
      offering_id?: string | null | undefined
      owner_employee_id: string
      description: string
      status: "active" | "cancelled" | "planned" | "completed"
      starts_on: string | null
      due_on: string | null
      planned_minutes: number | null
      remaining_minutes: number | null
      id: string
      expected_revision: number
      allocation?: { order_id: string; line_number: number; quantity: number } | undefined
      objective?: { id: string; revision: number } | undefined
      reason?: string | undefined
    }
  | {
      kind: "effort"
      project_id: string
      worked_on: string
      minutes: number
      status: "recorded" | "void"
      id: string
      expected_revision: number
      reason?: string | undefined
    }
>

const id = z.uuid()

/** 一覧と帳票に一行で出すので、200字まで。 */
const name = z.string().trim().min(1).max(200)

/** 案件をまたいで合計しても安全な整数に収まる大きさまで。 */
const minutes = z.number().int().min(0).max(60000000)

const common = {
  id: id,
  expected_revision: z.number().int().min(0).max(2147483646),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
}

const schema = z.discriminatedUnion("kind", [
  z
    .strictObject({
      ...common,
      kind: z.literal("project"),
      name: name,
      customer_id: id,
      allocation: z
        .strictObject({
          order_id: id,
          line_number: z.number().int().min(1),
          quantity: z.number().int().min(1),
        })
        .optional(),
      offering_id: id.nullable().default(null),
      /** 案件が貢献する上位の目標の版。目標の業務の公開操作で、閲覧できる有効な目標かを保存と同じバッチで確かめる。 */
      objective: z
        .strictObject({
          id: id,
          revision: z.number().int().min(1).max(2147483647),
        })
        .optional(),
      owner_employee_id: id,
      description: z.string().trim().max(3000),
      status: z.enum(["planned", "active", "completed", "cancelled"]),
      starts_on: z.iso.date().nullable(),
      due_on: z.iso.date().nullable(),
      planned_minutes: minutes.nullable(),
      remaining_minutes: minutes.nullable(),
    })
    .refine(
      (item) => item.starts_on === null || item.due_on === null || item.starts_on <= item.due_on,
    ),
  z.strictObject({
    ...common,
    kind: z.literal("effort"),
    project_id: id,
    worked_on: z.iso.date(),
    minutes: z.number().int().min(1).max(1440),
    status: z.enum(["recorded", "void"]),
  }),
])

/** 案件か工数の一つの版として送られた内容。種類ごとの項目は `action` に持つ。 */
export class ClientProjectChangeValue {
  readonly id
  readonly expected_revision
  readonly reason
  readonly action

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.reason = value.reason
    this.action = Object.freeze(omitKeys(value, ["id", "expected_revision", "reason"]))
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: ClientProjectChangeValue) {
    return sameJson(this, other)
  }

  /**
   * 前の版から新しく指す参照。変えていない参照は、参照先が後で止まっていても確かめ直さない。受注の割当は最初の版で
   * だけ決める。工数は案件のほかを指さない。
   */
  referencesAddedTo(previous: ClientProjectChangeValue | null) {
    if (this.action.kind === "effort") {
      return { customerId: null, offeringId: null, objective: null, allocation: null }
    }

    const before = previous?.action.kind === "project" ? previous.action : null

    return {
      customerId: before?.customer_id === this.action.customer_id ? null : this.action.customer_id,
      offeringId: before?.offering_id === this.action.offering_id ? null : this.action.offering_id,
      objective: sameJson(before?.objective, this.action.objective)
        ? null
        : (this.action.objective ?? null),
      allocation: previous ? null : (this.action.allocation ?? null),
    }
  }
}

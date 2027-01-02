import { hasUniqueKeys, omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<
  | {
      kind: "project"
      name: string
      customer_id: string
      offering_id?: string | null | undefined
      opportunity_id?: string | null | undefined
      owner_employee_id: string
      member_employee_ids?: readonly string[] | null | undefined
      description: string
      status: "active" | "cancelled" | "planned" | "completed"
      starts_on: string | null
      due_on: string | null
      completed_on?: string | null | undefined
      planned_minutes: number | null
      remaining_minutes: number | null
      work_items: ReadonlyArray<{ id: string; name: string; status: "open" | "closed" }>
      id: string
      expected_revision: number
      allocation?: { order_id: string; line_number: number; quantity: number } | undefined
      objective?: { id: string; revision: number } | undefined
      reason?: string | undefined
    }
  | {
      kind: "effort"
      project_id: string
      work_item_id: string | null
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
      /** 案件の元になった商談。受注の明細を割り当てた案件では、受注から分かるので持たない。 */
      opportunity_id: id.nullable().default(null),
      /** 案件が貢献する上位の目標の版。目標の業務の公開の照会で、閲覧できる有効な目標かを保存の前に確かめる。 */
      objective: z
        .strictObject({
          id: id,
          revision: z.number().int().min(1).max(2147483647),
        })
        .optional(),
      owner_employee_id: z.string().regex(/^\S{1,128}$/),
      /** 省略・null は従来の公開。配列は責任者と列挙した担当者だけ。空の配列は責任者だけ。 */
      member_employee_ids: z
        .array(z.string().regex(/^\S{1,128}$/))
        .max(100)
        .refine((ids) => new Set(ids).size === ids.length, "duplicate project member")
        .nullable()
        .optional(),
      description: z.string().trim().max(3000),
      status: z.enum(["planned", "active", "completed", "cancelled"]),
      starts_on: z.iso.date().nullable(),
      due_on: z.iso.date().nullable(),
      /** 案件を終えた日。完了の版だけが持つ。 */
      completed_on: z.iso.date().nullable().default(null),
      planned_minutes: minutes.nullable(),
      remaining_minutes: minutes.nullable(),
      /** 工数を分けて数える、案件の作業の区切り。工数を新しく付けられるのは、開いている区切りだけ。 */
      work_items: z
        .array(z.strictObject({ id: id, name: name, status: z.enum(["open", "closed"]) }))
        .refine(
          (items) => ClientProjectChangeValue.hasDistinctWorkItems(items),
          "duplicate work item",
        ),
    })
    .refine(
      (item) => item.starts_on === null || item.due_on === null || item.starts_on <= item.due_on,
    )
    .refine(
      (item) => item.completed_on === null || item.status === "completed",
      "completed_on without completion",
    ),
  z.strictObject({
    ...common,
    kind: z.literal("effort"),
    project_id: id,
    work_item_id: id.nullable(),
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
   * だけ決める。工数が後から変えられる参照は、案件の作業の区切りだけ。
   */
  referencesAddedTo(previous: ClientProjectChangeValue | null) {
    if (this.action.kind === "effort") {
      const before = previous?.action.kind === "effort" ? previous.action.work_item_id : null

      return {
        members: [],
        customerId: null,
        offeringId: null,
        opportunityId: null,
        objective: null,
        allocation: null,
        workItemId: before === this.action.work_item_id ? null : this.action.work_item_id,
      }
    }

    const before = previous?.action.kind === "project" ? previous.action : null

    const members =
      this.action.member_employee_ids === null || this.action.member_employee_ids === undefined
        ? []
        : [this.action.owner_employee_id, ...this.action.member_employee_ids]

    const retained = new Set(
      before?.member_employee_ids ? [before.owner_employee_id, ...before.member_employee_ids] : [],
    )

    // 担当のまま退職した人を、新たな責任者にはできない。
    if (before?.owner_employee_id !== this.action.owner_employee_id) {
      retained.delete(this.action.owner_employee_id)
    }

    return {
      members: members.filter((id) => !retained.has(id)),
      customerId: before?.customer_id === this.action.customer_id ? null : this.action.customer_id,
      offeringId: before?.offering_id === this.action.offering_id ? null : this.action.offering_id,
      opportunityId:
        before?.opportunity_id === this.action.opportunity_id ? null : this.action.opportunity_id,
      objective: sameJson(before?.objective, this.action.objective)
        ? null
        : (this.action.objective ?? null),
      allocation: previous ? null : (this.action.allocation ?? null),
      workItemId: null,
    }
  }

  /** 限定中は、公開への切替と担当者、責任者の変更を変更前の責任者に限る。 */
  canSetMembers(previous: ClientProjectChangeValue | null, employeeId: string) {
    if (this.action.kind !== "project") {
      return true
    }

    const before = previous?.action.kind === "project" ? previous.action : null

    if (before?.member_employee_ids) {
      return (
        before.owner_employee_id === employeeId ||
        (before.owner_employee_id === this.action.owner_employee_id &&
          sameJson(before.member_employee_ids, this.action.member_employee_ids))
      )
    }

    return (
      !this.action.member_employee_ids ||
      (before?.owner_employee_id ?? this.action.owner_employee_id) === employeeId
    )
  }

  /** 案件を終えた日が、渡した日より後か。 */
  isCompletedAfter(day: string) {
    return (
      this.action.kind === "project" &&
      this.action.completed_on !== null &&
      this.action.completed_on > day
    )
  }

  /** 前の版にあって、この版に無い作業の区切りの識別子。 */
  workItemsRemovedFrom(previous: ClientProjectChangeValue | null) {
    if (this.action.kind !== "project" || previous?.action.kind !== "project") {
      return []
    }

    const kept = new Set(this.action.work_items.map((item) => item.id))

    return previous.action.work_items.map((item) => item.id).filter((item) => !kept.has(item))
  }

  /** 工数を新しく付けられる、開いている作業の区切りか。 */
  hasOpenWorkItem(workItemId: string) {
    return (
      this.action.kind === "project" &&
      this.action.work_items.some((item) => item.id === workItemId && item.status === "open")
    )
  }

  /** 同じ識別子の区切りを二つ入れていないか。二つあると、工数がどちらに付くか決まらない。 */
  static hasDistinctWorkItems(this: void, items: ReadonlyArray<{ id: string }>) {
    return hasUniqueKeys(items, (item) => item.id)
  }
}

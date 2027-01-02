import { z } from "zod"
import { ClientProjectChangeValue } from "@open-base/core/delivery/project/domain/values/client-project-change.value"

const id = z.uuid().lowercase()

const name = z.string().trim().min(1).max(200)

const minutes = z.number().int().min(0).max(60000000)

const common = {
  id: id,
  expected_revision: z.number().int().min(0).max(2147483646),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
}

/** 案件か工数の一つの版。直すときも、作業の区切りを必ず送る。書き忘れて前の区切りを消すことを防ぐ。 */
export const projectInputSchema = z.discriminatedUnion("kind", [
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
      /** 案件の元になった商談。受注の明細を割り当てた案件では、受注から分かるので書かない。 */
      opportunity_id: id.nullable().default(null),
      /** 案件が貢献する上位の目標の版。目標の業務の公開操作で、閲覧できる有効な目標かを保存と同じバッチで確かめる。 */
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
      /** 案件を終えた日。状態が完了の版だけに書き、会社の今日までの日にする。 */
      completed_on: z.iso.date().nullable().default(null),
      planned_minutes: minutes.nullable(),
      remaining_minutes: minutes.nullable(),
      /** 工数を分けて数える、案件の作業の区切り。分けなければ空にする。 */
      work_items: z
        .array(z.strictObject({ id: id, name: name, status: z.enum(["open", "closed"]) }))
        .refine(ClientProjectChangeValue.hasDistinctWorkItems, "duplicate work item"),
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
    /** 工数を付ける作業の区切り。付けなければ null にし、案件の全体にだけ数える。 */
    work_item_id: id.nullable(),
    worked_on: z.iso.date(),
    minutes: z.number().int().min(1).max(1440),
    status: z.enum(["recorded", "void"]),
  }),
])

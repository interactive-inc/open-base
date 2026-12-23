import { z } from "zod"

/** 記録の種類。案件か工数。 */
export const projectRecordKindSchema = z.enum(["project", "effort"])

const id = z.uuid()

const name = z.string().trim().min(1).max(200)

const minutes = z.number().int().min(0).max(60000000)

const common = {
  id: id,
  expected_revision: z.number().int().min(0).max(2147483646),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().trim().min(1).max(3000).optional(),
}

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
          line_number: z.number().int().min(1).max(50),
          quantity: z.number().int().min(1).max(1000000),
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

import { activityReferenceSchema } from "@/api/http/commerce/activity-reference.schema"
import { z } from "zod"

/** 活動の全ての項目。直すときも全てを送り、無い項目は `null` にする。書き忘れて前の値を消すことを防ぐ。 */
export const activityInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 1000字は、メールの件名（1行998字まで）がそのまま入る長さ。 */
    name: z.string().trim().min(1).max(1000),
    channel: z.enum(["call", "email", "meeting", "visit", "task", "other"]),
    status: z.enum(["planned", "done", "cancelled"]),
    /** 電話の結果。話せた、本人が不在、出ない、断られた。 */
    outcome: z.enum(["connected", "absent", "unanswered", "refused"]).nullable(),
    owner_employee_id: z.uuid().lowercase().nullable(),
    /** 予定ならする日、済みならした日。`starts_at` があれば、会社の時間帯でのその日になる。 */
    activity_on: z.iso.date(),
    starts_at: z.iso.datetime({ offset: true }).nullable(),
    ends_at: z.iso.datetime({ offset: true }).nullable(),
    location: z.string().trim().min(1).nullable(),
    /** 先頭が主な相手。社員のほかに一つ以上を指す。 */
    references: z.array(activityReferenceSchema),
    notes: z.string(),
  })
  .refine(
    (item) => item.outcome === null || (item.channel === "call" && item.status === "done"),
    "provide an outcome only for a finished call",
  )
  .refine(
    (item) =>
      item.ends_at === null ||
      (item.starts_at !== null && Date.parse(item.starts_at) <= Date.parse(item.ends_at)),
    "end after the start",
  )
  .refine(
    (item) => item.references.some((reference) => reference.type !== "employee"),
    "refer to at least one record other than an employee",
  )
  .refine(
    (item) =>
      new Set(item.references.map((reference) => `${reference.type}:${reference.id}`)).size ===
      item.references.length,
    "refer to each record once",
  )

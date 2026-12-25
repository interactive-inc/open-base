import { ActivityChangeValue } from "@open-base/core/commerce/activity/domain/values/activity-change.value"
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
    owner_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    /** 予定ならする日、済みならした日。`starts_at` があれば、会社の時間帯でのその日になる。 */
    activity_on: z.iso.date(),
    starts_at: z.iso.datetime({ offset: true }).nullable(),
    ends_at: z.iso.datetime({ offset: true }).nullable(),
    location: z.string().trim().min(1).nullable(),
    /** 先頭が主な相手。従業員のほかに一つ以上を指す。 */
    references: z.array(activityReferenceSchema),
    notes: z.string(),
  })
  .refine(
    ActivityChangeValue.isConsistent,
    "inconsistent activity: give an outcome only for a done call, end after the start, and refer to each record once and to at least one other than an employee",
  )

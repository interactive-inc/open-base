import { activityReferenceQuerySchema } from "@/api/http/commerce/activity-reference-query"
import { z } from "zod"

const oneYear = 366 * 24 * 60 * 60 * 1000

/**
 * 活動の一覧の問い合わせ。文字の検索は本文を一件ずつ読み、その間はほかの人の読み書きが待つので、記録、担当者、
 * 一年までの期間のどれかで範囲を決めたときだけ受け付ける。
 */
export const activityQuerySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    /** 繰り返すと、どれか一つでも指している活動を選ぶ。 */
    reference: z
      .union([z.string().transform((value) => [value]), z.array(z.string())])
      .pipe(z.array(activityReferenceQuerySchema))
      .default([]),
    owner_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    status: z.enum(["planned", "done", "cancelled"]).optional(),
    channel: z.enum(["call", "email", "meeting", "visit", "task", "other"]).optional(),
    outcome: z.enum(["connected", "absent", "unanswered", "refused"]).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    search: z.string().trim().min(1).optional(),
    /** 飛ばす行も読むので、それより古い活動は期間で絞って読む。 */
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    /** 本文の先頭が付くので、一回の応答の大きさを抑える。 */
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine(
    (query) =>
      query.search === undefined ||
      query.id !== undefined ||
      query.reference.length > 0 ||
      query.owner_employee_id !== undefined ||
      (query.from !== undefined &&
        query.to !== undefined &&
        Date.parse(query.to) - Date.parse(query.from) <= oneYear),
    "search within an id, a reference, an owner or a period of up to a year",
  )

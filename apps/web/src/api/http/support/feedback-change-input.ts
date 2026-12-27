import { z } from "zod"

const id = z.uuid().lowercase()

/** 報告の状態、種類、ラベルの変更。省いた項目は替えず、ラベルは渡した一覧に置き換える。 */
export const feedbackChangeInputSchema = z
  .strictObject({
    expected_revision: z.number().int().min(1).max(2147483646),
    type: z.enum(["bug", "request", "question"]).optional(),
    status: z.enum(["open", "closed"]).optional(),
    label_ids: z
      .array(id)
      .max(20)
      .refine((ids) => new Set(ids).size === ids.length, "duplicate label")
      .optional(),
  })
  .refine(
    (change) =>
      change.type !== undefined || change.status !== undefined || change.label_ids !== undefined,
    "nothing to change",
  )

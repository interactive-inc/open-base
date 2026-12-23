import { z } from "zod"

const id = z.uuid().lowercase()

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/**
 * 確認の番号での確認と追加の情報。番号は長さだけを見て、形は番号の値で確かめる。本文か発令の識別子のどちらかがあれば
 * 追加の情報を残し、どちらも無ければ状態と通知を読むだけにする。
 */
export const whistleblowingFollowUpInputSchema = z.strictObject({
  code: z.string().min(1).max(100),
  message: asGiven(5000).nullable(),
  personnel_action_ids: distinct(id, 10),
})

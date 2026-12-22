import { z } from "zod"
import { whistleblowingFieldsRules } from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-fields-rules"

export type WhistleblowingFollowUp = z.infer<typeof schema>

/** 確認の番号の文字列。形を確かめるのは値の側で、ここでは長さだけを見る。 */
const followUpCodeInputSchema = z.string().min(1).max(100)

/**
 * 確認の番号での確認と追加の情報。本文か発令の識別子のどちらかがあれば追加の情報を残し、どちらも無ければ
 * 状態と通知を読むだけにする。
 */
const schema = z.strictObject({
  code: followUpCodeInputSchema,
  message: whistleblowingFieldsRules.asGiven(5000).nullable(),
  personnel_action_ids: whistleblowingFieldsRules.distinct(whistleblowingFieldsRules.id, 10),
})
export const whistleblowingFollowUpRules = Object.freeze({ followUpCodeInputSchema, schema })

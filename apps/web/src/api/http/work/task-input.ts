import { zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { systemWorkFieldsRules } from "@open-base/core/work/task/lib/system-work-fields-rules"
import { systemWorkResultRules } from "@open-base/core/work/task/lib/system-work-result-rules"
import { z } from "zod"

/** 作業の操作に共通の項目。操作の種類と、作成のほかの作業の番号は、経路で決まる。 */
const command = z.strictObject({
  commandId: z.uuid(),
  expectedRevision: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  reason: systemWorkFieldsRules.reason,
})

export const taskCreateInputSchema = command.extend({
  id: z.uuid().lowercase(),
  expectedRevision: z.literal(0),
  title: z.string().trim().min(1).max(300),
  instructions: systemWorkFieldsRules.content,
  acceptanceCriteria: systemWorkFieldsRules.content,
  assigneeAccountId: zAccountId,
  dueAt: systemWorkFieldsRules.instant.nullable(),
  previousRevisionId: z.uuid().nullable(),
})

export const taskAcceptInputSchema = command

export const taskCancelInputSchema = command

export const taskResultInputSchema = command.extend({
  result: systemWorkResultRules.systemWorkResultContentSchema,
})

/** 成果の承認か差し戻し。読んだ成果を番号とハッシュで指す。 */
export const taskReviewInputSchema = command.extend({
  resultId: z.uuid(),
  resultDigest: systemWorkFieldsRules.digest,
})

export const taskHandoverRequestInputSchema = command.extend({
  toAccountId: zAccountId,
})

/** 引き継ぎの受諾か辞退。 */
export const taskHandoverAnswerInputSchema = command.extend({
  handoverId: z.uuid(),
})

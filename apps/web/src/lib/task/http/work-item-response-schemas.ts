import { systemWorkItemRules } from "@open-base/core/work/task/lib/work/system-work-item-rules"
import { z } from "zod"

export const systemWorkItemResponseSchema = z.strictObject({
  workItem: systemWorkItemRules.schema,
})
export const systemWorkCommandResponseSchema = systemWorkItemResponseSchema.extend({
  replayed: z.boolean(),
})
export const systemWorkListResponseSchema = z.strictObject({
  workItems: z.array(systemWorkItemRules.schema).max(50),
  nextCursor: z.uuid().nullable(),
})
export const systemWorkHistoryResponseSchema = z.strictObject({
  revisions: z.array(systemWorkItemRules.schema).max(50),
  nextRevision: z.number().int().positive().nullable(),
})

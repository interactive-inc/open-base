import { z } from "zod"
import { systemWorkFieldsRules } from "@open-base/core/work/task/lib/work/system-work-fields-rules"
import { systemWorkActorRules } from "@open-base/core/work/task/lib/work/system-work-actor-rules"
import { systemWorkResultRules } from "@open-base/core/work/task/lib/work/system-work-result-rules"

export type SystemWorkItem = z.output<typeof schema>

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    commandId: z.uuid(),
    requestDigest: systemWorkFieldsRules.digest,
    action: z.enum([
      "create",
      "accept",
      "submit",
      "approve",
      "return",
      "request_handover",
      "accept_handover",
      "decline_handover",
      "cancel",
    ]),
    title: z.string().trim().min(1).max(300),
    instructions: systemWorkFieldsRules.content,
    acceptanceCriteria: systemWorkFieldsRules.content,
    dueAt: systemWorkFieldsRules.instant.nullable(),
    previousRevisionId: z.uuid().nullable(),
    createdBy: systemWorkActorRules.systemWorkHumanSchema,
    createdAt: systemWorkFieldsRules.instant,
    assignee: systemWorkActorRules.schema,
    accountable: systemWorkActorRules.systemWorkHumanSchema,
    state: z.enum(["offered", "active", "review_pending", "completed", "cancelled"]),
    result: systemWorkResultRules.schema.nullable(),
    handover: systemWorkResultRules.systemWorkHandoverSchema.nullable(),
    actor: systemWorkActorRules.schema,
    authentication: systemWorkActorRules.systemWorkAuthenticationSchema,
    recovery: z.boolean(),
    reason: systemWorkFieldsRules.reason,
    recordedAt: systemWorkFieldsRules.instant,
    auditEventId: z.uuid(),
  })
  .readonly()
export const systemWorkItemRules = Object.freeze({ schema })

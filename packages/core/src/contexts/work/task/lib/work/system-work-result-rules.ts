import { z } from "zod"
import { systemWorkFieldsRules } from "@open-base/core/work/task/lib/work/system-work-fields-rules"
import { systemWorkActorRules } from "@open-base/core/work/task/lib/work/system-work-actor-rules"

export type SystemWorkResult = z.output<typeof schema>

export type SystemWorkHandover = z.output<typeof systemWorkHandoverSchema>

const systemWorkEvidenceSchema = z
  .array(
    z
      .strictObject({
        attachmentId: z.string().min(1).max(64),
        sha256: systemWorkFieldsRules.digest,
      })
      .readonly(),
  )
  .max(20)
  .refine((items) => new Set(items.map((item) => item.attachmentId)).size === items.length)
  .transform((items) =>
    items.toSorted((left, right) =>
      left.attachmentId < right.attachmentId ? -1 : left.attachmentId > right.attachmentId ? 1 : 0,
    ),
  )
  .readonly()

const systemWorkResultContentSchema = z.strictObject({
  summary: systemWorkFieldsRules.content,
  evidence: systemWorkEvidenceSchema,
})

const schema = systemWorkResultContentSchema
  .extend({
    id: z.uuid().lowercase(),
    digest: systemWorkFieldsRules.digest,
    submittedAt: systemWorkFieldsRules.instant,
    submittedBy: systemWorkActorRules.schema,
  })
  .readonly()

const systemWorkHandoverSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    to: systemWorkActorRules.systemWorkHumanSchema,
    requestedBy: systemWorkActorRules.systemWorkHumanSchema,
    requestedAt: systemWorkFieldsRules.instant,
    reason: systemWorkFieldsRules.reason,
  })
  .readonly()
export const systemWorkResultRules = Object.freeze({
  systemWorkEvidenceSchema,
  systemWorkResultContentSchema,
  schema,
  systemWorkHandoverSchema,
})

import { RoutineRunValue } from "@open-base/core/work/routine/domain/values/routine-run.value"
import { z } from "zod"

const workSlug = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

const label = z.string().trim().min(1).max(100)

const reference = z.strictObject({ kind: workSlug, id: label })

export const executionInput = z
  .strictObject({
    id: z.uuid().lowercase(),
    slug: workSlug,
    definition_revision: z.number().int().positive(),
    started_at: z.iso.datetime({ precision: 3 }),
    finished_at: z.iso.datetime({ precision: 3 }),
    outcome: z.enum(["succeeded", "failed", "needs_review"]),
    summary: z.string().trim().max(1000),
    references: z.array(reference).max(20).default([]),
    corrects_id: z.uuid().lowercase().nullable().default(null),
    trigger: z.enum(["manual", "scheduled", "other"]).nullable().default(null),
    ai_assisted: z.boolean().default(false),
    tool_label: label.nullable().default(null),
  })
  .refine((value) => value.started_at <= value.finished_at && value.corrects_id !== value.id)
  .refine((value) => value.tool_label === null || value.ai_assisted)
  .refine(RoutineRunValue.acceptsText, "individual_number_detected")

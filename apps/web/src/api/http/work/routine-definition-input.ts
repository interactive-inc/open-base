import { RoutineDefinitionValue } from "@open-base/core/work/routine/domain/values/routine-definition.value"
import { z } from "zod"

const workSlug = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

const label = z.string().trim().min(1).max(100)

export const definitionInput = z
  .strictObject({
    slug: workSlug,
    expected_revision: z.number().int().min(0).max(2147483646),
    name: label,
    description: z.string().trim().max(500),
    tags: z.array(label).max(20).default([]),
    agent_id: z.uuid().lowercase().nullable().default(null),
    monitor: z
      .strictObject({
        host_id: z.uuid().lowercase(),
        interval_seconds: z.number().int().min(1).max(3600),
        config_revision: z.uuid().lowercase().nullable(),
      })
      .optional(),
    owner_employee_id: z.string().regex(/^\S{1,128}$/),
    external_app_id: label.nullable().default(null),
    document_reference: z.string().trim().min(1).max(500).nullable().default(null),
    execution_note: z.string().trim().max(500).default(""),
    status: z.enum(["active", "retired"]),
    reason: z.string().trim().min(1).max(500),
  })
  .refine((value) => value.expected_revision !== 0 || value.status === "active")
  .refine((value) => value.monitor === undefined || value.agent_id !== null)
  .refine((value) => value.external_app_id === null || value.agent_id !== null)
  .refine(RoutineDefinitionValue.acceptsText, "individual_number_detected")

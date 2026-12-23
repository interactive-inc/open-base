import { z } from "zod"

const workSlug = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

const label = z.string().trim().min(1).max(100)

const page = {
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
}

export const executionQuery = z
  .strictObject({
    ...page,
    slug: workSlug.optional(),
    agent_id: z.uuid().lowercase().optional(),
    tag: label.optional(),
    reference_kind: workSlug.optional(),
    reference_id: label.optional(),
    since: z.iso.datetime({ precision: 3 }).optional(),
  })
  .refine((value) => (value.reference_kind === undefined) === (value.reference_id === undefined))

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

export const definitionQuery = z
  .strictObject({
    ...page,
    slug: workSlug.optional(),
    tag: label.optional(),
    revision: z.coerce.number().int().positive().optional(),
  })
  .refine((value) => value.revision === undefined || value.slug !== undefined)

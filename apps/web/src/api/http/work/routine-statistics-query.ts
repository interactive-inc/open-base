import { z } from "zod"

export const statisticsQuery = z
  .strictObject({
    since: z.iso.datetime({ precision: 3 }),
    until: z.iso.datetime({ precision: 3 }),
    slug: z
      .string()
      .max(100)
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .optional(),
  })
  .refine((query) => query.since < query.until)

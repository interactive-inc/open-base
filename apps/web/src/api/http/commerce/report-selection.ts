import { z } from "zod"

const dashboard = z.string().trim().min(1).max(100)
export const reportSelection = z.union([
  z.strictObject({
    id: z.uuid().lowercase(),
    revision: z.coerce.number().int().positive().optional(),
  }),
  z.strictObject({ dashboard, offset: z.coerce.number().int().nonnegative().default(0) }),
])

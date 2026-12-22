import { z } from "zod"

export type Department = z.infer<typeof departmentSchema>

/** Companyが所有する部署の最小識別・表示値。 */
export const departmentSchema = z.object({
  id: z.number(),
  name: z.string(),
})

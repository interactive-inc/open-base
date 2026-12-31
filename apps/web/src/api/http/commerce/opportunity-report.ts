import { z } from "zod"
import { opportunityConditions } from "@/api/http/commerce/opportunity-conditions"

const dashboard = z.string().trim().min(1).max(100)
export const opportunityReport = z.strictObject({
  id: z.uuid().lowercase(),
  expected_revision: z.number().int().nonnegative().max(2147483646),
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().max(1000).default(""),
  dashboard: dashboard.nullable().default(null),
  position: z.number().int().nonnegative().max(9999).default(0),
  archived: z.boolean().default(false),
  conditions: opportunityConditions,
})

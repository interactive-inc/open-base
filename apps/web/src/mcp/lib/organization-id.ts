import { z } from "zod"

/** Company正本の会社ID。`x-company-organization-id` で送る。 */
export const organizationId = z
  .string()
  .regex(/^\S{1,255}$/)
  .describe("Company organization ID (x-company-organization-id)")

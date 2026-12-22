import { SystemAuditPageBoundaryValue } from "@open-base/core/system/audit/domain/values/audit/system-audit-page-boundary.value"
import { z } from "zod"

export const systemAuditPageBoundarySchema = z
  .string()
  .max(64)
  .transform((text, context) => {
    const boundary = SystemAuditPageBoundaryValue.parse(text)

    if (boundary instanceof Error) {
      context.addIssue({ code: "custom", message: "boundary is invalid" })
      return z.NEVER
    }

    return boundary
  })

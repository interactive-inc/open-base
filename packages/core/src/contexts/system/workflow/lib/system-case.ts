import { z } from "zod"

export type SystemCaseId = z.infer<typeof systemCaseIdSchema>
export type SystemCaseStatus = z.infer<typeof systemCaseStatusSchema>

export const systemCaseIdSchema = z.uuid().brand<"SystemCaseId">()

/** 新しいSystem案件を識別するopaque IDを検証する。 */
export function createSystemCaseId(id: string): SystemCaseId {
  return systemCaseIdSchema.parse(id)
}

export const systemCaseStatusSchema = z.enum([
  "pending",
  "approved",
  "rejected",
  "returned",
  "cancelled",
  "executed",
])

import { z } from "zod"
import { LeaveGrantEntity } from "@open-base/core/attendance/leave/domain/entities/leave-grant.entity"

/** 日、時間は換算せず、一つの付与につきどちらか一方。期限は当日を含む。 */
export const leaveGrantInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    employee_id: z.uuid().lowercase(),
    category: z.enum(["annual", "special", "other"]),
    unit: z.enum(["day", "hour"]),
    amount: z.number().multipleOf(0.5).min(0).max(100000),
    granted_on: z.iso.date(),
    expires_on: z.iso.date(),
    carryover: z
      .strictObject({
        limit: z.number().multipleOf(0.5).positive().max(100000),
        expires_on: z.iso.date(),
      })
      .nullable(),
    policy_version: z.string().trim().min(1).max(100),
    reference: z.string().trim().min(1).max(200),
  })
  .refine(LeaveGrantEntity.isConsistent)

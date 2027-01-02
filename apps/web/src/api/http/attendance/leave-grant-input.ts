import { z } from "zod"
import { LeaveGrantEntity } from "@open-base/core/attendance/leave/domain/entities/leave-grant.entity"

/** 法定分は日で付与し、協定の換算値があるときだけ時間でも消化できる。期限は当日を含む。 */
export const leaveGrantInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    employee_id: z.string().regex(/^\S{1,128}$/),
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
    annual_basis: z
      .strictObject({
        kind: z.enum(["statutory", "additional"]),
        base_date: z.iso.date(),
        hourly: z
          .strictObject({
            hours_per_day: z.number().int().positive().max(24),
            allocated_hours: z.number().int().positive().max(120),
            agreement: z.string().trim().min(1).max(200),
          })
          .optional(),
      })
      .optional(),
    policy_version: z.string().trim().min(1).max(100),
    reference: z.string().trim().min(1).max(200),
  })
  .refine(LeaveGrantEntity.isConsistent)

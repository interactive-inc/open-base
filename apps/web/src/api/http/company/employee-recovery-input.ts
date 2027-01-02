import { z } from "zod"
import { zEmployeeId } from "@/api/http/company/employee-id.schema"

const step = z
  .strictObject({
    status: z.enum(["pending", "done", "not_applicable"]),
    completed_on: z.iso.date().nullable(),
    reference: z.string().trim().min(1).max(300).nullable(),
  })
  .refine((value) =>
    value.status === "pending"
      ? value.completed_on === null
      : value.completed_on !== null && value.reference !== null,
  )
export const employeeRecoveryInput = z.strictObject({
  employee_id: zEmployeeId,
  expected_revision: z.number().int().nonnegative(),
  target: z.strictObject({
    employment_id: z.string().min(1).max(128),
    employment_revision: z.number().int().positive(),
    ends_on: z.iso.date(),
  }),
  owner_employee_id: zEmployeeId,
  checks: z.strictObject({ external_access: step, property: step, handover: step, other: step }),
  reason: z.string().trim().min(1).max(500),
})

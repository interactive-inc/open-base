import { z } from "zod"

const workforce = z
  .string()
  .regex(/^\S{1,128}$/)
  .optional()
export const opportunityConditions = z
  .strictObject({
    from: z.iso.date(),
    to: z.iso.date(),
    group_by: z.enum(["stage", "employee", "department", "month"]),
    outcome: z.enum(["open", "won", "lost"]).optional(),
    stage_id: z.uuid().lowercase().optional(),
    owner_employee_id: workforce,
    organization_unit_id: workforce,
  })
  .refine(
    ({ from, to }) => from <= to && Date.parse(to) - Date.parse(from) <= 365 * 86400000,
    "choose up to 366 days",
  )

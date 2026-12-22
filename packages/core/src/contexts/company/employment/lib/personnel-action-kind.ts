import { z } from "zod"

export const personnelActionKindSchema = z.enum([
  "hire",
  "rehire",
  "primary_assignment_started",
  "transferred",
  "concurrent_assignment_started",
  "assignment_ended",
  "position_changed",
  "manager_changed",
  "department_responsibility_started",
  "department_responsibility_ended",
  "leave_started",
  "returned",
  "retired",
  "corrected",
  "initial_state",
  "employment_revised",
])

export type PersonnelActionKind = z.infer<typeof personnelActionKindSchema>

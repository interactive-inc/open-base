import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { EmployeeTextValue } from "@open-base/core/company/kernel/domain/values/employee-text.value"
import { z } from "zod"

const code = z.string().trim().min(1).max(64)
const date = z.string().refine((value): boolean => CalendarDateValue.isValid(value))
const eventFields = { employeeCode: code, eventOn: date }
const assignmentFields = {
  departmentCode: code,
  positionCode: code.nullable(),
  managerEmployeeCode: code.nullable(),
}
const assignmentTargetFields = {
  departmentCode: code,
  assignmentType: z.enum(["primary", "concurrent"]),
}
const hire = z.strictObject({
  kind: z.literal("hire"),
  employmentType: z.enum(EmploymentTypeValue.types),
  employeeCode: code.refine(
    (value) => new EmployeeTextValue({ field: "employeeCode", value }).isCanonical,
  ),
  employeeName: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .refine((value) => new EmployeeTextValue({ field: "officialName", value }).isCanonical),
  eventOn: date,
  departmentCode: code.nullable().optional(),
  positionCode: code.nullable().optional(),
  managerEmployeeCode: code.nullable().optional(),
})
const rehire = z.strictObject({
  kind: z.literal("rehire"),
  employmentType: z.enum(EmploymentTypeValue.types),
  ...eventFields,
  departmentCode: code.nullable().optional(),
  positionCode: code.nullable().optional(),
  managerEmployeeCode: code.nullable().optional(),
})
const primaryAssignmentStarted = z.strictObject({
  kind: z.literal("primary_assignment_started"),
  ...eventFields,
  ...assignmentFields,
})
const transferred = z.strictObject({
  kind: z.literal("transferred"),
  ...eventFields,
  ...assignmentFields,
})
const concurrentAssignmentStarted = z.strictObject({
  kind: z.literal("concurrent_assignment_started"),
  ...eventFields,
  ...assignmentFields,
})
const assignmentEnded = z.strictObject({
  kind: z.literal("assignment_ended"),
  ...eventFields,
  ...assignmentTargetFields,
})
const positionChanged = z.strictObject({
  kind: z.literal("position_changed"),
  ...eventFields,
  ...assignmentTargetFields,
  positionCode: code,
  changeType: z.enum(["promotion", "demotion", "lateral", "other"]),
})
const managerChanged = z.strictObject({
  kind: z.literal("manager_changed"),
  ...eventFields,
  ...assignmentTargetFields,
  managerEmployeeCode: code.nullable(),
})
const departmentResponsibilityStarted = z.strictObject({
  kind: z.literal("department_responsibility_started"),
  ...eventFields,
  departmentCode: code,
})
const departmentResponsibilityEnded = z.strictObject({
  kind: z.literal("department_responsibility_ended"),
  ...eventFields,
  departmentCode: code,
})
const leaveStarted = z.strictObject({ kind: z.literal("leave_started"), ...eventFields })
const returned = z.strictObject({ kind: z.literal("returned"), ...eventFields })
const retired = z.strictObject({
  kind: z.literal("retired"),
  employeeCode: code,
  retirementOn: date,
})

const nonCorrectionSchemas = [
  hire,
  rehire,
  primaryAssignmentStarted,
  transferred,
  concurrentAssignmentStarted,
  assignmentEnded,
  positionChanged,
  managerChanged,
  departmentResponsibilityStarted,
  departmentResponsibilityEnded,
  leaveStarted,
  returned,
  retired,
] as const

const nonCorrectionWireSchema = z.discriminatedUnion("kind", nonCorrectionSchemas)
/** 人事の発令の依頼。役職は会社の記号で受け取り、保存の前に正規の役職名へ解決する。 */
export const wirePersonnelActionInputSchema = z.discriminatedUnion("kind", [
  ...nonCorrectionSchemas,
  z.strictObject({
    kind: z.literal("corrected"),
    eventOn: date,
    correctsActionId: z.string().uuid().lowercase(),
    reason: z.string().trim().min(1).max(2_000),
    replacementAction: nonCorrectionWireSchema,
  }),
])

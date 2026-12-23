import { ReadPersonnelPosition } from "@open-base/core/company/personnel/interface/queries/read-personnel-position"
import {
  type PersonnelActionInput,
  nonCorrectionPersonnelActionInputSchema,
  personnelActionInputSchema,
} from "@open-base/core/company/personnel/lib/lifecycle-types"
import {
  CompanyOperationError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { z } from "zod"

const code = z.string().trim().min(1).max(64)
const date = z.string().date()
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
  employmentType: z.enum(["FULL_TIME", "PART_TIME"]),
  employeeCode: code,
  employeeName: z.string().trim().min(1).max(200),
  eventOn: date,
  departmentCode: code.nullable().optional(),
  positionCode: code.nullable().optional(),
  managerEmployeeCode: code.nullable().optional(),
})
const rehire = z.strictObject({
  kind: z.literal("rehire"),
  employmentType: z.enum(["FULL_TIME", "PART_TIME"]),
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
export const wirePersonnelActionInputSchema = z.discriminatedUnion("kind", [
  ...nonCorrectionSchemas,
  z.strictObject({
    kind: z.literal("corrected"),
    eventOn: date,
    correctsActionId: z.string().uuid(),
    reason: z.string().trim().min(1).max(2_000),
    replacementAction: nonCorrectionWireSchema,
  }),
])

type NonCorrectionWireInput = z.infer<typeof nonCorrectionWireSchema>
type WirePersonnelActionInput = z.infer<typeof wirePersonnelActionInputSchema>

async function resolveNonCorrection(
  positions: ReadPersonnelPosition,
  action: NonCorrectionWireInput,
  organizationRevision: number,
): Promise<unknown> {
  if (!("positionCode" in action)) {
    return action
  }
  if (action.departmentCode == null && action.positionCode != null) {
    return new CompanyValidationError(
      "役職は配属先組織とあわせて指定してください",
      "invalid_change",
    )
  }
  const { positionCode, ...rest } = action
  if (positionCode == null) {
    return { ...rest, positionTitle: null }
  }
  const position = await positions.execute({
    code: positionCode,
    effectiveOn: action.eventOn,
    organizationRevision,
  })
  return position instanceof CompanyOperationError
    ? position
    : { ...rest, positionTitle: position.title, positionReference: position.reference }
}

/** HTTPの役職codeをCompanyの正規な役職名へ解決し、発令入力を確定する。 */
export async function resolvePersonnelActionInput(
  context: Context,
  wire: WirePersonnelActionInput,
  organizationRevision: number,
): Promise<PersonnelActionInput | CompanyOperationError> {
  const positions = new ReadPersonnelPosition(context)
  if (wire.kind === "corrected") {
    const replacement = await resolveNonCorrection(
      positions,
      wire.replacementAction,
      organizationRevision,
    )
    if (replacement instanceof CompanyOperationError) {
      return replacement
    }
    const parsedReplacement = nonCorrectionPersonnelActionInputSchema.safeParse(replacement)
    if (!parsedReplacement.success) {
      return new CompanyValidationError("人事発令が不正です", "personnel_action_invalid", {
        cause: parsedReplacement.error,
      })
    }
    const parsed = personnelActionInputSchema.safeParse({
      ...wire,
      replacementAction: parsedReplacement.data,
    })
    return parsed.success
      ? parsed.data
      : new CompanyValidationError("人事発令が不正です", "personnel_action_invalid", {
          cause: parsed.error,
        })
  }
  const resolved = await resolveNonCorrection(positions, wire, organizationRevision)
  if (resolved instanceof CompanyOperationError) {
    return resolved
  }
  const parsed = personnelActionInputSchema.safeParse(resolved)
  return parsed.success
    ? parsed.data
    : new CompanyValidationError("人事発令が不正です", "personnel_action_invalid", {
        cause: parsed.error,
      })
}

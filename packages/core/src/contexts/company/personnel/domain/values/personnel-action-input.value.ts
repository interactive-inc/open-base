import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import { z } from "zod"

const positionReferenceSchema = z.strictObject({
  organizationId: z.string().min(1).max(255),
  organizationRevision: z.number().int().nonnegative(),
  resourceId: z.string().min(1).max(255),
  resourceRevision: z.number().int().positive(),
  code: z.string().min(1).max(200),
  effectiveOn: z.string().date(),
})

const hireActionSchema = z
  .object({
    kind: z.literal("hire"),
    employmentType: z.enum(EmploymentTypeValue.types),
    employeeCode: z.string().min(1).max(200),
    employeeName: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    departmentCode: z.string().min(1).max(200).nullable().optional(),
    positionReference: positionReferenceSchema.optional(),
    positionTitle: z.string().min(1).max(200).nullable().optional(),
    managerEmployeeCode: z.string().min(1).max(200).nullable().optional(),
  })
  .strict()

const rehireActionSchema = z
  .object({
    kind: z.literal("rehire"),
    employmentType: z.enum(EmploymentTypeValue.types),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    departmentCode: z.string().min(1).max(200).nullable().optional(),
    positionReference: positionReferenceSchema.optional(),
    positionTitle: z.string().min(1).max(200).nullable().optional(),
    managerEmployeeCode: z.string().min(1).max(200).nullable().optional(),
  })
  .strict()

const primaryAssignmentStartedActionSchema = z
  .object({
    kind: z.literal("primary_assignment_started"),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    departmentCode: z.string().min(1).max(200),
    positionReference: positionReferenceSchema.optional(),
    positionTitle: z.string().min(1).max(200).nullable(),
    managerEmployeeCode: z.string().min(1).max(200).nullable(),
  })
  .strict()

const transferredActionSchema = z
  .object({
    kind: z.literal("transferred"),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    departmentCode: z.string().min(1).max(200),
    positionReference: positionReferenceSchema.optional(),
    positionTitle: z.string().min(1).max(200).nullable(),
    managerEmployeeCode: z.string().min(1).max(200).nullable(),
  })
  .strict()

const concurrentAssignmentStartedActionSchema = z
  .object({
    kind: z.literal("concurrent_assignment_started"),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    departmentCode: z.string().min(1).max(200),
    positionReference: positionReferenceSchema.optional(),
    positionTitle: z.string().min(1).max(200).nullable(),
    managerEmployeeCode: z.string().min(1).max(200).nullable(),
  })
  .strict()

const assignmentEndedActionSchema = z
  .object({
    kind: z.literal("assignment_ended"),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    departmentCode: z.string().min(1).max(200),
    assignmentType: z.enum(["primary", "concurrent"]),
  })
  .strict()

const positionChangedActionSchema = z
  .object({
    kind: z.literal("position_changed"),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    departmentCode: z.string().min(1).max(200),
    assignmentType: z.enum(["primary", "concurrent"]),
    positionReference: positionReferenceSchema.optional(),
    positionTitle: z.string().min(1).max(200),
    changeType: z.enum(["promotion", "demotion", "lateral", "other"]),
  })
  .strict()

const managerChangedActionSchema = z
  .object({
    kind: z.literal("manager_changed"),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    departmentCode: z.string().min(1).max(200),
    assignmentType: z.enum(["primary", "concurrent"]),
    managerEmployeeCode: z.string().min(1).max(200).nullable(),
  })
  .strict()

const departmentResponsibilityStartedActionSchema = z
  .object({
    kind: z.literal("department_responsibility_started"),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    departmentCode: z.string().min(1).max(200),
  })
  .strict()

const departmentResponsibilityEndedActionSchema = z
  .object({
    kind: z.literal("department_responsibility_ended"),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    departmentCode: z.string().min(1).max(200),
  })
  .strict()

const leaveStartedActionSchema = z
  .object({
    kind: z.literal("leave_started"),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
  })
  .strict()

const returnedActionSchema = z
  .object({
    kind: z.literal("returned"),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
  })
  .strict()

const retiredActionSchema = z
  .object({
    kind: z.literal("retired"),
    employeeCode: z.string().min(1).max(200),
    retirementOn: z.string().refine(CalendarDateValue.isValid),
  })
  .strict()

const nonCorrectionActionSchemas = [
  hireActionSchema,
  rehireActionSchema,
  primaryAssignmentStartedActionSchema,
  transferredActionSchema,
  concurrentAssignmentStartedActionSchema,
  assignmentEndedActionSchema,
  positionChangedActionSchema,
  managerChangedActionSchema,
  departmentResponsibilityStartedActionSchema,
  departmentResponsibilityEndedActionSchema,
  leaveStartedActionSchema,
  returnedActionSchema,
  retiredActionSchema,
] as const

const nonCorrectionActionSchema = z.discriminatedUnion("kind", nonCorrectionActionSchemas)

const correctedActionSchema = z
  .object({
    kind: z.literal("corrected"),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    correctsActionId: z.string().uuid(),
    reason: z.string().trim().min(1).max(2000),
    replacementAction: nonCorrectionActionSchema,
  })
  .strict()

const initialStateActionSchema = z
  .object({
    kind: z.literal("initial_state"),
    employmentType: z.enum(EmploymentTypeValue.types).nullable(),
    employeeCode: z.string().min(1).max(200),
    eventOn: z.string().refine(CalendarDateValue.isValid),
    initialStatus: z.enum(["active", "leave", "retired"]),
    departmentCode: z.string().min(1).max(200).nullable(),
    positionReference: positionReferenceSchema.optional(),
    positionTitle: z.string().min(1).max(200).nullable(),
    managerEmployeeCode: z.string().min(1).max(200).nullable(),
  })
  .strict()

const actionSchema = z.discriminatedUnion("kind", [
  ...nonCorrectionActionSchemas,
  correctedActionSchema,
  initialStateActionSchema,
])

type Props = Readonly<{ action: z.infer<typeof actionSchema> }>

/** 人事発令の入力。入社、異動、休職、退職などの種類ごとに必要な項目が違い、訂正は置き換える発令を中に持つ。 */
export class PersonnelActionInputValue {
  readonly action

  constructor(props: Props) {
    this.action = props.action
    Object.freeze(this)
  }

  static create(input: unknown): PersonnelActionInputValue | CompanyValidationError {
    const parsed = actionSchema.safeParse(input)

    return parsed.success
      ? new PersonnelActionInputValue({ action: parsed.data })
      : new CompanyValidationError("人事発令が不正です", "personnel_action_invalid", {
          cause: parsed.error,
        })
  }

  /** 履歴に反映する発令。訂正では置き換える発令を指す。 */
  get effective() {
    return this.action.kind === "corrected" ? this.action.replacementAction : this.action
  }

  /** 発令した人が指定した内容。役職は、確認した会社版から読んだ名前や版ではなく、指定された記号で表す。 */
  get declared(): unknown {
    return this.action.kind === "corrected"
      ? {
          ...this.action,
          replacementAction: PersonnelActionInputValue.declare(this.action.replacementAction),
        }
      : PersonnelActionInputValue.declare(this.action)
  }

  private static declare(
    action: Exclude<PersonnelActionInputValue["action"], { kind: "corrected" }>,
  ): unknown {
    if (
      !("positionTitle" in action) ||
      (action.positionReference === undefined && action.positionTitle !== null)
    ) {
      return action
    }

    return {
      ...omitKeys(action, ["positionReference", "positionTitle"]),
      positionCode: action.positionReference?.code ?? null,
    }
  }

  /** 役職の根拠が、確認した会社版と発効日に一致しないときの失敗。根拠を持たない発令は確かめない。 */
  positionReferenceError(
    expectedCompanyRevision: number | undefined,
  ): CompanyValidationError | null {
    const action = this.effective

    if (!("positionReference" in action) || action.positionReference === undefined) {
      return null
    }

    const reference = positionReferenceSchema.safeParse(action.positionReference)

    if (
      !reference.success ||
      reference.data.organizationId !== CompanyOrganizationIdValue.DEFAULT ||
      reference.data.organizationRevision !== expectedCompanyRevision ||
      reference.data.effectiveOn !== action.eventOn
    ) {
      return new CompanyValidationError(
        "役職の参照根拠が確認した会社版・発効日と一致しません",
        "invalid_change",
      )
    }

    return null
  }
}

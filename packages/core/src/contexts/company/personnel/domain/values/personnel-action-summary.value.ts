import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { z } from "zod"

const departmentSnapshotSchema = z
  .object({
    code: z.string(),
    name: z.string(),
  })
  .strict()

const assignmentSummaryFields = {
  eventOn: z.string(),
  department: departmentSnapshotSchema,
  assignmentType: z.enum(["primary", "concurrent"]),
}

const summarySchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.enum(["hire", "rehire"]),
      employmentType: z.enum(EmploymentTypeValue.types).optional(),
      eventOn: z.string(),
      department: departmentSnapshotSchema.nullable(),
      positionTitle: z.string().nullable(),
      managerEmployeeCode: z.string().nullable(),
      status: z.literal("active"),
    })
    .strict(),
  z
    .object({
      kind: z.enum(["primary_assignment_started", "transferred", "concurrent_assignment_started"]),
      ...assignmentSummaryFields,
      positionTitle: z.string().nullable(),
      managerEmployeeCode: z.string().nullable(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("assignment_ended"),
      ...assignmentSummaryFields,
    })
    .strict(),
  z
    .object({
      kind: z.literal("position_changed"),
      ...assignmentSummaryFields,
      previousPositionTitle: z.string().nullable(),
      positionTitle: z.string(),
      changeType: z.enum(["promotion", "demotion", "lateral", "other"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("manager_changed"),
      ...assignmentSummaryFields,
      previousManagerEmployeeCode: z.string().nullable(),
      managerEmployeeCode: z.string().nullable(),
    })
    .strict(),
  z
    .object({
      kind: z.enum(["department_responsibility_started", "department_responsibility_ended"]),
      eventOn: z.string(),
      department: departmentSnapshotSchema,
    })
    .strict(),
  z
    .object({
      kind: z.enum(["leave_started", "returned"]),
      eventOn: z.string(),
      status: z.enum(["active", "leave"]),
    })
    .strict(),
  z
    .object({
      kind: z.literal("retired"),
      eventOn: z.string(),
      status: z.literal("retired"),
    })
    .strict(),
  z
    .object({
      kind: z.literal("corrected"),
      eventOn: z.string(),
      correctsActionId: z.string(),
      replacementKind: z.enum([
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
      ]),
      replacementEventOn: z.string().date().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("initial_state"),
      eventOn: z.string(),
      employmentType: z.enum(EmploymentTypeValue.types).optional(),
      department: departmentSnapshotSchema.nullable(),
      positionTitle: z.string().nullable(),
      managerEmployeeCode: z.string().nullable(),
      status: z.enum(["active", "leave", "retired"]),
      employeeId: z.string().optional(),
      employmentId: z.string().optional(),
      actorAccountId: z.string().nullable().optional(),
      reason: z.string().optional(),
    })
    .strict(),
  z
    .object({
      kind: z.literal("employment_revised"),
      eventOn: z.string(),
      employeeId: z.string(),
      status: z.enum(["active", "leave", "retired"]),
      resourceId: z.string(),
      resourceRevision: z.number().int().positive(),
      resource: z.record(z.string(), z.json()),
      reason: z.string(),
    })
    .strict(),
])

type Props = Readonly<{ detail: z.infer<typeof summarySchema> }>

/** 確定した人事発令の要約。発令の種類ごとに、履歴へ表示する値を記録時点の名称で残す。 */
export class PersonnelActionSummaryValue {
  readonly detail

  private constructor(props: Props) {
    this.detail = Object.freeze(props.detail)
    Object.freeze(this)
  }

  static create(input: unknown): PersonnelActionSummaryValue | CompanyValidationError {
    const parsed = summarySchema.safeParse(input)

    return parsed.success
      ? new PersonnelActionSummaryValue({ detail: parsed.data })
      : new CompanyValidationError("人事発令の形式が不正です", "personnel_action_invalid", {
          cause: parsed.error,
        })
  }

  /** 自分で組み立てた要約と保存した要約を読む。形が違えば記録が壊れているので例外にする。 */
  static restore(input: unknown): PersonnelActionSummaryValue {
    return new PersonnelActionSummaryValue({ detail: summarySchema.parse(input) })
  }
}

import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { z } from "zod"

const codeSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-zA-Z0-9_-]+$/)

const responsibilityTypeSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[A-Z][A-Z0-9_]*$/)

const approverSelectorSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("employee"), employee_code: codeSchema }),
  z.object({ type: z.literal("direct_manager") }),
  z.object({ type: z.literal("department_manager") }),
  z.object({ type: z.literal("target_department_manager") }),
  z.object({
    type: z.literal("responsibility"),
    responsibility_type: responsibilityTypeSchema,
    organization_unit_code: codeSchema.nullable().default(null),
  }),
  z.object({ type: z.literal("management_chain") }),
])

const governanceAuthoritySchema = z.strictObject({
  organization_id: z.literal(CompanyOrganizationIdValue.DEFAULT),
  responsibility_code: z.string().trim().min(1).max(255),
  scope: z
    .discriminatedUnion("scope_type", [
      z.strictObject({
        scope_type: z.enum(["organization-unit", "legal-entity", "site", "workplace"]),
        scope_id: z.string().regex(/^\S{1,255}$/),
      }),
      z.strictObject({
        scope_type: z.literal("region"),
        region_code: z.string().trim().min(1).max(255),
      }),
      z.strictObject({
        scope_type: z.literal("amount"),
        currency_code: z.string().regex(/^[A-Z]{3}$/),
        amount_field: z.string().min(1).max(200),
      }),
    ])
    .nullable(),
})

const conditionSchema = z.object({
  source: z.enum(["payload", "applicant"]),
  field: z.string().min(1).max(200),
  operator: z.enum(["eq", "neq", "gt", "gte", "lt", "lte", "in", "exists"]),
  value: z.unknown().optional(),
})

const stepSchema = z
  .object({
    key: codeSchema,
    name: z.string().min(1).max(200),
    approvers: z.array(approverSelectorSchema).max(20),
    governance_authority: governanceAuthoritySchema.optional(),
    approval_mode: z.enum(["any", "all", "minimum"]).default("any"),
    minimum_approvals: z.number().int().min(1).max(100).optional(),
    condition_mode: z.enum(["all", "any"]).default("all"),
    conditions: z.array(conditionSchema).max(20).default([]),
    due_days: z.number().int().min(0).max(365).nullable().default(null),
    escalation_approvers: z.array(approverSelectorSchema).max(20).default([]),
    rejection_behavior: z.enum(["reject", "return"]).default("reject"),
    allow_delegation: z.boolean().default(true),
  })
  .superRefine((step, ctx) => {
    if (step.governance_authority !== undefined) {
      if (
        step.approvers.length !== 0 ||
        step.escalation_approvers.length !== 0 ||
        step.approval_mode !== "any" ||
        step.minimum_approvals !== undefined
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["governance_authority"],
          message: "governance authority defines its own candidates and quorum",
        })
      }
    } else if (step.approvers.length === 0) {
      ctx.addIssue({ code: "custom", path: ["approvers"], message: "approvers are required" })
    }
    if (step.approval_mode === "minimum" && step.minimum_approvals === undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["minimum_approvals"],
        message: "minimum_approvals is required for minimum mode",
      })
    }
  })

const workflowSchema = z
  .object({
    version: z.literal(1),
    steps: z.array(stepSchema).min(1).max(20),
  })
  .superRefine((workflow, ctx) => {
    const seen = new Set<string>()

    for (const entry of workflow.steps.entries()) {
      if (seen.has(entry[1].key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["steps", entry[0], "key"],
          message: "step key must be unique",
        })
      }

      seen.add(entry[1].key)
    }
  })

const policySchema = z
  .object({
    schemaVersion: z.literal(1),
    qualificationContext: z.literal("company"),
    approverRoles: z.array(z.string().min(1).max(100)).max(20),
    workflow: workflowSchema.nullable(),
    workflowRevision: z.number().int().nonnegative(),
  })
  .strict()
  .superRefine((policy, context) => {
    if ((policy.workflow === null) !== (policy.workflowRevision === 0)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["workflowRevision"],
        message: "workflow and workflowRevision must advance together",
      })
    }
  })

type Props = Readonly<{
  schemaVersion: 1
  qualificationContext: "company"
  approverRoles: ReadonlyArray<string>
  workflow: z.infer<typeof workflowSchema> | null
  workflowRevision: number
}>

type Applicant = {
  employeeId: EmployeeId
  employeeCode: string | null
  employmentStatus: string | null
  organizationUnitId: string | null
  organizationUnitCode: string | null
  organizationUnitName: string | null
  positionTitle: string | null
}

/** Companyの判断方針。承認経路の形と、申請ごとにどの段階を通るかを決める。 */
export class CompanyProcedureDecisionValue {
  readonly schemaVersion: Props["schemaVersion"]
  readonly qualificationContext: Props["qualificationContext"]
  readonly approverRoles: Props["approverRoles"]
  readonly workflow: Props["workflow"]
  readonly workflowRevision: Props["workflowRevision"]

  private constructor(props: Props) {
    this.schemaVersion = props.schemaVersion
    this.qualificationContext = props.qualificationContext
    this.approverRoles = Object.freeze([...props.approverRoles])
    this.workflow = props.workflow
    this.workflowRevision = props.workflowRevision
    Object.freeze(this)
  }

  static create(
    input: Readonly<{
      approverRoles: ReadonlyArray<string>
      workflow: unknown
      workflowRevision?: number
    }>,
  ): CompanyProcedureDecisionValue | Error {
    const parsed = policySchema.safeParse({
      schemaVersion: 1,
      qualificationContext: "company",
      approverRoles: [...input.approverRoles],
      workflow: input.workflow,
      workflowRevision: input.workflowRevision ?? (input.workflow === null ? 0 : 1),
    })

    return parsed.success
      ? new CompanyProcedureDecisionValue(parsed.data)
      : new Error("invalid Company procedure policy", {
          cause: parsed.error,
        })
  }

  static parse(input: unknown): CompanyProcedureDecisionValue | Error {
    const current = policySchema.safeParse(input)

    return current.success
      ? new CompanyProcedureDecisionValue(current.data)
      : new Error("invalid Company procedure policy", { cause: current.error })
  }

  /**
   * 適用条件を満たすワークフローステップを絞り込む。
   * 条件のないステップは常に適用。condition_mode が all なら全条件成立、それ以外は一つでも成立で適用
   */
  applicableSteps(props: {
    payload: unknown
    applicant: Applicant
  }): ReadonlyArray<NonNullable<Props["workflow"]>["steps"][number]> {
    if (this.workflow === null) {
      return []
    }

    return this.workflow.steps.filter((step) => {
      if (step.conditions.length === 0) {
        return true
      }

      const results = step.conditions.map((condition) => {
        const source = condition.source === "payload" ? props.payload : props.applicant
        const actual = this.readPath(source, condition.field)

        return this.compare(actual, condition.operator, condition.value)
      })

      return step.condition_mode === "all" ? results.every(Boolean) : results.some(Boolean)
    })
  }

  private readPath(value: unknown, path: string): unknown {
    let current = value

    for (const segment of path.split(".")) {
      if (typeof current !== "object" || current === null || Array.isArray(current)) {
        return undefined
      }

      const descriptor = Object.getOwnPropertyDescriptor(current, segment)

      if (descriptor === undefined || !("value" in descriptor)) {
        return undefined
      }

      current = descriptor.value
    }

    return current
  }

  private compare(
    actual: unknown,
    operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "in" | "exists",
    expected: unknown,
  ): boolean {
    if (operator === "exists") {
      return actual !== undefined && actual !== null
    }

    if (operator === "eq") {
      return actual === expected
    }

    if (operator === "neq") {
      return actual !== expected
    }

    if (operator === "in") {
      return Array.isArray(expected) && expected.includes(actual)
    }

    if (typeof actual !== "number" || typeof expected !== "number") {
      return false
    }

    if (operator === "gt") {
      return actual > expected
    }

    if (operator === "gte") {
      return actual >= expected
    }

    if (operator === "lt") {
      return actual < expected
    }

    return actual <= expected
  }
}

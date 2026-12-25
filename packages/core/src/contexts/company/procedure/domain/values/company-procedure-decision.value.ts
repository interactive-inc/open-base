import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { UndecidableWorkflowStepError } from "@open-base/core/company/procedure/domain/errors"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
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
    /**
     * 前の段階で判断した人と、その人に判断を委ねた人を、この段階の判断から外す。上長の連なりで選ぶ手続きでは同じ人が
     * 続けて判断するので、設定しなければ外さない。
     */
    exclude_prior_deciders: z.boolean().default(false),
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

type Step = z.output<typeof stepSchema>

/** 条件が読める、申請者の属性。 */
const applicantFields = [
  "employeeId",
  "employeeCode",
  "employmentStatus",
  "organizationUnitId",
  "organizationUnitCode",
  "organizationUnitName",
  "positionTitle",
] as const

type Condition = Step["conditions"][number]

/** 条件が読む先。 */
type Sources = Readonly<Record<Condition["source"], unknown>>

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

  /** 名指しした承認者の従業員番号。番号の指す人が保存までに変わっていないことを、保存と同時に確かめるために使う。 */
  get employeeCodes(): ReadonlyArray<string> {
    return (this.workflow?.steps ?? [])
      .flatMap((step) => [...step.approvers, ...step.escalation_approvers])
      .flatMap((selector) => (selector.type === "employee" ? [selector.employee_code] : []))
  }

  /**
   * 申請が通る段階を順に返す。条件の無い段階は必ず通り、`condition_mode` が all なら全て、any なら一つの条件が成り立つと通る。
   * 決められない条件のせいで、通るかどうかが決まらなければ、段階を飛ばさずに断る。
   */
  applicableSteps(
    props: Readonly<{
      payload: unknown
      applicant: Readonly<Record<(typeof applicantFields)[number], string | null>>
    }>,
  ): ReadonlyArray<Step> | UndecidableWorkflowStepError {
    const steps: Step[] = []

    for (const step of this.workflow?.steps ?? []) {
      const answers = step.conditions.map((condition) => this.answer(condition, props))
      const isAny = step.condition_mode === "any"
      const applies = isAny ? answers.includes(true) : !answers.includes(false)
      const undecided = step.conditions[answers.indexOf(null)]

      // all は成り立たない条件が一つ、any は成り立つ条件が一つあれば、残りを決められなくても答えは変わらない。
      if (undecided !== undefined && applies !== isAny) {
        return new UndecidableWorkflowStepError(step.key, undecided.field)
      }

      if (applies || step.conditions.length === 0) {
        steps.push(step)
      }
    }

    return steps
  }

  /**
   * 様式の項目を全て埋めても決められない条件の項目。項目が様式にも申請者の属性にも無いか、値を比べられない。申請のたびに
   * 断ることになるので、公開のときに見つける。
   */
  undecidableFields(
    formFields: ReadonlyArray<Readonly<{ id: string; type: string }>>,
  ): ReadonlyArray<string> {
    const filled = {
      payload: Object.fromEntries(
        formFields.map((field) => [field.id, field.type === "number" ? 0 : ""]),
      ),
      applicant: Object.fromEntries(applicantFields.map((field) => [field, ""])),
    }

    return (this.workflow?.steps ?? [])
      .flatMap((step) => step.conditions)
      .filter(
        (condition) =>
          this.read(condition, filled) === undefined || this.answer(condition, filled) === null,
      )
      .map((condition) => condition.field)
  }

  /** 条件が成り立つか。読む項目が無いか、値を比べられないときは、決められないので null を返す。 */
  private answer(condition: Condition, sources: Sources): boolean | null {
    const actual = this.read(condition, sources)

    // 申請者の属性は、値が無くても null で渡る。無いのは、属性の名前が違うとき。
    if (actual === undefined && condition.source === "applicant") {
      return null
    }

    if (condition.operator === "exists") {
      return actual !== undefined && actual !== null
    }

    // 役職の無い人もいるので、申請者の属性の null は、ほかの値と同じように比べる。
    if (condition.source === "payload" && (actual === undefined || actual === null)) {
      return null
    }

    return this.compare(actual, condition.operator, condition.value)
  }

  private read(condition: Condition, sources: Sources): unknown {
    return this.readPath(sources[condition.source], condition.field)
  }

  /** `.` で区切った名前を順にたどる。配列は添字だけでたどる。 */
  private readPath(value: unknown, path: string): unknown {
    let current = value

    for (const segment of path.split(".")) {
      if (
        typeof current !== "object" ||
        current === null ||
        (Array.isArray(current) && !/^\d+$/.test(segment))
      ) {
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

  /** 値の組が条件に合うか。数の大小を数でない値で、`in` を配列でない値で比べたときは null を返す。 */
  private compare(
    actual: unknown,
    operator: "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "in",
    expected: unknown,
  ): boolean | null {
    if (operator === "eq") {
      return this.isSameJson(actual, expected)
    }

    if (operator === "neq") {
      return !this.isSameJson(actual, expected)
    }

    if (operator === "in") {
      return Array.isArray(expected)
        ? expected.some((candidate) => this.isSameJson(actual, candidate))
        : null
    }

    if (typeof actual !== "number" || typeof expected !== "number") {
      return null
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

  /** JSONの形で同じ値か。本文は配列や入れ子も持つので、キーの順をそろえて比べる。無い値は null と同じに扱う。 */
  private isSameJson(left: unknown, right: unknown): boolean {
    const canonicalLeft = CanonicalSystemJsonValue.create(left ?? null)
    const canonicalRight = CanonicalSystemJsonValue.create(right ?? null)

    return (
      !(canonicalLeft instanceof Error) &&
      !(canonicalRight instanceof Error) &&
      canonicalLeft.equals(canonicalRight)
    )
  }
}

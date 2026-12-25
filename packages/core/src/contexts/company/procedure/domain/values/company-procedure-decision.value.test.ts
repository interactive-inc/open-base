import { expect, test } from "vitest"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"

const employee = { type: "employee", employee_code: "REVIEWER" }
const role = { type: "role", role_key: "reviewer" }

test.each([
  { field: "approvers", selectors: [role], roleIndex: 0 },
  { field: "approvers", selectors: [employee, role], roleIndex: 1 },
  { field: "escalation_approvers", selectors: [role], roleIndex: 0 },
  { field: "escalation_approvers", selectors: [employee, role], roleIndex: 1 },
])("rejects role selectors in $field at index $roleIndex", (scenario) => {
  const workflow = {
    version: 1,
    steps: [
      {
        key: "review",
        name: "Review",
        approvers: [employee],
        escalation_approvers: [],
        [scenario.field]: scenario.selectors,
      },
    ],
  }
  const policy = CompanyProcedureDecisionValue.parse({
    schemaVersion: 1,
    qualificationContext: "company",
    approverRoles: [],
    workflow,
    workflowRevision: 1,
  })

  expect(policy).toBeInstanceOf(Error)
  if (!(policy instanceof Error)) {
    throw new Error("role policy was accepted")
  }

  expect(policy.cause).toMatchObject({
    issues: expect.arrayContaining([
      expect.objectContaining({
        path: ["workflow", "steps", 0, scenario.field, scenario.roleIndex, "type"],
      }),
    ]),
  })
})

test.each([
  employee,
  { type: "direct_manager" },
  { type: "department_manager" },
  { type: "target_department_manager" },
  { type: "responsibility", responsibility_type: "APPROVE", organization_unit_code: null },
  { type: "responsibility", responsibility_type: "APPROVE", organization_unit_code: "ROOT" },
  { type: "management_chain" },
])("accepts executable selectors in both candidate lists: %j", (input) => {
  const workflow = {
    version: 1,
    steps: [
      {
        key: "review",
        name: "Review",
        approvers: [input],
        escalation_approvers: [input],
      },
    ],
  }

  const policy = CompanyProcedureDecisionValue.create({ approverRoles: [], workflow })

  if (policy instanceof Error) {
    throw policy
  }

  expect(CompanyProcedureDecisionValue.parse(policy)).toEqual(policy)
  expect(policy.workflow?.steps[0]?.approvers).toEqual([input])
  expect(policy.workflow?.steps[0]?.escalation_approvers).toEqual([input])
})

test.each([role, { type: "technical_role", roleKey: "reviewer" }, { type: "unknown" }])(
  "rejects unsupported selector: %j",
  (selector) => {
    const policy = CompanyProcedureDecisionValue.create({
      approverRoles: [],
      workflow: { version: 1, steps: [{ key: "review", name: "Review", approvers: [selector] }] },
    })

    expect(policy).toBeInstanceOf(Error)
  },
)

test("前の段階で判断した人を外す設定は、書かなければ外さない", () => {
  const settings = [{}, { exclude_prior_deciders: false }, { exclude_prior_deciders: true }]
  const policy = CompanyProcedureDecisionValue.parse({
    schemaVersion: 1,
    qualificationContext: "company",
    approverRoles: [],
    workflow: {
      version: 1,
      steps: settings.map((setting, index) => ({
        key: `step-${index}`,
        name: "Review",
        approvers: [employee],
        ...setting,
      })),
    },
    workflowRevision: 1,
  })

  if (policy instanceof Error) {
    throw policy
  }

  expect(policy.workflow?.steps.map((step) => step.exclude_prior_deciders)).toEqual([
    false,
    false,
    true,
  ])
})

test("名指しした従業員番号を、全ての段階と期限を過ぎてから加わる人から集める", () => {
  const named = (code: string) => ({ type: "employee", employee_code: code })
  const policy = CompanyProcedureDecisionValue.create({
    approverRoles: [],
    workflow: {
      version: 1,
      steps: [
        {
          key: "first",
          name: "First",
          approvers: [named("A"), { type: "direct_manager" }],
          escalation_approvers: [named("B")],
        },
        { key: "second", name: "Second", approvers: [named("C")] },
      ],
    },
  })

  expect(policy).toMatchObject({ employeeCodes: ["A", "B", "C"] })
  expect(CompanyProcedureDecisionValue.create({ approverRoles: [], workflow: null })).toMatchObject(
    { employeeCodes: [] },
  )
})

type Condition = Readonly<{
  source?: "payload" | "applicant"
  field: string
  operator: string
  value?: unknown
}>

const applicant = {
  employeeId: WorkforceIdValue.restore("employee", "01900061-0000-7000-8000-000000000001"),
  employeeCode: "APPLICANT",
  employmentStatus: "ACTIVE",
  organizationUnitId: null,
  organizationUnitCode: null,
  organizationUnitName: null,
  positionTitle: null,
}

/** 条件の付いた段階の前後に、条件の無い段階を置いた規程。 */
function policyWith(conditions: ReadonlyArray<Condition>, mode: "all" | "any" = "all") {
  const step = (key: string) => ({ key, name: key, approvers: [employee] })
  const policy = CompanyProcedureDecisionValue.create({
    approverRoles: [],
    workflow: {
      version: 1,
      steps: [
        step("first"),
        {
          ...step("conditional"),
          condition_mode: mode,
          conditions: conditions.map((condition) => ({ source: "payload", ...condition })),
        },
        step("last"),
      ],
    },
  })

  if (policy instanceof Error) {
    throw policy
  }

  return policy
}

/** 条件の付いた段階を通るか。決められなければ、読めなかった項目の名前を返す。 */
function passes(conditions: ReadonlyArray<Condition>, payload: unknown, mode?: "all" | "any") {
  const steps = policyWith(conditions, mode).applicableSteps({ payload, applicant })

  if (steps instanceof Error) {
    return steps.message.replace("workflow step condition cannot be decided: conditional: ", "")
  }

  expect(steps.at(0)?.key).toBe("first")
  expect(steps.at(-1)?.key).toBe("last")

  return steps.length === 3
}

const over = { field: "amount", operator: "gt", value: 1000 }
const urgent = { field: "urgency", operator: "eq", value: "high" }

test.each([
  { operator: "eq", value: 1, holds: { 1: true, 2: false } },
  { operator: "neq", value: 1, holds: { 1: false, 2: true } },
  { operator: "gt", value: 1, holds: { 1: false, 2: true } },
  { operator: "gte", value: 2, holds: { 1: false, 2: true } },
  { operator: "lt", value: 2, holds: { 1: true, 2: false } },
  { operator: "lte", value: 1, holds: { 1: true, 2: false } },
  { operator: "in", value: [1, 3], holds: { 1: true, 2: false } },
])("$operator の条件は、本文の値で答える", (scenario) => {
  for (const [amount, expected] of Object.entries(scenario.holds)) {
    expect(passes([{ field: "amount", ...scenario }], { amount: Number(amount) })).toBe(expected)
  }
})

test.each(["eq", "neq", "gt", "gte", "lt", "lte", "in"])(
  "%s の条件の項目が本文に無いか null なら、段階を飛ばさずに断る",
  (operator) => {
    const condition = { field: "amount", operator, value: operator === "in" ? [1] : 1 }

    for (const payload of [{}, { amount: null }, { amount: undefined }, null]) {
      expect(passes([condition], payload)).toBe("amount")
    }
  },
)

test.each([
  ["1500", 1000],
  [true, 1000],
  [{ value: 1500 }, 1000],
  [1500, "1000"],
  [1500, undefined],
])("数の比べに数でない値（%j と %j）が来たら、段階を飛ばさずに断る", (amount, value) => {
  for (const operator of ["gt", "gte", "lt", "lte"]) {
    expect(passes([{ field: "amount", operator, value }], { amount })).toBe("amount")
  }
})

test("in の値が配列でなければ、段階を飛ばさずに断る", () => {
  for (const value of ["high", { 0: "high" }, undefined]) {
    expect(passes([{ ...urgent, operator: "in", value }], { urgency: "high" })).toBe("urgency")
  }
})

test("項目があるかを見る条件は、無い項目にも答える", () => {
  const exists = { field: "amount", operator: "exists" }

  expect(passes([exists], { amount: 0 })).toBe(true)
  expect(passes([exists], { amount: null })).toBe(false)
  expect(passes([exists], {})).toBe(false)
})

test("all は成り立たない条件が一つ、any は成り立つ条件が一つあれば、決められない条件が残っていても決まる", () => {
  // どちらの並びでも、決められない条件（amount が無い）は答えを変えない。
  for (const conditions of [
    [over, urgent],
    [urgent, over],
  ]) {
    expect(passes(conditions, { urgency: "low" }, "all")).toBe(false)
    expect(passes(conditions, { urgency: "high" }, "any")).toBe(true)
    expect(passes(conditions, { urgency: "high" }, "all")).toBe("amount")
    expect(passes(conditions, { urgency: "low" }, "any")).toBe("amount")
  }
})

test("省ける項目は、all で exists と並べれば止まらない", () => {
  const conditions = [{ field: "amount", operator: "exists" }, over]

  expect(passes(conditions, {})).toBe(false)
  expect(passes(conditions, { amount: 1500 })).toBe(true)
  expect(passes(conditions, { amount: 500 })).toBe(false)
})

test("申請者の属性は、値が無くても決まる", () => {
  const position = { source: "applicant" as const, field: "positionTitle" }

  expect(passes([{ ...position, operator: "eq", value: "Manager" }], {})).toBe(false)
  expect(passes([{ ...position, operator: "neq", value: "Manager" }], {})).toBe(true)
  expect(passes([{ ...position, operator: "in", value: ["Manager"] }], {})).toBe(false)
  expect(passes([{ ...position, operator: "exists" }], {})).toBe(false)
  expect(
    passes([{ ...position, field: "employeeCode", operator: "eq", value: "APPLICANT" }], {}),
  ).toBe(true)
})

test.each([
  { field: "position_title", operator: "eq", value: "Manager" },
  { field: "position_title", operator: "neq", value: "Manager" },
  { field: "position_title", operator: "exists" },
  { field: "employeeCode", operator: "gt", value: 1 },
  { field: "employeeCode", operator: "in", value: "APPLICANT" },
])("申請者の属性が無いか比べられなければ、段階を飛ばさずに断る: %j", (condition) => {
  expect(passes([{ source: "applicant", ...condition }], {})).toBe(condition.field)
})

test("配列は添字でたどり、値はキーの順によらずJSONの形で比べる", () => {
  const payload = { goals: [{ weight: 60, tags: ["a", "b"] }, { owner: { name: "x", rank: 1 } }] }

  expect(passes([{ field: "goals.0.weight", operator: "gte", value: 50 }], payload)).toBe(true)
  expect(passes([{ field: "goals.0.tags", operator: "eq", value: ["a", "b"] }], payload)).toBe(true)
  expect(passes([{ field: "goals.0.tags", operator: "eq", value: ["b", "a"] }], payload)).toBe(
    false,
  )
  expect(
    passes([{ field: "goals.1.owner", operator: "in", value: [{ rank: 1, name: "x" }] }], payload),
  ).toBe(true)

  for (const field of ["goals.2.weight", "goals.length", "goals.first", "goals.0.weight.unit"]) {
    expect(passes([{ field, operator: "neq", value: 1 }], payload)).toBe(field)
  }
})

const form = [
  { id: "amount", type: "number" },
  { id: "kind", type: "select" },
  { id: "period.from", type: "date" },
]

test("様式の項目を全て埋めれば決まる条件は、公開を止めない", () => {
  const policy = policyWith([
    over,
    { field: "amount", operator: "exists" },
    { field: "kind", operator: "in", value: ["purchase"] },
    { source: "applicant", field: "positionTitle", operator: "neq", value: "Manager" },
  ])

  expect(policy.undecidableFields(form)).toEqual([])
})

test.each([
  { field: "total", operator: "exists" },
  { field: "total", operator: "neq", value: 1 },
  // 名前に「.」のある項目は、条件からは入れ子として読まれて見つからない。
  { field: "period.from", operator: "exists" },
  { field: "kind", operator: "gt", value: 1 },
  { field: "amount", operator: "gt", value: "1000" },
  { field: "kind", operator: "in", value: "purchase" },
  { source: "applicant" as const, field: "position_title", operator: "exists" },
  { source: "applicant" as const, field: "employeeCode", operator: "gt", value: 1 },
])("様式の項目を全て埋めても決められない条件を見つける: %j", (condition) => {
  expect(policyWith([over, condition]).undecidableFields(form)).toEqual([condition.field])
})

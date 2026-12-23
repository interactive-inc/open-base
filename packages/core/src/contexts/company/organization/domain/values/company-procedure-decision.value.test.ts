import { expect, test } from "vitest"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/organization/domain/values/company-procedure-decision.value"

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

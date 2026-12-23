import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { expect, test } from "vitest"
import { ConsolidateCompanyProcedureCandidatesService } from "@open-base/core/company/organization/domain/services/consolidate-company-procedure-candidates.service"
import type { WorkflowStepCandidateSnapshot } from "@open-base/core/company/organization/domain/values/workflow-step-candidate-snapshot.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"

const primary: WorkflowStepCandidateSnapshot = {
  employeeId: WorkforceIdValue.restoreOpaque("employee", "employee:reviewer"),
  accountId: new AccountIdValue({ value: "3c9d7e5f-1a2b-4c3d-8e4f-5a6b7c8d9e0f" }).value,
  source: "primary",
  selectorsJson: JSON.stringify([
    {
      selector_index: 0,
      selector: { type: "employee", employee_code: "REVIEWER" },
      evidence: { kind: "employee" },
    },
  ]),
  eligibleFrom: null,
  resolvedAt: "2026-01-01T00:00:00.000Z",
}
const escalation: WorkflowStepCandidateSnapshot = {
  ...primary,
  source: "escalation",
  eligibleFrom: "2026-01-02T00:00:00.000Z",
  selectorsJson: JSON.stringify([
    {
      selector_index: 0,
      selector: {
        type: "responsibility",
        responsibility_type: "APPROVE",
        organization_unit_code: null,
      },
      evidence: { kind: "responsibility" },
    },
  ]),
}

test("overlapping Account retains primary eligibility and both selector evidence", () => {
  const candidates = new ConsolidateCompanyProcedureCandidatesService().consolidate([
    primary,
    escalation,
  ])
  expect(candidates).toHaveLength(1)
  expect(candidates[0]).toEqual({
    ...primary,
    selectorsJson: JSON.stringify([
      ...JSON.parse(primary.selectorsJson),
      ...JSON.parse(escalation.selectorsJson),
    ]),
  })
})

test("primary eligibility wins even when escalation is encountered first", () => {
  const candidates = new ConsolidateCompanyProcedureCandidatesService().consolidate([
    escalation,
    primary,
  ])
  expect(candidates).toHaveLength(1)
  expect(candidates[0]?.source).toBe("primary")
  expect(candidates[0]?.eligibleFrom).toBeNull()
})

test("distinct Accounts retain ordering and unchanged evidence", () => {
  const other = {
    ...escalation,
    accountId: new AccountIdValue({ value: "4c9d7e5f-1a2b-4c3d-8e4f-5a6b7c8d9e0f" }).value,
  }
  expect(new ConsolidateCompanyProcedureCandidatesService().consolidate([primary, other])).toEqual([
    primary,
    other,
  ])
})

test("same selector overlap is consolidated without losing either qualification", () => {
  const candidates = new ConsolidateCompanyProcedureCandidatesService().consolidate([
    primary,
    { ...escalation, selectorsJson: primary.selectorsJson },
  ])
  expect(candidates).toHaveLength(1)
  expect(JSON.parse(candidates[0]?.selectorsJson ?? "[]")).toHaveLength(2)
})

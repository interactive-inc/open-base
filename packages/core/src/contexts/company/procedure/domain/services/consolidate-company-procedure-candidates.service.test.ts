import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { expect, test } from "vitest"
import { ConsolidateCompanyProcedureCandidatesService } from "@open-base/core/company/procedure/domain/services/consolidate-company-procedure-candidates.service"
import type { WorkflowStepCandidateSnapshot } from "@open-base/core/company/procedure/domain/values/workflow-step-candidate-snapshot.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"

const primary: WorkflowStepCandidateSnapshot = {
  employeeId: WorkforceIdValue.restore("employee", "employee:reviewer"),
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

const match = (employeeId: string, accountId: string, index: number) => ({
  employeeId,
  accountId,
  provenance: {
    selector_index: index,
    selector: { type: "direct_manager" },
    evidence: { employeeId },
  },
})

test("候補の根拠を残し、従業員ごとにまとめた順で通常候補の人数を数える", () => {
  const matches = [
    match("one", "a", 0),
    match("two", "b", 0),
    match("one", "c", 0),
    match("one", "a", 1),
    match("three", "d", 2),
    match("one", "a", 2),
  ]
  const selected = new ConsolidateCompanyProcedureCandidatesService().resolve({
    step: { approvers: [{}, {}], approval_mode: "all" },
    matches,
    resolvedAt: primary.resolvedAt,
    dueAt: escalation.eligibleFrom,
  })
  expect(selected?.requiredApprovals).toBe(2)
  expect(selected?.candidates.map((row) => row.accountId)).toEqual(["a", "c", "b", "d"])
  expect(selected?.candidates[0]).toMatchObject({
    source: "primary",
    eligibleFrom: null,
    selectorsJson: JSON.stringify([
      match("one", "a", 0).provenance,
      match("one", "a", 1).provenance,
      match("one", "a", 0).provenance,
    ]),
  })
  expect(selected?.candidates[3]).toMatchObject({
    source: "escalation",
    eligibleFrom: escalation.eligibleFrom,
    selectorsJson: JSON.stringify([match("three", "d", 0).provenance]),
  })
  expect(matches[4]?.provenance.selector_index).toBe(2)
})

test("期限後の候補や、除外された人と重複したアカウントは通常の必要人数に含めない", () => {
  const service = new ConsolidateCompanyProcedureCandidatesService()
  const props = {
    matches: [
      match("one", "a", 0),
      match("two", "a", 0),
      match("three", "b", 0),
      match("four", "c", 1),
    ],
    resolvedAt: primary.resolvedAt,
    dueAt: escalation.eligibleFrom,
    excludedEmployeeIds: new Set(["three"]),
  }
  const approvers = [{}]
  expect(
    service.resolve({
      ...props,
      step: { approvers, approval_mode: "minimum", minimum_approvals: 2 },
    }),
  ).toBeNull()
  expect(
    service.resolve({
      ...props,
      step: { approvers, approval_mode: "any" },
      excludedEmployeeIds: new Set(["one", "two", "three"]),
    }),
  ).toBeNull()
  const selected = service.resolve({
    ...props,
    step: { approvers, approval_mode: "any" },
    matches: props.matches.slice(0, 3),
    dueAt: null,
  })
  expect(selected?.requiredApprovals).toBe(1)
  expect(selected?.candidates.map((row) => row.employeeId)).toEqual(["one"])
})

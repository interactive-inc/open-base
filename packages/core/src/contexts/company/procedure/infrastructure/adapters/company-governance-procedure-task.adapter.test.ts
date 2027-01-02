import { unitContext } from "@open-base/core/lib/database/context.test-support"
import { testDerivedId } from "@tests/system/system-test-id.test-support"
import { CompanyGovernanceProcedureTaskAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/company-governance-procedure-task.adapter"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyGovernanceAuthorityError } from "@open-base/core/company/organization/domain/errors"
import type { CompanyGovernanceAuthorityResolution } from "@open-base/core/company/organization/domain/values/company-governance-authority-resolution.value"
import { DecisionTaskEntity } from "@open-base/core/approval/workflow/domain/entities/decision-task.entity"
import { describe, expect, test } from "vitest"

type Qualification =
  CompanyGovernanceAuthorityResolution["candidates"][number]["qualifications"][number]

const openedAt = new Date("2026-01-01T00:00:00.000Z")

describe("CompanyGovernanceProcedureTaskAdapter", () => {
  test("合議体の定足数・成立数・否決・委任方針をSystem Taskへ固定する", async () => {
    const resolution = collectiveResolution()
    const task = await new CompanyGovernanceProcedureTaskAdapter(unitContext).prepare({
      resolution,
      criterionIndex: 0,
      taskKey: "governance-review",
      openedAt,
      dueAt: null,
    })

    expect(task).not.toBeInstanceOf(CompanyGovernanceAuthorityError)
    if (task instanceof CompanyGovernanceAuthorityError) {
      return
    }
    expect(task).toMatchObject({
      requiredApprovals: 2,
      requiredParticipants: 2,
      negativeDecisionRule: "approval-impossible",
      delegationPolicy: "forbidden",
      returnPolicy: "forbidden",
      excludedAccountIds: ["98cc1f96-23d3-43ad-857a-a7a808dd81b9"],
    })
    expect(task.candidates.map((candidate) => String(candidate.accountId))).toEqual([
      testDerivedId("account", "1"),
      testDerivedId("account", "2"),
      testDerivedId("account", "3"),
    ])
    expect(new Set(task.candidates.map((candidate) => candidate.eligibilityDigest)).size).toBe(3)

    expect(
      DecisionTaskEntity.open({
        task,
        round: 1,
        createdByAccountId: testDerivedId("account", "creator"),
      }),
    ).toMatchObject({
      requiredApprovals: 2,
      requiredParticipants: 2,
      negativeDecisionRule: "approval-impossible",
      delegationPolicy: "forbidden",
      returnPolicy: "forbidden",
    })
  })

  test("人数不足、空の条件、期限の逆転では段を作らない", async () => {
    const source = collectiveResolution()
    const adapter = new CompanyGovernanceProcedureTaskAdapter(unitContext)
    const command = {
      resolution: source,
      criterionIndex: 0,
      taskKey: "review",
      openedAt,
      dueAt: null,
    }

    for (const input of [
      { ...command, resolution: { ...source, candidates: source.candidates.slice(0, 1) } },
      { ...command, criterionIndex: 1 },
      { ...command, dueAt: new Date(openedAt.getTime() - 1) },
      { ...command, taskKey: "" },
    ]) {
      expect(await adapter.prepare(input)).toMatchObject({
        code: "governance_authority_task_invalid",
      })
    }
  })

  test("選んだ条件に関係のない資格は代理の可否にも根拠にも含めない", async () => {
    const source = collectiveResolution()
    const candidates = source.candidates.map((candidate) => ({
      ...candidate,
      qualifications: [
        {
          ...qualification("individual"),
          holderType: "employee" as const,
          holderId: candidate.employeeId,
          collectiveDecision: null,
          delegationAllowed: true,
        },
      ],
    }))
    const command = {
      resolution: { ...source, candidates },
      criterionIndex: 0,
      taskKey: "review",
      openedAt,
      dueAt: openedAt,
    }
    const adapter = new CompanyGovernanceProcedureTaskAdapter(unitContext)
    const task = await adapter.prepare(command)
    expect(task).toMatchObject({
      delegationPolicy: "allowed",
      negativeDecisionRule: "any-reject",
      returnPolicy: "allowed",
      requiredParticipants: 1,
      requiredApprovals: 1,
    })
    const extra = candidates.map((candidate) => ({
      ...candidate,
      qualifications: [
        { ...qualification("committee"), criterionIndex: 1 },
        ...candidate.qualifications,
      ],
    }))
    expect(
      await adapter.prepare({ ...command, resolution: { ...source, candidates: extra } }),
    ).toEqual(task)
  })

  test("異なる責務assignmentや個人資格を一つの合議として混ぜずfail closedにする", async () => {
    const resolution = collectiveResolution()
    const first = resolution.candidates[0]
    if (first === undefined) {
      throw new Error("candidate fixture is missing")
    }
    const mixed: CompanyGovernanceAuthorityResolution = {
      ...resolution,
      candidates: [
        {
          ...first,
          qualifications: [
            ...first.qualifications,
            {
              ...qualification("assignment:individual"),
              holderType: "employee",
              holderId: first.employeeId,
              collectiveDecision: null,
            },
          ],
        },
        ...resolution.candidates.slice(1),
      ],
    }

    const task = await new CompanyGovernanceProcedureTaskAdapter(unitContext).prepare({
      resolution: mixed,
      criterionIndex: 0,
      taskKey: "governance-review",
      openedAt,
      dueAt: null,
    })

    expect(task).toMatchObject({ code: "governance_authority_task_invalid" })
  })
})

function collectiveResolution(): CompanyGovernanceAuthorityResolution {
  return {
    snapshot: {
      schemaVersion: 1,
      source: "company-resource",
      asOf: CalendarDateValue.restore("2026-01-01"),
      organizationRevision: 7,
    },
    candidates: ["1", "2", "3"].map((suffix) => ({
      employeeId: testDerivedId("employee", suffix),
      accountId: testDerivedId("account", suffix),
      qualifications: [qualification("assignment:committee")],
    })),
    exclusions: [
      {
        employeeId: "941c55ea-bd99-4df1-b682-3301bea54b4e",
        accountId: "98cc1f96-23d3-43ad-857a-a7a808dd81b9",
        reason: "subject",
      },
    ],
  }
}

function qualification(assignmentId: string): Qualification {
  return {
    criterionIndex: 0,
    responsibilityId: "responsibility:approve",
    responsibilityRevision: 1,
    assignmentId,
    assignmentRevision: 1,
    holderType: "collective-body",
    holderId: "body:committee",
    authorityScopeId: null,
    authorityScopeRevision: null,
    delegationAllowed: false,
    employmentId: "ae1dfa77-f4a1-4bd4-bb70-940db83597aa",
    employmentRevision: 1,
    accountEmployeeLinkId: "link:member",
    accountEmployeeLinkRevision: 1,
    collectiveDecision: {
      collectiveBodyId: "body:committee",
      votingMemberCount: 3,
      quorumRequired: 2,
      approvalRequired: 2,
      decisionRule: "majority",
    },
  }
}

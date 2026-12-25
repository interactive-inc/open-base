import { expect, test } from "vitest"
import { createProcedureCandidatesTestContext } from "@tests/company/procedure-candidates.test-support"
import { CompanyProcedureDecisionValue } from "@open-base/core/company/procedure/domain/values/company-procedure-decision.value"
import type { CompanyProcedureStep } from "@open-base/core/company/procedure/domain/values/company-procedure-step.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { ResolveCompanyProcedureApproverMatchesAdapter } from "@open-base/core/company/procedure/infrastructure/adapters/resolve-company-procedure-approver-matches.adapter"

test("every accepted selector resolves a canonical candidate with its original index", async () => {
  const fixture = await createProcedureCandidatesTestContext()
  const base = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    revision: 1,
    state: "active",
    effectiveFrom: CalendarDateValue.restore(fixture.resources[0]!.effectiveFrom),
    effectiveTo: null,
  } as const

  await fixture.write([
    {
      ...base,
      type: "reporting-relation",
      id: "report:creator",
      attributes: {
        employeeId: fixture.creator.employeeId,
        managerEmployeeId: fixture.reviewer.employeeId,
        organizationUnitId: fixture.organizationUnitId,
      },
    },
    {
      ...base,
      type: "responsibility",
      id: "responsibility:manager",
      attributes: { code: "MANAGER", officialName: "Manager" },
    },
    {
      ...base,
      type: "responsibility-assignment",
      id: crypto.randomUUID(),
      attributes: {
        responsibilityId: "responsibility:manager",
        holderType: "employee",
        holderId: fixture.reviewer.employeeId,
        authorityScopeId: "scope:root",
        delegationAllowed: false,
      },
    },
  ])

  const root = await new RevisionFixture({ database: fixture.database }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["organization-unit"],
  })
  const rootCode = root.ok ? root.resources[0]?.readText("code") : null

  if (rootCode === null || rootCode === undefined) {
    throw new Error("organization fixture is missing")
  }

  const selectors: CompanyProcedureStep["approvers"] = [
    { type: "employee", employee_code: "REVIEWER_1" },
    { type: "direct_manager" },
    { type: "department_manager" },
    { type: "target_department_manager" },
    { type: "responsibility", responsibility_type: "MANAGER", organization_unit_code: null },
    { type: "responsibility", responsibility_type: "MANAGER", organization_unit_code: rootCode },
    { type: "management_chain" },
  ]

  // 条件の種類が増えたら型の検査で気付けるように、全ての種類を鍵として書く。
  const everyType: Record<(typeof selectors)[number]["type"], true> = {
    employee: true,
    direct_manager: true,
    department_manager: true,
    target_department_manager: true,
    responsibility: true,
    management_chain: true,
  }

  expect(new Set(selectors.map((selector) => selector.type))).toEqual(
    new Set(Object.keys(everyType)),
  )

  const policy = CompanyProcedureDecisionValue.create({
    approverRoles: [],
    workflow: {
      version: 1,
      steps: [
        {
          key: "review",
          name: "Review",
          approvers: selectors,
          escalation_approvers: selectors,
        },
      ],
    },
  })

  if (policy instanceof Error) {
    throw policy
  }

  const step = policy.workflow?.steps[0]

  if (step === undefined) {
    throw new Error("procedure step is missing")
  }

  for (const candidateSelectors of [step.approvers, step.escalation_approvers]) {
    const matches = await new ResolveCompanyProcedureApproverMatchesAdapter(
      fixture.context,
    ).execute({
      authoritySubject: {
        employeeId: fixture.creator.employeeId,
        departmentCode: rootCode,
        excludedEmployeeIds: new Set(),
      },
      selectors: candidateSelectors,
      resolvedAt: fixture.at.toISOString(),
    })

    if (matches instanceof Error) {
      throw matches
    }

    expect(matches.map((match) => match.provenance.selector_index)).toEqual([0, 1, 2, 3, 4, 5, 6])
    expect(matches.map((match) => match.provenance.selector)).toEqual(candidateSelectors)

    for (const match of matches) {
      expect(match.employeeId).toBe(fixture.reviewer.employeeId)
      expect(match.accountId).toBe(fixture.reviewer.accountId)
      expect(match.provenance.evidence.authority_snapshot).toMatchObject({ source: "lifecycle" })
    }
  }
})

import { expect } from "vitest"
import { createCompanyAssignmentResourceTestContext } from "@tests/company/company-assignment-resource.test-support"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

export async function createCompanyAuthorityEmploymentTestContext(
  type: "office-assignment" | "organizational-authority",
) {
  const f = await createCompanyAssignmentResourceTestContext()
  const assignment = await f.initializeAssignment()
  const common = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    revision: 1,
    state: "active" as const,
    effectiveFrom: CalendarDateValue.restore("2030-03-01"),
    effectiveTo: null,
  }
  const attributes = {
    employeeId: assignment.attributes.employeeId,
    employmentId: assignment.attributes.employmentId,
  }
  const change = CompanyChangeValue.create({
    commandId: `authority:${type}`,
    expectedRevision: await f.companyRevision(),
    actorAccountId: f.creator.accountId,
    reason: "Confirm authority appointment",
    recordedAt: f.at.getTime(),
    resources: [
      {
        ...common,
        type: "position",
        id: "position:authority-test",
        attributes: { code: "TEAM_LEAD", officialName: "Team Lead" },
      },
      {
        ...common,
        type: "organizational-office",
        id: "office:authority-test",
        attributes: {
          code: "TEAM_LEAD",
          officialName: "Team Lead",
          organizationUnitId: "0190005f-0000-7000-8000-3e026079e0b5",
          positionId: "position:authority-test",
        },
      },
      type === "office-assignment"
        ? {
            ...common,
            type,
            id: "appointment:authority-test",
            attributes: { ...attributes, organizationalOfficeId: "office:authority-test" },
          }
        : {
            ...common,
            type,
            id: "appointment:authority-test",
            attributes: {
              ...attributes,
              scopeType: "organization-unit",
              scopeId: "0190005f-0000-7000-8000-3e026079e0b5",
              authority: "WORK_REVIEW",
            },
          },
    ],
  })
  if (change instanceof Error) {
    throw change
  }
  const written = await new RevisionFixture({ database: f.database }).write(change)
  expect(written).toMatchObject({ kind: "applied" })
  const appointment = change.resources.find((resource) => resource.type === type)
  if (appointment === undefined) {
    throw new Error("appointment missing")
  }
  return { ...f, assignment, appointment }
}

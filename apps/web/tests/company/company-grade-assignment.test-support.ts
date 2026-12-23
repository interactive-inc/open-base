import { expect } from "vitest"
import { createCompanyAssignmentResourceTestContext } from "@tests/company/company-assignment-resource.test-support"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

export async function createCompanyGradeAssignmentTestContext() {
  const base = await createCompanyAssignmentResourceTestContext()
  const assignment = await base.initializeAssignment()
  type Resource = NonNullable<Parameters<typeof base.write>[0]>[number]
  const grade: Extract<Resource, { type: "grade" }> = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "grade",
    id: "grade:confirmed",
    revision: 1,
    state: "active",
    effectiveFrom: "2030-01-01",
    effectiveTo: null,
    attributes: { code: "G1", officialName: "Grade One", rank: 1, description: "Confirmed grade" },
  }
  const appointment: Extract<Resource, { type: "grade-assignment" }> = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "grade-assignment",
    id: "grade-assignment:confirmed",
    revision: 1,
    state: "active",
    effectiveFrom: "2030-03-01",
    effectiveTo: null,
    attributes: {
      employeeId: assignment.attributes.employeeId,
      employmentId: assignment.attributes.employmentId,
      gradeId: grade.id,
    },
  }
  const expectedRevision = await base.companyRevision()
  expect(
    Number((await base.write([appointment, grade], expectedRevision, "grade:initial")).status),
  ).toBe(201)
  const read = async (date: string) => {
    const snapshot = await new RevisionFixture({ database: base.database }).findMany({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      types: ["grade-assignment"],
      effectiveOn: CalendarDateValue.restore(date),
    })
    if (!snapshot.ok) {
      throw snapshot.cause
    }
    return snapshot.resources
  }
  return { ...base, grade, appointment, read, expectedRevision }
}

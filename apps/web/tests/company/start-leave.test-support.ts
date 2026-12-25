import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import type { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"

type Fixture = Pick<
  Awaited<ReturnType<typeof createGovernanceTaskTestContext>>,
  "database" | "write"
>

/** 従業員を、雇用の始まった日から休職していることにする。 */
export async function startLeave(fixture: Fixture, employeeId: string): Promise<void> {
  const employments = await new RevisionFixture({ database: fixture.database }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["employment"],
  })
  if (!employments.ok) {
    throw employments.cause
  }
  const employment = employments.resources.find(
    (resource) => resource.readText("employeeId") === employeeId,
  )
  if (employment === undefined) {
    throw new Error("employment missing")
  }
  await fixture.write([
    {
      ...employment.toProps(),
      revision: employment.revision + 1,
      attributes: { ...employment.attributes, status: "ON_LEAVE" },
    },
  ])
}

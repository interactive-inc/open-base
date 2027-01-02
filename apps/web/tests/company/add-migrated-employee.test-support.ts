import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { employedApiFixture } from "@tests/employed-api"

const employeeId = WorkforceIdValue.restore("employee", "EMP/1:社員")
const accountId = new AccountIdValue({ value: "0190005f-0000-7000-8000-000000000001" }).value

export async function addMigratedEmployee(
  api: Pick<Awaited<ReturnType<typeof employedApiFixture>>, "db" | "fixture" | "role">,
) {
  await api.db.batch([
    api.db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES(?,'active',0,0,0)",
      )
      .bind(accountId),
    api.db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), accountId, api.role),
  ])
  const base = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    revision: 1,
    state: "active",
    effectiveFrom: api.fixture.resources[0]!.effectiveFrom,
    effectiveTo: null,
  } as const
  await api.fixture.write([
    { ...base, type: "person", id: "person:1", attributes: { officialName: "Example" } },
    {
      ...base,
      type: "employee",
      id: employeeId,
      attributes: { personId: "person:1", employeeCode: "W001" },
    },
  ])
  await api.fixture.write([
    {
      ...base,
      type: "employment",
      id: "employment:1",
      attributes: { employeeId, status: "ACTIVE", employmentType: "CONTRACT" },
    },
    {
      ...base,
      type: "account-employee-link",
      id: "link:1",
      attributes: { accountId, employeeId },
    },
  ])
  return { accountId, employeeId }
}

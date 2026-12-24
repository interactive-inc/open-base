import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createContext } from "@open-base/core/lib/database/create-context"
import { createExternalIdentityImportTestContext } from "@tests/company/external-identity-import.test-support"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyProcedureStep } from "@open-base/core/company/organization/domain/values/company-procedure-step.value"
import { openCompanyAccess } from "@open-base/core/company/revision/test/open-company-access.test-support"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

/** 公開Companyへの入社登録と責務規程を、両製品の実migrationへ作成する。 */
export async function createGovernanceTaskTestContext(databaseOverride?: D1Database) {
  const imported = await createExternalIdentityImportTestContext("oidc", databaseOverride)
  const source = imported.input.identities[0]
  if (source === undefined) {
    throw new Error("identity fixture is missing")
  }
  const applied = await imported.application.execute({
    ...imported.input,
    identities: [0, 1, 2, 3].map((index) => ({
      ...source,
      subject: `member-${index}`,
      email: `member-${index}@example.com`,
      name: `Member ${index}`,
    })),
  })
  if (applied.kind !== "applied") {
    throw new Error(`identity setup failed: ${applied.kind}`)
  }
  const database = imported.database
  const people = (
    await database
      .prepare(`SELECT employee.id, link.account_id FROM company_employees employee
    JOIN company_account_employee_links link ON link.employee_id = employee.id ORDER BY employee.official_name`)
      .all<{ id: string; account_id: string }>()
  ).results.map((row) => ({
    employeeId: WorkforceIdValue.restore("employee", row.id),
    accountId: new AccountIdValue({ value: row.account_id }).value,
  }))
  const creator = people[0]
  if (creator === undefined) {
    throw new Error("creator fixture is missing")
  }
  const date = new ResolveCompanyBusinessDateService().resolve({
    now: imported.clock.at.toISOString(),
    timeZone: "Asia/Tokyo",
  })
  if (date instanceof Error) {
    throw date
  }
  const base = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    revision: 1,
    effectiveFrom: CalendarDateValue.restore(date),
    effectiveTo: null,
  }
  const resources: CompanyResourceDraft[] = [
    {
      ...base,
      state: "active",
      type: "responsibility",
      id: "responsibility:approve",
      attributes: { code: "APPROVE", officialName: "Approval" },
    },
    {
      ...base,
      state: "active",
      type: "authority-scope",
      id: "scope:amount",
      attributes: {
        scopeType: "amount",
        currencyCode: "JPY",
        minimumAmount: 100,
        maximumAmount: 1000,
      },
    },
    {
      ...base,
      state: "active",
      type: "collective-body",
      id: "body:committee",
      attributes: {
        code: "COMMITTEE",
        officialName: "Committee",
        quorumType: "count",
        quorumValue: 2,
        decisionRule: "majority",
      },
    },
    {
      ...base,
      state: "active",
      type: "responsibility-assignment",
      id: "assignment:approve",
      attributes: {
        responsibilityId: "responsibility:approve",
        holderType: "collective-body",
        holderId: "body:committee",
        authorityScopeId: "scope:amount",
        delegationAllowed: false,
      },
    },
    ...people.slice(1).map(
      (person, index): CompanyResourceDraft => ({
        ...base,
        state: "active",
        type: "collective-body-membership",
        id: `membership:${index}`,
        attributes: {
          collectiveBodyId: "body:committee",
          employeeId: person.employeeId,
          role: "member",
          voting: true,
        },
      }),
    ),
  ]
  const write = async (changes: ReadonlyArray<CompanyResourceDraft>) => {
    const revision = await database
      .prepare(
        `SELECT revision FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
      )
      .first<number>("revision")
    if (revision === null) {
      throw new Error("organization is missing")
    }
    const change = CompanyChangeValue.create({
      commandId: crypto.randomUUID(),
      expectedRevision: revision,
      actorAccountId: imported.actor.accountId,
      reason: "Update decision policy",
      recordedAt: imported.clock.at.getTime(),
      resources: changes,
    })
    if (change instanceof Error) {
      throw change
    }
    const saved = await new RevisionFixture({ database }).write(change)
    if (saved.kind !== "applied") {
      throw new Error(`governance setup failed: ${saved.kind}`, { cause: saved })
    }
  }
  await write(resources)
  const accountLinks = await new RevisionFixture({ database }).findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["account-employee-link"],
  })
  if (!accountLinks.ok) {
    throw accountLinks.cause
  }
  resources.push(...accountLinks.resources)
  const step: CompanyProcedureStep = {
    key: "governance-review",
    name: "Committee review",
    approvers: [],
    approval_mode: "any",
    condition_mode: "all",
    conditions: [],
    due_days: null,
    escalation_approvers: [],
    rejection_behavior: "reject",
    allow_delegation: true,
    governance_authority: {
      organization_id: CompanyOrganizationIdValue.DEFAULT,
      responsibility_code: "APPROVE",
      scope: { scope_type: "amount", currency_code: "JPY", amount_field: "amount" },
    },
  }
  const execution = {
    env: { DB: database, COMPANY_TIME_ZONE: "Asia/Tokyo", NOW: imported.clock.at.toISOString() },
    var: {
      ...createContext(database, () => imported.clock.at).var,
      auditContext: {
        requestId: "governance-test",
        clientName: "api",
        clientIp: null,
        externalRequestId: null,
      },
    },
  } satisfies Context
  const context = {
    ...execution,
    var: { ...execution.var, revisions: openCompanyAccess(execution).var.revisions },
  } satisfies Context
  return { database, creator, people, resources, write, step, context, at: imported.clock.at }
}

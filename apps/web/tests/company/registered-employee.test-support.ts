import { setCompanyExecution } from "@tests/company/company-execution.test-support"
import { openCompanyAccess } from "@open-base/core/company/revision/test/open-company-access.test-support"
import { COMPANY_PERMISSION_KEYS } from "@open-base/core/company/workforce/permissions"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { createDirectPersonnelAction } from "@tests/company/create-direct-personnel-action.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { Hono } from "hono"
import { expect } from "vitest"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { SystemRequestAudit } from "@open-base/core/system/identity/domain/values/system-request-audit.value"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import * as employments from "@/routes/company.employments"
import * as myOrganizationUnits from "@/routes/company.my-organization-units"
import * as myProfile from "@/routes/company.my-profile"
import * as organizationChanges from "@/routes/company.organization-changes"
import * as organizationSnapshots from "@/routes/company.organization-snapshots"
import * as organizationTree from "@/routes/company.organization-tree"
import * as organizationUnits from "@/routes/company.organization-units"
import * as organizationUnitsCode from "@/routes/company.organization-units.$code"
import * as organizationUnitsCodeMembers from "@/routes/company.organization-units.$code.members"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import { CompanyHTTPException } from "@/api/http/company/errors"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"

type PersonnelActionInput = PersonnelActionInputValue["action"]

export const registeredEmployeeId = WorkforceIdValue.restore(
  "employee",
  "50737555-5956-4b7d-8755-4e3b9660f143",
)
const employmentId = WorkforceIdValue.restore("employment", "decda03c-f38d-4899-9a9d-30a36ca6fc5e")
const actor = CompanyActorValue.restore({
  accountId: "7a0b75ec-d7b9-4f49-b023-432c8f109a40",
  employeeId: registeredEmployeeId,
  organizationIds: [CompanyOrganizationIdValue.DEFAULT],
  capabilities: ["company:read", "company:write"],
  permissions: COMPANY_PERMISSION_KEYS,
})

function mountRoutes(app: Hono<CompanyHttpEnvironment>) {
  return app
    .post("/company/employments", ...employments.POST)
    .get("/company/my-organization-units", ...myOrganizationUnits.GET)
    .get("/company/my-profile", ...myProfile.GET)
    .put("/company/my-profile", ...myProfile.PUT)
    .post("/company/organization-changes", ...organizationChanges.POST)
    .get("/company/organization-snapshots", ...organizationSnapshots.GET)
    .get("/company/organization-tree", ...organizationTree.GET)
    .get("/company/organization-units", ...organizationUnits.GET)
    .post("/company/organization-units", ...organizationUnits.POST)
    .get("/company/organization-units/:code", ...organizationUnitsCode.GET)
    .put("/company/organization-units/:code", ...organizationUnitsCode.PUT)
    .delete("/company/organization-units/:code", ...organizationUnitsCode.DELETE)
    .get("/company/organization-units/:code/members", ...organizationUnitsCodeMembers.GET)
}

/** `hc` で呼ぶ試験が使う、登録済みの経路の型。 */
export type RegisteredEmployeeRoutes = ReturnType<typeof mountRoutes>

/** 2020-01-01 から雇用があり、2026-08-01 から休職している従業員を、Accountとの対応と一緒に台帳へ登録する。 */
export async function createRegisteredEmployeeFixture() {
  const database = await createLocalD1Database()
  const clock = { now: new Date("2026-09-07T00:00:00Z") }
  const actors: { current: CompanyActorValue | undefined } = { current: actor }
  const environment = { DB: database, COMPANY_TIME_ZONE: "Asia/Tokyo" }
  const audit: SystemRequestAudit = {
    requestId: crypto.randomUUID(),
    clientName: "api",
    clientIp: null,
    externalRequestId: null,
  }
  await execSql(
    database,
    `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
    VALUES ('${actor.accountId}', 'active', 0, 0, 0);
    INSERT INTO company_account_profiles (organization_id, account_id, display_name, created_at, updated_at)
    VALUES ('${CompanyOrganizationIdValue.DEFAULT}', '${actor.accountId}', 'Current Person', 0, 0);`,
  )
  const person: CompanyResourceDraft = {
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    type: "person",
    id: "person:ledger",
    revision: 1,
    state: "active",
    effectiveFrom: CalendarDateValue.restore("2020-01-01"),
    effectiveTo: null,
    attributes: { officialName: "Former Person" },
  }
  const resources: CompanyResourceDraft[] = [
    person,
    {
      ...person,
      revision: 2,
      effectiveFrom: CalendarDateValue.restore("2024-01-01"),
      attributes: { officialName: "Current Person", email: "you@example.com", phone: null },
    },
    {
      ...person,
      type: "employee",
      id: registeredEmployeeId,
      attributes: { personId: person.id, employeeCode: "LEDGER-001" },
    },
    {
      ...person,
      type: "employment",
      id: employmentId,
      attributes: {
        employeeId: registeredEmployeeId,
        employmentType: "PART_TIME",
        officialName: "Confirmed Contract",
        status: "ACTIVE",
      },
    },
    {
      ...person,
      type: "employment",
      id: employmentId,
      revision: 2,
      effectiveFrom: CalendarDateValue.restore("2026-08-01"),
      attributes: {
        employeeId: registeredEmployeeId,
        employmentType: "PART_TIME",
        officialName: "Confirmed Contract",
        status: "ON_LEAVE",
      },
    },
    {
      ...person,
      type: "account-employee-link",
      id: "account-employee-link:ledger",
      attributes: { accountId: actor.accountId, employeeId: registeredEmployeeId },
    },
  ]
  const change = CompanyChangeValue.createHistoryBatch({
    commandId: "test-register-employee",
    expectedRevision: 0,
    actorAccountId: actor.accountId,
    recordedAt: clock.now.getTime(),
    reason: "Confirmed against personnel records",
    resources,
  })
  if (change instanceof Error) {
    throw change
  }
  expect(await new RevisionFixture({ database }).write(change)).toMatchObject({ kind: "applied" })

  const personnel = async (input: PersonnelActionInput, key: string) => {
    const employeeRevision = await database
      .prepare("SELECT revision FROM company_employee_lifecycle_revisions WHERE employee_id = ?1")
      .bind(registeredEmployeeId)
      .first<number>("revision")
    const organizationRevision = await database
      .prepare("SELECT revision FROM company_organization_lifecycle_states WHERE id = 1")
      .first<number>("revision")
    if (employeeRevision === null || organizationRevision === null) {
      throw new Error("missing lifecycle revision")
    }
    return createDirectPersonnelAction(
      openCompanyAccess({
        env: { ...environment, NOW: clock.now.toISOString() },
        var: { ...createContext(database, () => clock.now).var, auditContext: audit },
      }),
    ).execute({
      session: {
        accountId: new AccountIdValue({ value: actor.accountId }).value,
        employeeId: registeredEmployeeId,
        hasPermission: (permission) => permission === "employee:lifecycle:apply",
      },
      employeeId: registeredEmployeeId,
      idempotencyKey: key,
      expectedEmployeeRevision: employeeRevision,
      expectedOrganizationRevision: organizationRevision,
      ...input,
    })
  }
  const app = new Hono<CompanyHttpEnvironment>()
  app.use("*", async (c, next) => {
    c.set("companyActor", actors.current)
    setCompanyExecution(c, database, () => clock.now)
    c.set("auditContext", audit)
    await next()
  })
  app.onError((error, c) => {
    if (!(error instanceof CompanyHTTPException)) {
      throw error
    }
    return c.json({ code: error.code }, error.status)
  })
  mountRoutes(app)
  return {
    database,
    clock,
    actors,
    actor,
    app,
    environment,
    personnel,
  }
}

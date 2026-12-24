import { COMPANY_PERMISSION_KEYS } from "@open-base/core/company/workforce/permissions"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { createDirectPersonnelAction } from "@/api/http/company/create-direct-personnel-action"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { Hono } from "hono"
import { drizzle } from "drizzle-orm/d1"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import type { SystemRequestAudit } from "@open-base/core/system/identity/domain/values/system-request-audit.value"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { prepareUnpublishedEmployment } from "@tests/company/unpublished-employment.test-support"
import { prepareUnpublishedLeave } from "@tests/company/unpublished-leave.test-support"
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

export const unpublishedEmployeeId = WorkforceIdValue.restore(
  "employee",
  "50737555-5956-4b7d-8755-4e3b9660f143",
)
const employmentId = WorkforceIdValue.restore("employment", "decda03c-f38d-4899-9a9d-30a36ca6fc5e")
const actor = CompanyActorValue.restore({
  accountId: "7a0b75ec-d7b9-4f49-b023-432c8f109a40",
  employeeId: unpublishedEmployeeId,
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
export type UnpublishedEmployeeRoutes = ReturnType<typeof mountRoutes>

/**
 * 公開履歴へ結び付いていない従業員を、過去の発令が残した行のまま準備する。
 * `publish` は同じ従業員を公開履歴へ結び付け、製品の登録を通った従業員と同じ状態にする。
 */
export async function createUnpublishedEmployeeFixture() {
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
    // 既定の組織はmigrationが作る。無い構成だけで補い、既存の行は変えない。
    `INSERT OR IGNORE INTO company_organizations (id, revision, name, representative_name, created_at, updated_at)
    VALUES ('${CompanyOrganizationIdValue.DEFAULT}', 0, 'Example', 'Example', 0, 0);
    INSERT INTO company_employees (id, official_name, employee_code, email, phone, created_at, updated_at)
    VALUES ('50737555-5956-4b7d-8755-4e3b9660f143', 'Current Person', 'LEDGER-001', 'you@example.com', NULL, 0, 0);
    INSERT INTO company_employments (id, employee_id, contract_name, employment_type, hire_date, termination_date, status, created_at, updated_at)
    VALUES ('decda03c-f38d-4899-9a9d-30a36ca6fc5e', '50737555-5956-4b7d-8755-4e3b9660f143', 'Confirmed Contract', 'PART_TIME', '2020-01-01', NULL, 'ACTIVE', 0, 0);
    INSERT INTO system_accounts (id, status, token_version, created_at, updated_at) VALUES ('7a0b75ec-d7b9-4f49-b023-432c8f109a40', 'active', 0, 0, 0);
    INSERT INTO company_account_employee_links (account_id, employee_id) VALUES ('7a0b75ec-d7b9-4f49-b023-432c8f109a40', '50737555-5956-4b7d-8755-4e3b9660f143');
    INSERT INTO company_account_profiles (organization_id, account_id, display_name, created_at, updated_at)
    VALUES ('${CompanyOrganizationIdValue.DEFAULT}', '7a0b75ec-d7b9-4f49-b023-432c8f109a40', 'Current Person', 0, 0);`,
  )
  const initial = await prepareUnpublishedEmployment(database, {
    employeeId: unpublishedEmployeeId,
    employmentId,
    effectiveOn: CalendarDateValue.restore("2020-01-01"),
    status: "active",
    occurredAt: new Date("2020-01-01T00:00:00Z"),
    actorAccountId: actor.accountId,
    operationId: "4c785844-a4e4-451c-a3c3-b4ef5d8b5cee",
    reason: "Confirmed historical registration",
  })
  await database.batch([
    ...initial,
    ...prepareUnpublishedLeave(database, {
      employeeId: unpublishedEmployeeId,
      employmentId,
      startsOn: "2026-08-01",
      occurredAt: clock.now,
      actorAccountId: actor.accountId,
    }),
  ])
  const personnel = async (input: PersonnelActionInput, key: string) => {
    const employeeRevision = await database
      .prepare("SELECT revision FROM company_employee_lifecycle_revisions WHERE employee_id = ?1")
      .bind(unpublishedEmployeeId)
      .first<number>("revision")
    const organizationRevision = await database
      .prepare("SELECT revision FROM company_organization_lifecycle_states WHERE id = 1")
      .first<number>("revision")
    if (employeeRevision === null || organizationRevision === null) {
      throw new Error("missing lifecycle revision")
    }
    return createDirectPersonnelAction({
      env: { ...environment, NOW: clock.now.toISOString() },
      var: { ...createContext(database, () => clock.now).var, auditContext: audit },
    }).execute({
      authorizationAssertions: [],
      session: {
        accountId: new AccountIdValue({ value: actor.accountId }).value,
        employeeId: unpublishedEmployeeId,
        hasPermission: (permission) => permission === "employee:lifecycle:apply",
      },
      employeeId: unpublishedEmployeeId,
      idempotencyKey: key,
      expectedEmployeeRevision: employeeRevision,
      expectedOrganizationRevision: organizationRevision,
      ...input,
    })
  }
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
      id: unpublishedEmployeeId,
      attributes: { personId: person.id, employeeCode: "LEDGER-001" },
    },
    {
      ...person,
      type: "employment",
      id: employmentId,
      attributes: {
        employeeId: unpublishedEmployeeId,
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
        employeeId: unpublishedEmployeeId,
        employmentType: "PART_TIME",
        officialName: "Confirmed Contract",
        status: "ON_LEAVE",
      },
    },
  ]
  const app = new Hono<CompanyHttpEnvironment>()
  app.use("*", async (c, next) => {
    c.set("companyActor", actors.current)
    c.set("now", () => clock.now)
    c.set("wallTime", () => Date.now())
    c.set("uuid", () => crypto.randomUUID())
    c.set("companyBusinessDate", new ResolveCompanyBusinessDateService())
    c.set("companyClock", c.var.now)
    c.set("database", drizzle(database))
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
  const publish = async () => {
    const lifecycleRevision = await database
      .prepare("SELECT revision FROM company_employee_lifecycle_revisions WHERE employee_id = ?1")
      .bind(unpublishedEmployeeId)
      .first<number>("revision")
    const companyRevision = await database
      .prepare("SELECT revision FROM company_organizations WHERE id = ?1")
      .bind(CompanyOrganizationIdValue.DEFAULT)
      .first<number>("revision")
    if (lifecycleRevision === null || companyRevision === null) {
      throw new Error("missing revision")
    }
    const change = CompanyChangeValue.createHistoryBatch({
      commandId: "test-publish-employee",
      expectedRevision: companyRevision,
      actorAccountId: actor.accountId,
      recordedAt: clock.now.getTime(),
      reason: "Confirmed against personnel records",
      resources,
    })
    if (change instanceof Error) {
      throw change
    }
    const journal = await new CompanyResourceJournal(createContext(database)).prepare(change)
    if (journal instanceof Error) {
      throw journal
    }
    await database.batch([
      ...journal.statements,
      ...[
        { type: "employee", id: unpublishedEmployeeId, revision: 1 },
        { type: "employment", id: employmentId, revision: 2 },
      ].map((binding) =>
        database
          .prepare(`INSERT INTO company_workforce_resource_bindings
          (resource_type, resource_id, organization_id, employee_id, resource_revision, lifecycle_revision, last_action_id)
          VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)`)
          .bind(
            binding.type,
            binding.id,
            CompanyOrganizationIdValue.DEFAULT,
            unpublishedEmployeeId,
            binding.revision,
            lifecycleRevision,
          ),
      ),
      journal.commit,
    ])
  }
  return {
    database,
    clock,
    actors,
    actor,
    app,
    environment,
    personnel,
    publish,
  }
}

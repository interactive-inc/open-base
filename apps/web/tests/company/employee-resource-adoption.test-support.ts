import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { createDirectPersonnelAction } from "@/api/http/company/create-direct-personnel-action"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { Hono } from "hono"
import { drizzle } from "drizzle-orm/d1"
import { z } from "zod"
import type { SystemRequestAudit } from "@open-base/core/system/identity/interface/ports/system-context"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { PersonnelActionInput } from "@open-base/core/company/personnel/lib/lifecycle-types"
import { zAccountId } from "@open-base/core/system/identity/lib/account-id"
import { prepareUnpublishedEmployment } from "@tests/company/unpublished-employment.test-support"
import * as employeeResourceAdoptionBatches from "@/routes/company.employee-resource-adoption-batches"
import * as employeeResourceAdoptions from "@/routes/company.employee-resource-adoptions"
import * as employments from "@/routes/company.employments"
import * as myOrganizationUnits from "@/routes/company.my-organization-units"
import * as myProfile from "@/routes/company.my-profile"
import * as organizationChanges from "@/routes/company.organization-changes"
import * as organizationResourceAdoptions from "@/routes/company.organization-resource-adoptions"
import * as organizationSnapshots from "@/routes/company.organization-snapshots"
import * as organizationTree from "@/routes/company.organization-tree"
import * as organizationUnits from "@/routes/company.organization-units"
import * as organizationUnitsCode from "@/routes/company.organization-units.$code"
import * as organizationUnitsCodeMembers from "@/routes/company.organization-units.$code.members"
import * as workforceConnectionCompletions from "@/routes/company.workforce-connection-completions"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import { CompanyHTTPException } from "@/api/http/company/errors"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

export type AdoptionResource = {
  organizationId: string
  type: "person" | "employee" | "employment"
  id: string
  revision: number
  state: "active" | "void"
  effectiveFrom: string
  effectiveTo: string | null
  attributes: Record<string, string | null>
}
export const adoptionEmployeeId = restoreOpaqueWorkforceId(
  "employee",
  "50737555-5956-4b7d-8755-4e3b9660f143",
)
const employmentId = restoreOpaqueWorkforceId("employment", "decda03c-f38d-4899-9a9d-30a36ca6fc5e")
const actor = CompanyActorValue.restore({
  accountId: "7a0b75ec-d7b9-4f49-b023-432c8f109a40",
  employeeId: adoptionEmployeeId,
  organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
  capabilities: ["company:admin"],
})

function mountRoutes(app: Hono<CompanyHttpEnvironment>) {
  return app
    .post("/company/employee-resource-adoption-batches", ...employeeResourceAdoptionBatches.POST)
    .get("/company/employee-resource-adoptions", ...employeeResourceAdoptions.GET)
    .post("/company/employee-resource-adoptions", ...employeeResourceAdoptions.POST)
    .post("/company/employments", ...employments.POST)
    .get("/company/my-organization-units", ...myOrganizationUnits.GET)
    .get("/company/my-profile", ...myProfile.GET)
    .put("/company/my-profile", ...myProfile.PUT)
    .post("/company/organization-changes", ...organizationChanges.POST)
    .get("/company/organization-resource-adoptions", ...organizationResourceAdoptions.GET)
    .post("/company/organization-resource-adoptions", ...organizationResourceAdoptions.POST)
    .get("/company/organization-snapshots", ...organizationSnapshots.GET)
    .get("/company/organization-tree", ...organizationTree.GET)
    .get("/company/organization-units", ...organizationUnits.GET)
    .post("/company/organization-units", ...organizationUnits.POST)
    .get("/company/organization-units/:code", ...organizationUnitsCode.GET)
    .put("/company/organization-units/:code", ...organizationUnitsCode.PUT)
    .delete("/company/organization-units/:code", ...organizationUnitsCode.DELETE)
    .get("/company/organization-units/:code/members", ...organizationUnitsCodeMembers.GET)
    .get("/company/workforce-connection-completions", ...workforceConnectionCompletions.GET)
    .post("/company/workforce-connection-completions", ...workforceConnectionCompletions.POST)
}

/** `hc` で呼ぶ試験が使う、登録済みの経路の型。 */
export type EmployeeAdoptionRoutes = ReturnType<typeof mountRoutes>

/** 保存済み台帳だけの従業員を実際の期間・発令機構で準備する。 */
export async function createEmployeeAdoptionFixture(
  createDatabase: () => Promise<D1Database> = () => createLocalD1Database(),
) {
  const database = await createDatabase()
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
    VALUES ('${COMPANY_DEFAULT_ORGANIZATION_ID}', 0, 'Example', 'Example', 0, 0);
    INSERT INTO company_employees (id, official_name, employee_code, email, phone, created_at, updated_at)
    VALUES ('50737555-5956-4b7d-8755-4e3b9660f143', 'Current Person', 'ADOPT-001', 'you@example.com', NULL, 0, 0);
    INSERT INTO company_employments (id, employee_id, contract_name, employment_type, hire_date, termination_date, status, created_at, updated_at)
    VALUES ('decda03c-f38d-4899-9a9d-30a36ca6fc5e', '50737555-5956-4b7d-8755-4e3b9660f143', 'Confirmed Contract', 'PART_TIME', '2020-01-01', NULL, 'ACTIVE', 0, 0);
    INSERT INTO system_accounts (id, status, token_version, created_at, updated_at) VALUES ('7a0b75ec-d7b9-4f49-b023-432c8f109a40', 'active', 0, 0, 0);
    INSERT INTO company_account_employee_links (account_id, employee_id) VALUES ('7a0b75ec-d7b9-4f49-b023-432c8f109a40', '50737555-5956-4b7d-8755-4e3b9660f143');
    INSERT INTO company_account_profiles (organization_id, account_id, display_name, created_at, updated_at)
    VALUES ('${COMPANY_DEFAULT_ORGANIZATION_ID}', '7a0b75ec-d7b9-4f49-b023-432c8f109a40', 'Current Person', 0, 0);`,
  )
  const initial = await prepareUnpublishedEmployment(database, {
    employeeId: adoptionEmployeeId,
    employmentId,
    effectiveOn: CalendarDateValue.restore("2020-01-01"),
    status: "active",
    occurredAt: new Date("2020-01-01T00:00:00Z"),
    actorAccountId: actor.accountId,
    operationId: "4c785844-a4e4-451c-a3c3-b4ef5d8b5cee",
    reason: "Confirmed historical registration",
  })
  await database.batch([...initial])
  const personnel = async (input: PersonnelActionInput, key: string) => {
    const employeeRevision = await database
      .prepare("SELECT revision FROM company_employee_lifecycle_revisions WHERE employee_id = ?1")
      .bind(adoptionEmployeeId)
      .first<number>("revision")
    const organizationRevision = await database
      .prepare("SELECT revision FROM company_organization_lifecycle_states WHERE id = 1")
      .first<number>("revision")
    if (employeeRevision === null || organizationRevision === null) {
      throw new Error("missing lifecycle revision")
    }
    return createDirectPersonnelAction(
      {
        env: { ...environment, NOW: clock.now.toISOString() },
        var: { ...createContext(database, () => clock.now).var, auditContext: audit },
      },
      [],
    ).execute({
      session: {
        accountId: zAccountId.parse(actor.accountId),
        employeeId: adoptionEmployeeId,
        hasPermission: (permission) => permission === "employee:lifecycle:apply",
      },
      employeeId: adoptionEmployeeId,
      idempotencyKey: key,
      expectedEmployeeRevision: employeeRevision,
      expectedOrganizationRevision: organizationRevision,
      ...input,
    })
  }
  const leave = await personnel(
    {
      kind: "leave_started",
      employeeCode: "ADOPT-001",
      eventOn: CalendarDateValue.restore("2026-08-01"),
    },
    "legacy-leave",
  )
  if (leave instanceof Error) {
    throw leave
  }
  const person: AdoptionResource = {
    organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
    type: "person",
    id: "person:adoption",
    revision: 1,
    state: "active",
    effectiveFrom: "2020-01-01",
    effectiveTo: null,
    attributes: { officialName: "Former Person" },
  }
  const resources: AdoptionResource[] = [
    person,
    {
      ...person,
      revision: 2,
      effectiveFrom: "2024-01-01",
      attributes: { officialName: "Current Person", email: "you@example.com", phone: null },
    },
    {
      ...person,
      type: "employee",
      id: adoptionEmployeeId,
      attributes: { personId: person.id, employeeCode: "ADOPT-001" },
    },
    {
      ...person,
      type: "employment",
      id: employmentId,
      attributes: {
        employeeId: adoptionEmployeeId,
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
      effectiveFrom: "2026-08-01",
      attributes: {
        employeeId: adoptionEmployeeId,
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
  const read = () =>
    app.request(
      `/company/employee-resource-adoptions?employee_id=${adoptionEmployeeId}`,
      {},
      environment,
    )
  const input = async () => {
    const response = await read()
    if (response.status !== 200) {
      throw new Error(`snapshot failed: ${response.status}`)
    }
    return {
      ...z
        .object({
          expectedRevision: z.number(),
          snapshotDigest: z.string(),
          observedOn: z.string(),
        })
        .parse(await response.json()),
      employeeId: adoptionEmployeeId,
      reason: "Confirmed against personnel records",
      resources,
    }
  }
  const post = (body: unknown, key = "adoption-command") =>
    app.request(
      "/company/employee-resource-adoptions",
      {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": key },
        body: JSON.stringify(body),
      },
      environment,
    )
  const legacy = async () =>
    Promise.all(
      [
        "company_employees",
        "company_employments",
        "company_personnel_actions",
        "company_employment_period_versions",
        "company_employee_status_period_versions",
        "company_employee_lifecycle_revisions",
        "company_account_employee_links",
        "company_account_profiles",
      ].map(
        async (table) =>
          (await database.prepare(`SELECT * FROM ${table} ORDER BY 1, 2`).all()).results,
      ),
    )
  return {
    database,
    clock,
    actors,
    actor,
    app,
    environment,
    read,
    input,
    post,
    resources,
    legacy,
    personnel,
  }
}

/**
 * describe 内で使う fixture の作成関数を返す。schema の適用結果はローカルD1のtemplateとして共有し、
 * 呼び出しごとに独立したDBを使う。
 */
export function createEmployeeAdoptionFixtureScope() {
  return () => createEmployeeAdoptionFixture()
}

import { interceptWriteBatch } from "@tests/system/intercept-write-batch.test-support"
import { COMPANY_PERMISSION_KEYS } from "@open-base/core/company/workforce/permissions"
import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { SystemHonoEnv } from "@/api/http/system/system-hono-env"
import { AuthorizeHumanOperation } from "@open-base/core/system/authorization/interface/queries/authorize-human-operation"
import { CompanyUnexpectedError } from "@open-base/core/company/kernel/domain/errors"
import { createDirectPersonnelAction } from "@tests/company/create-direct-personnel-action.test-support"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createContext } from "@open-base/core/lib/database/create-context"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { openCompanyAccess } from "@open-base/core/company/revision/test/open-company-access.test-support"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { execSql } from "@tests/system/exec-sql.test-support"
import { POST as definitionsPOST } from "@/routes/company.definitions"
import { POST as organizationChangesPOST } from "@/routes/company.organization-changes"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CompanyGovernanceAuthorityResolutionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-governance-authority-resolution.adapter"
import { PersonnelActionCompletionAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/personnel-action-completion.adapter"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { CompanyHTTPException } from "@/api/http/company/errors"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import { POST as companyBootstrapPOST } from "@/routes/company.bootstrap"
import { GET as profileGET } from "@/routes/company.profile"
import { GET as snapshotsGET } from "@/routes/company.organization-snapshots"
import { GET as unitsGET, POST as unitsPOST } from "@/routes/company.organization-units"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { SystemHTTPException } from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { POST as systemBootstrapPOST } from "@/routes/system.bootstrap"
import { SystemAccessTokenAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-access-token.adapter"
import { describe, expect, test } from "vitest"
import { hc } from "hono/client"
import { createFactory } from "hono/factory"
import { z } from "zod"
import type { PrepareDirectPersonnelAction } from "@open-base/core/company/personnel/application/prepare-direct-personnel-action"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { PersonnelActionInputValue } from "@open-base/core/company/personnel/domain/values/personnel-action-input.value"

type PersonnelActionInput = PersonnelActionInputValue["action"]

/** 組織単位の作成要求の ID。 */
const UNIT_REQUEST_ID = "6f0d3c2a-1b4e-4a7d-9c8e-5d2f1a0b3c41"

type BootstrapTestEnvironment = {
  Bindings: SystemHonoEnv["Bindings"] & CompanyHttpEnvironment["Bindings"]
  Variables: SystemHonoEnv["Variables"] & CompanyHttpEnvironment["Variables"]
}
const factory = createFactory<BootstrapTestEnvironment>()
const declaration = {
  name: "First Member",
  code: "FIRST-001",
  organization_name: "Example Company",
  representative_name: "Confirmed Representative",
  initial_responsibilities: z.array(z.enum(["MANAGER", "PEOPLE_OPERATIONS"])).parse([]),
  hire_date: "2026-01-01",
  employment_type: z.enum(EmploymentTypeValue.types).parse("PART_TIME"),
  locale: "ja-JP",
  time_zone: "Asia/Tokyo",
  fiscal_year_start_month: 4,
  reason: "Confirmed initial company facts",
}
type BootstrapState = {
  employees: number
  resources: number
  commands: number
  bootstraps: number
  revision: number
}
const responseSchema = z.object({
  employee_id: z.string(),
  account_id: z.string(),
  organization_revision: z.number(),
  replayed: z.boolean(),
})

async function fixture() {
  const database = await createLocalD1Database()
  // 会社情報を事前設定する製品でも、確認済み入力と一致する場合だけ初期化する。
  await database
    .prepare(
      `UPDATE company_organizations SET name = ?1, representative_name = ?2 WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
    )
    .bind(declaration.organization_name, declaration.representative_name)
    .run()
  const clock = { now: new Date() }
  const authorization: {
    organizationIds: string[]
    capabilities: ("company:admin" | "company:read" | "company:write")[]
  } = {
    organizationIds: [CompanyOrganizationIdValue.DEFAULT],
    capabilities: ["company:admin", "company:read", "company:write"],
  }
  const environment = {
    DB: database,
    BOOTSTRAP_TOKEN: "company-bootstrap-test-token",
    JWT_SECRET: "company-bootstrap-test-jwt-secret",
    PEPPER_SECRET: "company-bootstrap-test-pepper",
    AUDIT_HMAC_SECRET: "company-bootstrap-test-audit",
    COMPANY_TIME_ZONE: "Asia/Tokyo",
  }
  const observedOn = new ResolveCompanyBusinessDateService().resolve({
    now: clock.now.toISOString(),
    timeZone: environment.COMPANY_TIME_ZONE,
  })
  if (observedOn instanceof Error) {
    throw observedOn
  }
  const app = factory
    .createApp()
    .onError((error, context) => {
      if (!(error instanceof SystemHTTPException || error instanceof CompanyHTTPException)) {
        throw error
      }
      return context.json({ code: error.code, detail: error.detail }, error.status, {
        "content-type": "application/problem+json",
      })
    })
    .use("*", async (context, next) => {
      const execution = createContext(context.env.DB, () => clock.now)
      const access = openCompanyAccess(execution).var.revisions.access
      context.set("now", execution.var.now)
      context.set("database", execution.var.database)
      context.set("wallTime", execution.var.wallTime)
      context.set("uuid", execution.var.uuid)
      context.set("revisions", execution.var.revisions)
      context.set("requireCompanyAccess", async () => access)
      await next()
    })
    .post("/system/bootstrap", ...systemBootstrapPOST)
    .use("/company/*", authenticateSystemAccessToken)
    .use("/company/*", async (context, next) => {
      context.set(
        "companyActor",
        CompanyActorValue.restore({
          accountId: String(context.var.userId),
          employeeId: null,
          organizationIds: authorization.organizationIds,
          capabilities: authorization.capabilities,
          permissions: COMPANY_PERMISSION_KEYS,
        }),
      )
      context.set("companyBusinessDate", new ResolveCompanyBusinessDateService())
      context.set("companyClock", () => clock.now)
      context.set("auditContext", {
        requestId: "bootstrap-test",
        clientName: "api",
        clientIp: null,
        externalRequestId: null,
      })
      await next()
    })
    .post("/company/bootstrap", ...companyBootstrapPOST)
    .post("/company/organization-changes", ...organizationChangesPOST)
    .post("/company/definitions", ...definitionsPOST)
    .get("/company/profile", ...profileGET)
    .get("/company/organization-snapshots", ...snapshotsGET)
    .get("/company/organization-units", ...unitsGET)
    .post("/company/organization-units", ...unitsPOST)
  const request: typeof fetch = async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ) => app.request(input, init, { ...environment, NOW: clock.now.toISOString() })
  const client = hc<typeof app>("http://company.test", { fetch: request })
  const root = await client.system.bootstrap.$post({
    json: {
      token: environment.BOOTSTRAP_TOKEN,
      email: "root@example.com",
      password: "correct horse battery staple",
    },
  })
  expect(Number(root.status)).toBe(201)
  const accountId = z.object({ account_id: z.string() }).parse(await root.json()).account_id
  const token = await new SystemAccessTokenAdapter(createContext(environment.DB)).issue({
    accountId: new AccountIdValue({ value: accountId }).value,
    tokenVersion: 0,
    secret: environment.JWT_SECRET,
    now: clock.now,
  })
  if (token instanceof Error) {
    throw token
  }
  const headers = { authorization: `Bearer ${token}` }
  const post = (body = declaration, key = "company:first") =>
    client.company.bootstrap.$post({ header: { "idempotency-key": key }, json: body }, { headers })
  /** 会社の初期化を通さずに、最上位の組織を公開履歴へ載せる。 */
  const publishRoot = () =>
    publishCompanyRoot(database, { actorAccountId: accountId, recordedAt: clock.now.getTime() })
  const createUnit = () =>
    client.company["organization-units"].$post(
      {
        header: { "idempotency-key": UNIT_REQUEST_ID },
        json: { name: "Department", code: "DEPT", parent_code: null },
      },
      { headers },
    )
  const state = () =>
    database
      .prepare(`SELECT
    (SELECT count(*) FROM company_employees) AS employees,
    (SELECT count(*) FROM company_resource_revisions) AS resources,
    (SELECT count(*) FROM company_command_receipts) AS commands,
    (SELECT count(*) FROM company_bootstrap_receipts) AS bootstraps,
    (SELECT revision FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}') AS revision`)
      .first<BootstrapState>()
  const lifecycleRevisions = async (employeeId: string) => {
    const revisions = await database
      .prepare(`SELECT employee.revision AS employeeRevision, organization.revision AS organizationRevision
        FROM company_employee_lifecycle_revisions employee
        JOIN company_organization_lifecycle_states organization ON organization.id = 1
        WHERE employee.employee_id = ?1`)
      .bind(employeeId)
      .first<{ employeeRevision: number; organizationRevision: number }>()
    if (revisions === null) {
      throw new Error("lifecycle revisions missing")
    }
    return revisions
  }
  return {
    database,
    lifecycleRevisions,
    clock,
    environment,
    authorization,
    app,
    client,
    headers,
    post,
    publishRoot,
    createUnit,
    state,
    observedOn,
  }
}

describe("Company bootstrap through System authentication", () => {
  test("会社を確認した日に、最初の所属を人事発令から終了できる", async () => {
    const f = await fixture()
    const response = await f.post()
    expect(Number(response.status)).toBe(201)
    const created = responseSchema.parse(await response.json())
    const employeeId = WorkforceIdValue.restore("employee", created.employee_id)
    const context: Context = {
      env: { ...f.environment, NOW: f.clock.now.toISOString() },
      var: {
        ...createContext(f.database, () => f.clock.now).var,
        auditContext: {
          requestId: "bootstrap-lifecycle",
          clientName: "api",
          clientIp: null,
          externalRequestId: null,
        },
      },
    }
    const revisions = await f.lifecycleRevisions(employeeId)
    const command = {
      session: {
        accountId: new AccountIdValue({ value: created.account_id }).value,
        employeeId,
        hasPermission: (permission: string) => permission === "employee:lifecycle:apply",
      },
      employeeId,
      idempotencyKey: "bootstrap:end-assignment",
      expectedEmployeeRevision: revisions.employeeRevision,
      expectedOrganizationRevision: revisions.organizationRevision,
      kind: "assignment_ended",
      employeeCode: declaration.code,
      eventOn: CalendarDateValue.restore(f.observedOn),
      departmentCode: "COMPANY",
      assignmentType: "primary",
    } satisfies Parameters<PrepareDirectPersonnelAction["execute"]>[0]
    const authorize = async () => {
      const tokenVersion = await f.database
        .prepare("SELECT token_version FROM system_accounts WHERE id = ?1")
        .bind(created.account_id)
        .first<number>("token_version")
      if (tokenVersion === null) {
        throw new Error("missing bootstrap account")
      }
      const authorization = await new AuthorizeHumanOperation(createContext(f.database)).execute({
        accountId: created.account_id,
        tokenVersion,
        sessionFamilyId: null,
        permissions: ["employee:lifecycle:apply"],
        now: f.clock.now,
      })
      if (authorization instanceof Error) {
        throw authorization
      }
      if (authorization === "forbidden") {
        throw new Error("bootstrap account cannot issue personnel action")
      }
      return createDirectPersonnelAction(
        openCompanyAccess(context, { guards: authorization.assertions }),
      )
    }
    const stale = await authorize()
    const before = await f.state()
    await f.database
      .prepare("UPDATE system_accounts SET token_version = token_version + 1 WHERE id = ?1")
      .bind(created.account_id)
      .run()
    const refused = await stale.execute(command)
    expect(refused).toBeInstanceOf(CompanyUnexpectedError)
    expect(
      isAbortedByGuard(
        refused instanceof Error && refused.cause,
        "system_human_authorization_changed",
      ),
    ).toBe(true)
    expect(await f.state()).toEqual(before)
    const authorized = await authorize()
    expect(await authorized.execute(command)).toMatchObject({
      replayed: false,
    })
    expect(await authorized.execute(command)).toMatchObject({
      replayed: true,
    })
    expect(
      await f.database
        .prepare(
          "SELECT starts_on AS startsOn, ends_on AS endsOn FROM company_resource_effective_periods WHERE resource_type = 'assignment'",
        )
        .first<{ startsOn: string; endsOn: string }>(),
    ).toEqual({ startsOn: declaration.hire_date, endsOn: f.observedOn })
  })
  test("明示した会社文脈と雇用を一つの変更で台帳に書き、会社責務を自動付与しない", async () => {
    const f = await fixture()
    const response = await f.post()
    expect(Number(response.status)).toBe(201)
    const created = responseSchema.parse(await response.json())
    expect(created).toMatchObject({
      employee_id: expect.any(String),
      organization_revision: 1,
      replayed: false,
    })
    expect(await f.state()).toEqual({
      employees: 1,
      resources: 7,
      commands: 1,
      bootstraps: 1,
      revision: 1,
    })
    const heads = (
      await f.database
        .prepare(`SELECT resource_type AS type, state, effective_from AS startsOn, attributes_json AS attributes
          FROM company_resource_heads
          WHERE resource_type IN ('organization-unit', 'employment', 'assignment') ORDER BY resource_type`)
        .all<{ type: string; state: string; startsOn: string; attributes: string }>()
    ).results.map((head) => ({
      ...head,
      attributes: z.record(z.string(), z.unknown()).parse(JSON.parse(head.attributes)),
    }))
    expect(heads).toMatchObject([
      {
        type: "assignment",
        state: "active",
        startsOn: declaration.hire_date,
        attributes: {
          employeeId: created.employee_id,
          organizationUnitId: heads[2]?.attributes.organizationUnitId,
        },
      },
      {
        type: "employment",
        startsOn: declaration.hire_date,
        attributes: { employeeId: created.employee_id, employmentType: "PART_TIME" },
      },
      {
        type: "organization-unit",
        startsOn: "1970-01-01",
        attributes: { code: "COMPANY", officialName: declaration.organization_name },
      },
    ])
    const profile = await f.client.company.profile.$get(
      {
        header: {
          "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
        },
        query: {},
      },
      { headers: f.headers },
    )
    expect(Number(profile.status)).toBe(200)
    const beforeConfirmation = await f.client.company.profile.$get(
      {
        header: {
          "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
        },
        query: { effective_on: declaration.hire_date },
      },
      { headers: f.headers },
    )
    expect(Number(beforeConfirmation.status)).toBe(200)
    expect(await beforeConfirmation.json()).toMatchObject({ resources: [] })
    expect(await profile.json()).toMatchObject({
      organizationRevision: 1,
      resources: [
        {
          attributes: {
            displayName: declaration.organization_name,
            representativeName: declaration.representative_name,
            locale: "ja-JP",
            timeZone: "Asia/Tokyo",
            fiscalYearStartMonth: 4,
          },
        },
      ],
    })
    const snapshot = await f.client.company["organization-snapshots"].$get(
      {
        header: {
          "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
        },
        query: { as_of: f.observedOn },
      },
      { headers: f.headers },
    )
    expect(Number(snapshot.status)).toBe(200)
    expect(await snapshot.json()).toMatchObject({
      resources: [
        {
          type: "assignment",
          revision: 1,
          effectiveFrom: declaration.hire_date,
          attributes: { employeeId: created.employee_id, assignmentType: "PRIMARY" },
        },
        {
          revision: 1,
          attributes: { officialName: declaration.organization_name, kind: "COMPANY" },
        },
      ],
    })
    const action = await f.database
      .prepare("SELECT payload_fingerprint, summary_json FROM company_personnel_actions")
      .first<{ payload_fingerprint: string; summary_json: string }>()
    if (action === null) {
      throw new Error("initial action missing")
    }
    expect(JSON.parse(action.summary_json)).toMatchObject({
      employmentType: "PART_TIME",
      actorAccountId: created.account_id,
      reason: declaration.reason,
    })
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(action.summary_json),
    )
    expect(action.payload_fingerprint).toBe(
      [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join(""),
    )
    expect(Number((await f.createUnit()).status)).toBe(201)
    const before = await f.state()
    f.clock.now = new Date(f.clock.now.getTime() + 86_400_000)
    f.environment.COMPANY_TIME_ZONE = "UTC"
    const replay = await f.post()
    expect(Number(replay.status)).toBe(200)
    expect(await replay.json()).toEqual({ ...created, replayed: true })
    expect(await f.state()).toEqual(before)
    expect(Number((await f.post({ ...declaration, name: "Different" })).status)).toBe(409)
  })

  test.each(["company-profile", "organization-unit", "assignment", "receipt"])(
    "%sの保存失敗を全取消し、同じ依頼で再試行する",
    async (stage) => {
      const f = await fixture()
      const before = await f.state()
      const definitions = new Map([
        [
          "company-profile",
          "BEFORE INSERT ON company_resource_revisions WHEN NEW.resource_type = 'company-profile'",
        ],
        [
          "organization-unit",
          "BEFORE INSERT ON company_resource_revisions WHEN NEW.resource_type = 'organization-unit'",
        ],
        ["receipt", "BEFORE INSERT ON company_bootstrap_receipts"],
        [
          "assignment",
          "BEFORE INSERT ON company_resource_revisions WHEN NEW.resource_type = 'assignment'",
        ],
      ])
      const definition = definitions.get(stage)
      if (definition === undefined) {
        throw new Error("stage missing")
      }
      await execSql(
        f.database,
        `CREATE TRIGGER reject_initial_company ${definition} BEGIN SELECT RAISE(ABORT, 'storage unavailable'); END;`,
      )
      expect(Number((await f.post()).status)).toBe(503)
      expect(await f.state()).toEqual(before)
      expect(
        await f.database
          .prepare("SELECT count(*) AS count FROM system_bootstrap_state")
          .first<number>("count"),
      ).toBe(1)
      await execSql(f.database, "DROP TRIGGER reject_initial_company")
      expect(Number((await f.post()).status)).toBe(201)
    },
  )

  test("同じ初期化の同時実行は一回だけ保存し、別の依頼は競合として返す", async () => {
    const f = await fixture()
    const responses = await Promise.all([f.post(), f.post()])
    expect(responses.map((response) => Number(response.status)).toSorted((a, b) => a - b)).toEqual([
      200, 201,
    ])
    expect(await f.state()).toMatchObject({ employees: 1, bootstraps: 1, revision: 1 })
    expect(Number((await f.post(declaration, "different-command")).status)).toBe(409)
    const erased = await f.database
      .prepare("DELETE FROM company_bootstrap_receipts")
      .run()
      .catch((cause: unknown) => cause)
    if (!(erased instanceof Error)) {
      throw new Error("bootstrap receipt was deleted")
    }
    expect(erased.message).toContain("immutable")
  })

  test("代表者を従業員から推測せず、明示した責務だけを確認当日から割り当てる", async () => {
    const f = await fixture()
    const response = await f.post({
      ...declaration,
      initial_responsibilities: ["MANAGER", "PEOPLE_OPERATIONS"],
    })
    expect(Number(response.status)).toBe(201)
    expect(
      await f.database
        .prepare(
          `SELECT name, representative_name FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
        )
        .first<{ name: string; representative_name: string }>(),
    ).toEqual({
      name: declaration.organization_name,
      representative_name: declaration.representative_name,
    })
    expect(await responsibilitiesOf(f.database)).toEqual([
      { type: "MANAGER", startsOn: f.observedOn, endsOn: null },
      { type: "PEOPLE_OPERATIONS", startsOn: f.observedOn, endsOn: null },
    ])
  })

  test("認証・会社範囲・管理資格を参照済みの再送にも適用する", async () => {
    const f = await fixture()
    expect(
      Number(
        (
          await f.client.company.bootstrap.$post({
            header: { "idempotency-key": "company:first" },
            json: declaration,
          })
        ).status,
      ),
    ).toBe(401)
    f.authorization.organizationIds = ["01900060-0000-7000-8000-12268fccf2cc"]
    expect(Number((await f.post()).status)).toBe(403)
    f.authorization.organizationIds = [CompanyOrganizationIdValue.DEFAULT]
    f.authorization.capabilities = ["company:read"]
    expect(Number((await f.post()).status)).toBe(403)
    f.authorization.capabilities = ["company:admin"]
    expect(Number((await f.post()).status)).toBe(201)
    f.authorization.organizationIds = ["01900060-0000-7000-8000-12268fccf2cc"]
    expect(Number((await f.post()).status)).toBe(403)
  })

  test("確認なしの旧入力・未来の入社・実行環境と異なるtimezoneを保存しない", async () => {
    const f = await fixture()
    const invalid = await f.client.company.bootstrap.$post(
      { header: { "idempotency-key": "company:first" }, json: declaration },
      { headers: f.headers, init: { body: JSON.stringify({ name: "First Member" }) } },
    )
    expect(Number(invalid.status)).toBe(400)
    expect(Number((await f.post({ ...declaration, hire_date: "2999-01-01" })).status)).toBe(422)
    expect(Number((await f.post({ ...declaration, time_zone: "UTC" })).status)).toBe(409)
    expect(await f.state()).toMatchObject({
      employees: 0,
      resources: 0,
      bootstraps: 0,
      revision: 0,
    })
  })

  test("既存の会社名や部署を初期化で上書きしない", async () => {
    const f = await fixture()
    expect(
      Number(
        (await f.post({ ...declaration, representative_name: "Other Representative" })).status,
      ),
    ).toBe(409)
    expect(
      Number((await f.post({ ...declaration, organization_name: "Other Company" })).status),
    ).toBe(409)
    await execSql(
      f.database,
      `UPDATE company_organizations SET name = 'Existing Company' WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
    )
    expect(Number((await f.post()).status)).toBe(409)
    expect(
      await f.database
        .prepare(
          `SELECT name FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
        )
        .first<string>("name"),
    ).toBe("Existing Company")
    await f.database
      .prepare(
        `UPDATE company_organizations SET name = ?1 WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
      )
      .bind(declaration.organization_name)
      .run()
    await f.publishRoot()
    expect(Number((await f.createUnit()).status)).toBe(201)
    const before = await f.state()
    expect(Number((await f.post()).status)).toBe(409)
    expect(await f.state()).toEqual(before)
  })

  test("確認した直後に会社が変わっていれば、保存せずに断る", async () => {
    const f = await fixture()
    interceptWriteBatch(f.database, async (statements, batch) => {
      await f.publishRoot()
      return batch(statements)
    })
    expect(Number((await f.post()).status)).toBe(409)
    expect(await f.state()).toMatchObject({ employees: 0, bootstraps: 0, resources: 1 })
  })
})

/** 台帳から求めた責任の期間。責任の種類の順に並べる。 */
async function responsibilitiesOf(database: D1Database) {
  return (
    await database
      .prepare(`SELECT json_extract(definition.attributes_json, '$.code') AS type,
          holding.starts_on AS startsOn, holding.ends_on AS endsOn
        FROM company_resource_effective_periods holding
        JOIN company_resource_heads definition ON definition.resource_type = 'responsibility'
          AND definition.resource_id = json_extract(holding.attributes_json, '$.responsibilityId')
        WHERE holding.resource_type = 'responsibility-assignment' ORDER BY type, startsOn`)
      .all<{ type: string; startsOn: string; endsOn: string | null }>()
  ).results
}

async function responsibilityLifecycleFixture() {
  const f = await fixture()
  const response = await f.post({ ...declaration, initial_responsibilities: ["PEOPLE_OPERATIONS"] })
  expect(Number(response.status)).toBe(201)
  const created = responseSchema.parse(await response.json())
  const employeeId = WorkforceIdValue.restore("employee", created.employee_id)
  const context: Context = {
    env: { ...f.environment, NOW: f.clock.now.toISOString() },
    var: {
      ...createContext(f.database, () => f.clock.now).var,
      auditContext: {
        requestId: "responsibility-lifecycle",
        clientName: "api",
        clientIp: null,
        externalRequestId: null,
      },
    },
  }
  const apply = async (input: PersonnelActionInput, key: string) => {
    const revisions = await f.lifecycleRevisions(employeeId)
    return createDirectPersonnelAction(openCompanyAccess(context)).execute({
      session: {
        accountId: new AccountIdValue({ value: created.account_id }).value,
        employeeId,
        hasPermission: (permission: string) => permission === "employee:lifecycle:apply",
      },
      employeeId,
      idempotencyKey: key,
      expectedEmployeeRevision: revisions.employeeRevision,
      expectedOrganizationRevision: revisions.organizationRevision,
      ...input,
    })
  }
  const responsibilities = () => responsibilitiesOf(f.database)
  const repository = new RevisionFixture({ database: f.database })
  const publicResource = async (responsibilityType = "PEOPLE_OPERATIONS") => {
    const resources = await repository.findMany({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      types: ["responsibility", "responsibility-assignment"],
    })
    if (!resources.ok) {
      throw resources.cause
    }
    const definition = resources.resources.find(
      (resource) =>
        resource.type === "responsibility" && resource.readText("code") === responsibilityType,
    )
    const resource = resources.resources.find(
      (candidate) =>
        candidate.type === "responsibility-assignment" &&
        candidate.readText("responsibilityId") === definition?.id,
    )
    if (resource === undefined) {
      throw new Error("public responsibility missing")
    }
    return {
      organizationId: resource.organizationId,
      type: "responsibility-assignment" as const,
      id: resource.id,
      revision: resource.revision,
      state: resource.state,
      effectiveFrom: resource.effectiveFrom,
      effectiveTo: resource.effectiveTo,
      attributes: z
        .object({
          responsibilityId: z.string(),
          holderType: z.enum(["employee", "organizational-office", "collective-body"]),
          holderId: z.string(),
          authorityScopeId: z.string().nullable(),
          delegationAllowed: z.boolean(),
        })
        .parse(resource.attributes),
    }
  }
  const writePublic = async (
    resources: Parameters<
      (typeof f.client.company)["organization-changes"]["$post"]
    >[0]["json"]["resources"],
    key: string,
    revision?: number,
  ) =>
    f.client.company["organization-changes"].$post(
      {
        header: {
          "idempotency-key": key,
          "if-match": String(revision ?? (await f.state())?.revision),
          "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
        },
        json: { reason: "Confirm responsibility change", resources },
      },
      { headers: f.headers },
    )
  const publicOn = async (date: string) => {
    const snapshot = await repository.findMany({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      types: ["responsibility-assignment"],
      effectiveOn: CalendarDateValue.restore(date),
    })
    if (!snapshot.ok) {
      throw snapshot.cause
    }
    return snapshot.resources
  }
  return {
    ...f,
    apply,
    responsibilities,
    context,
    employeeId,
    accountId: created.account_id,
    publicResource,
    writePublic,
    publicOn,
    repository,
  }
}

test("人事担当の退職と訂正で責務の種類と終了日を保持する", async () => {
  const f = await responsibilityLifecycleFixture()
  const before = await f.state()
  const responsibilitiesBefore = await f.responsibilities()
  await execSql(
    f.database,
    "CREATE TRIGGER fail_responsibility_close BEFORE INSERT ON company_resource_revisions WHEN NEW.resource_type = 'responsibility-assignment' BEGIN SELECT RAISE(ABORT, 'responsibility unavailable'); END",
  )
  expect(
    await f.apply(
      {
        kind: "retired",
        employeeCode: declaration.code,
        retirementOn: CalendarDateValue.restore(f.observedOn),
      },
      "responsibility:retire",
    ),
  ).toBeInstanceOf(Error)
  expect(await f.state()).toEqual(before)
  expect(await f.responsibilities()).toEqual(responsibilitiesBefore)
  await execSql(f.database, "DROP TRIGGER fail_responsibility_close")
  const retired = await f.apply(
    {
      kind: "retired",
      employeeCode: declaration.code,
      retirementOn: CalendarDateValue.restore(f.observedOn),
    },
    "responsibility:retire",
  )
  expect(retired).toMatchObject({ replayed: false })
  if (retired instanceof Error) {
    throw retired
  }
  const tomorrow = new Date(`${f.observedOn}T00:00:00Z`)
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  const replacementOn = tomorrow.toISOString().slice(0, 10)
  expect(await f.responsibilities()).toMatchObject([
    { type: "PEOPLE_OPERATIONS", endsOn: replacementOn },
  ])
  const corrected = await f.apply(
    {
      kind: "corrected",
      eventOn: CalendarDateValue.restore(f.observedOn),
      correctsActionId: retired.action.id,
      reason: "Confirm retirement date",
      replacementAction: {
        kind: "retired",
        employeeCode: declaration.code,
        retirementOn: CalendarDateValue.restore(replacementOn),
      },
    },
    "responsibility:correct",
  )
  if (corrected instanceof Error) {
    throw corrected
  }
  expect(corrected).toMatchObject({ replayed: false })
  tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  expect(await f.responsibilities()).toMatchObject([
    {
      type: "PEOPLE_OPERATIONS",
      endsOn: tomorrow.toISOString().slice(0, 10),
    },
  ])
})

test("部署責任者の終了は同じ部署の人事担当を終了しない", async () => {
  const f = await responsibilityLifecycleFixture()
  const before = await f.responsibilities()
  expect(
    await f.apply(
      {
        kind: "department_responsibility_ended",
        employeeCode: declaration.code,
        departmentCode: "COMPANY",
        eventOn: CalendarDateValue.restore(f.observedOn),
      },
      "responsibility:missing-manager",
    ),
  ).toBeInstanceOf(Error)
  expect(await f.responsibilities()).toEqual(before)
})

test("退職では在籍終了後の責任者予約も取消し、別種の責務を終了する", async () => {
  const f = await responsibilityLifecycleFixture()
  const future = new Date(`${f.observedOn}T00:00:00Z`)
  future.setUTCDate(future.getUTCDate() + 1)
  const futureOn = CalendarDateValue.restore(future.toISOString().slice(0, 10))
  expect(
    await f.apply(
      {
        kind: "department_responsibility_started",
        employeeCode: declaration.code,
        departmentCode: "COMPANY",
        eventOn: futureOn,
      },
      "responsibility:future-manager",
    ),
  ).toMatchObject({ replayed: false })
  const retired = await f.apply(
    {
      kind: "retired",
      employeeCode: declaration.code,
      retirementOn: CalendarDateValue.restore(f.observedOn),
    },
    "responsibility:retire-future",
  )
  expect(retired).toMatchObject({ replayed: false })
  if (retired instanceof Error) {
    throw retired
  }
  expect(await f.responsibilities()).toMatchObject([
    { type: "PEOPLE_OPERATIONS", endsOn: futureOn },
  ])
  expect(
    await f.apply(
      {
        kind: "corrected",
        eventOn: CalendarDateValue.restore(f.observedOn),
        correctsActionId: retired.action.id,
        reason: "Restore a confirmed appointment",
        replacementAction: {
          kind: "retired",
          employeeCode: declaration.code,
          retirementOn: futureOn,
        },
      },
      "responsibility:restore-future",
    ),
  ).toMatchObject({ replayed: false })
  future.setUTCDate(future.getUTCDate() + 1)
  expect(await f.responsibilities()).toMatchObject([
    {
      type: "MANAGER",
      startsOn: futureOn,
      endsOn: future.toISOString().slice(0, 10),
    },
    {
      type: "PEOPLE_OPERATIONS",
      endsOn: future.toISOString().slice(0, 10),
    },
  ])
})

test("部署責任者を終了しても先に任用された別種の責務を保つ", async () => {
  const f = await responsibilityLifecycleFixture()
  const date = new Date(`${f.observedOn}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  const startsOn = CalendarDateValue.restore(date.toISOString().slice(0, 10))
  expect(
    await f.apply(
      {
        kind: "department_responsibility_started",
        employeeCode: declaration.code,
        departmentCode: "COMPANY",
        eventOn: startsOn,
      },
      "responsibility:manager-start",
    ),
  ).toMatchObject({ replayed: false })
  date.setUTCDate(date.getUTCDate() + 1)
  const endsOn = CalendarDateValue.restore(date.toISOString().slice(0, 10))
  expect(
    await f.apply(
      {
        kind: "department_responsibility_ended",
        employeeCode: declaration.code,
        departmentCode: "COMPANY",
        eventOn: endsOn,
      },
      "responsibility:manager-end",
    ),
  ).toMatchObject({ replayed: false })
  expect(await f.responsibilities()).toMatchObject([
    { type: "MANAGER", startsOn: startsOn, endsOn: endsOn },
    { type: "PEOPLE_OPERATIONS", endsOn: null },
  ])
})

test("申請の実行準備も人事担当の責務を正しい種類で終了する", async () => {
  const f = await responsibilityLifecycleFixture()
  const nextDay = new Date(Date.parse(f.observedOn) + 86400000).toISOString().slice(0, 10)
  const revisions = await f.lifecycleRevisions(f.employeeId)
  const input = {
    kind: "retired",
    employeeCode: declaration.code,
    retirementOn: CalendarDateValue.restore(f.observedOn),
  } satisfies PersonnelActionInput
  const prepared = await new PersonnelActionCompletionAdapter(f.context).prepare({
    session: {
      accountId: new AccountIdValue({ value: f.accountId }).value,
      employeeId: f.employeeId,
      hasPermission: () => true,
    },
    employeeId: f.employeeId,
    input,
    sourceApplicationId: 1,
    requestedByEmployeeId: f.employeeId,
    expectedEmployeeRevision: revisions.employeeRevision,
    expectedOrganizationRevision: revisions.organizationRevision,
    payloadFingerprint: "0".repeat(64),
  })
  expect(prepared).not.toBeInstanceOf(Error)
  if (prepared instanceof Error) {
    throw prepared
  }
  expect(
    prepared.change?.resources.filter((resource) => resource.type === "responsibility-assignment"),
  ).toMatchObject([
    { id: (await f.publicResource()).id, effectiveFrom: f.observedOn, effectiveTo: nextDay },
  ])
})

test("初期化した責務を資格として解決し、確認前の資格は作らない", async () => {
  const f = await responsibilityLifecycleFixture()
  const root = await f.repository.findMany({
    organizationId: CompanyOrganizationIdValue.DEFAULT,
    types: ["organization-unit"],
  })
  const scopeId = root.ok ? root.resources[0]?.readText("organizationUnitId") : null
  if (scopeId === null || scopeId === undefined) {
    throw new Error("organization missing")
  }
  const resolved = await new CompanyGovernanceAuthorityResolutionAdapter(
    createContext(f.database),
  ).resolve(
    {
      repository: new ReadCompanyResources(createContext(f.database)),
      readActiveAccountIds: async (ids) => new Set(ids.filter((id) => id === f.accountId)),
    },
    {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      asOf: CalendarDateValue.restore(f.observedOn),
      subjectEmployeeId: null,
      criteria: [
        {
          responsibilityCode: "PEOPLE_OPERATIONS",
          scope: { scopeType: "organization-unit", scopeId },
        },
      ],
    },
  )
  expect(resolved).toMatchObject({
    kind: "resolved",
    resolution: { candidates: [{ employeeId: f.employeeId, accountId: f.accountId }] },
  })
  const prior = new Date(Date.parse(`${f.observedOn}T00:00:00Z`) - 86400000)
    .toISOString()
    .slice(0, 10)
  expect(await f.publicOn(prior)).toEqual([])
})

test("公開責務の終了と再送が一度だけ台帳へ反映され、以後の人事発令とも一致する", async () => {
  const f = await responsibilityLifecycleFixture()
  const endsOn = new Date(Date.parse(`${f.observedOn}T00:00:00Z`) + 86400000)
    .toISOString()
    .slice(0, 10)
  const source = await f.publicResource()
  const revision = (await f.state())?.revision
  const resources = [{ ...source, revision: source.revision + 1, effectiveTo: endsOn }]
  expect(
    Number((await f.writePublic(resources, "responsibility:public-end", revision)).status),
  ).toBe(201)
  const saved = await f.state()
  expect(
    Number((await f.writePublic(resources, "responsibility:public-end", revision)).status),
  ).toBe(200)
  expect(await f.state()).toEqual(saved)
  expect(await f.responsibilities()).toMatchObject([{ type: "PEOPLE_OPERATIONS", endsOn: endsOn }])
  expect(await f.publicOn(endsOn)).toEqual([])
  const started = await f.apply(
    {
      kind: "department_responsibility_started",
      employeeCode: declaration.code,
      eventOn: CalendarDateValue.restore(f.observedOn),
      departmentCode: "COMPANY",
    },
    "responsibility:public-manager",
  )
  if (started instanceof Error) {
    throw started
  }
  const manager = await f.publicResource("MANAGER")
  expect(manager.state).toBe("active")
  expect(await f.publicOn(f.observedOn)).toHaveLength(2)
  expect(
    await f.apply(
      {
        kind: "department_responsibility_ended",
        employeeCode: declaration.code,
        eventOn: CalendarDateValue.restore(endsOn),
        departmentCode: "COMPANY",
      },
      "responsibility:manager-ended",
    ),
  ).toMatchObject({ replayed: false })
  expect(await f.publicOn(endsOn)).toEqual([])
})

test("退職とその訂正で責務も変え、再入社だけでは復活させない", async () => {
  const f = await responsibilityLifecycleFixture()
  const retirementOn = CalendarDateValue.restore(f.observedOn)
  const correctedOn = CalendarDateValue.restore(
    new Date(Date.parse(`${f.observedOn}T00:00:00Z`) + 86400000).toISOString().slice(0, 10),
  )
  const after = CalendarDateValue.restore(
    new Date(Date.parse(`${f.observedOn}T00:00:00Z`) + 2 * 86400000).toISOString().slice(0, 10),
  )
  const retired = await f.apply(
    { kind: "retired", employeeCode: declaration.code, retirementOn },
    "responsibility:public-retire",
  )
  if (retired instanceof Error) {
    throw retired
  }
  expect(await f.publicOn(retirementOn)).toHaveLength(1)
  expect(await f.publicOn(correctedOn)).toEqual([])
  expect(
    await f.apply(
      {
        kind: "corrected",
        correctsActionId: retired.action.id,
        eventOn: retirementOn,
        reason: "Correct retirement date",
        replacementAction: {
          kind: "retired",
          employeeCode: declaration.code,
          retirementOn: correctedOn,
        },
      },
      "responsibility:public-correct",
    ),
  ).toMatchObject({ replayed: false })
  expect(await f.publicOn(correctedOn)).toHaveLength(1)
  expect(await f.publicOn(after)).toEqual([])
  expect(
    await f.apply(
      {
        kind: "rehire",
        employeeCode: declaration.code,
        eventOn: after,
        employmentType: "FULL_TIME",
      },
      "responsibility:public-rehire",
    ),
  ).toMatchObject({ replayed: false })
  expect(await f.publicOn(after)).toEqual([])
})

test("責務の公開保存失敗では初期化を全取消し、同じ依頼で再試行できる", async () => {
  const f = await fixture()
  const before = await f.state()
  await execSql(
    f.database,
    "CREATE TRIGGER reject_initial_responsibility BEFORE INSERT ON company_resource_revisions WHEN NEW.resource_type = 'responsibility-assignment' BEGIN SELECT RAISE(ABORT, 'injected responsibility failure'); END;",
  )
  const input = { ...declaration, initial_responsibilities: ["PEOPLE_OPERATIONS" as const] }
  expect(Number((await f.post(input, "responsibility:bootstrap-failure")).status)).toBe(503)
  expect(await f.state()).toEqual(before)
  await execSql(f.database, "DROP TRIGGER reject_initial_responsibility")
  expect(Number((await f.post(input, "responsibility:bootstrap-failure")).status)).toBe(201)
})

test("将来の責務予約に空白を残し、人事発令の終了で予約を失わない", async () => {
  const f = await responsibilityLifecycleFixture()
  const date = (days: number) =>
    CalendarDateValue.restore(
      new Date(Date.parse(`${f.observedOn}T00:00:00Z`) + days * 86400000)
        .toISOString()
        .slice(0, 10),
    )
  const source = await f.publicResource()
  expect(
    Number(
      (
        await f.writePublic(
          [{ ...source, revision: 2, effectiveTo: date(1) }],
          "responsibility:gap-start",
        )
      ).status,
    ),
  ).toBe(201)
  expect(
    Number(
      (
        await f.writePublic(
          [{ ...source, revision: 3, effectiveFrom: date(3), effectiveTo: date(5) }],
          "responsibility:future",
        )
      ).status,
    ),
  ).toBe(201)
  expect(await f.publicOn(date(2))).toEqual([])
  expect(await f.publicOn(date(3))).toHaveLength(1)
  expect(
    await f.apply(
      {
        kind: "department_responsibility_started",
        employeeCode: declaration.code,
        eventOn: date(0),
        departmentCode: "COMPANY",
      },
      "responsibility:gap-manager",
    ),
  ).toMatchObject({ replayed: false })
  expect(
    await f.apply(
      {
        kind: "department_responsibility_ended",
        employeeCode: declaration.code,
        eventOn: date(1),
        departmentCode: "COMPANY",
      },
      "responsibility:gap-manager-end",
    ),
  ).toMatchObject({ replayed: false })
  expect(await f.publicOn(date(2))).toEqual([])
  expect(await f.publicOn(date(3))).toHaveLength(1)
  expect(await f.publicOn(date(5))).toEqual([])
})

test("人事発令の後で公開責務を編集した場合、過去発令の訂正で上書きしない", async () => {
  const f = await responsibilityLifecycleFixture()
  const date = (days: number) =>
    CalendarDateValue.restore(
      new Date(Date.parse(`${f.observedOn}T00:00:00Z`) + days * 86400000)
        .toISOString()
        .slice(0, 10),
    )
  const started = await f.apply(
    {
      kind: "department_responsibility_started",
      employeeCode: declaration.code,
      eventOn: date(0),
      departmentCode: "COMPANY",
    },
    "responsibility:correct-basis",
  )
  if (started instanceof Error) {
    throw started
  }
  const source = await f.publicResource("MANAGER")
  expect(
    Number(
      (
        await f.writePublic(
          [
            {
              ...source,
              revision: source.revision + 1,
              attributes: { ...source.attributes, delegationAllowed: true },
            },
          ],
          "responsibility:later-edit",
        )
      ).status,
    ),
  ).toBe(201)
  const before = await f.state()
  expect(
    await f.apply(
      {
        kind: "corrected",
        correctsActionId: started.action.id,
        eventOn: date(0),
        reason: "Confirm appointment date",
        replacementAction: {
          kind: "department_responsibility_started",
          employeeCode: declaration.code,
          eventOn: date(1),
          departmentCode: "COMPANY",
        },
      },
      "responsibility:stale-correction",
    ),
  ).toMatchObject({ code: "personnel_action_stale" })
  expect(await f.state()).toEqual(before)
  expect(await f.publicResource("MANAGER")).toEqual({
    ...source,
    revision: source.revision + 1,
    attributes: { ...source.attributes, delegationAllowed: true },
  })
})

test.each(["responsibility", "authority-scope"] as const)(
  "終了済み責務の過去を孤立させる定義変更を拒否する: %s",
  async (type) => {
    const f = await responsibilityLifecycleFixture()
    const source = await f.publicResource()
    const end = CalendarDateValue.restore(
      new Date(Date.parse(`${f.observedOn}T00:00:00Z`) + 86400000).toISOString().slice(0, 10),
    )
    expect(
      Number(
        (
          await f.writePublic(
            [{ ...source, revision: source.revision + 1, state: "void", effectiveFrom: end }],
            "responsibility:definition-basis",
          )
        ).status,
      ),
    ).toBe(201)
    const definitions = await f.repository.findMany({
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      types: [type],
      effectiveOn: CalendarDateValue.restore(f.observedOn),
    })
    if (!definitions.ok) {
      throw definitions.cause
    }
    const id =
      type === "responsibility"
        ? source.attributes.responsibilityId
        : source.attributes.authorityScopeId
    const definition = definitions.resources.find((resource) => resource.id === id)
    if (definition === undefined) {
      throw new Error("definition missing")
    }
    const before = await f.state()
    const envelope = {
      organizationId: definition.organizationId,
      id: definition.id,
      revision: definition.revision + 1,
      state: "void" as const,
      effectiveFrom: f.observedOn,
      effectiveTo: null,
    }
    const resource =
      type === "responsibility"
        ? {
            ...envelope,
            type,
            attributes: z
              .object({ code: z.string(), officialName: z.string() })
              .parse(definition.attributes),
          }
        : {
            ...envelope,
            type,
            attributes: z
              .object({ scopeType: z.literal("organization-unit"), scopeId: z.string() })
              .parse(definition.attributes),
          }
    const response = await f.client.company.definitions.$post(
      {
        header: {
          "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
          "idempotency-key": `responsibility:definition-void:${type}`,
          "if-match": String(before?.revision),
        },
        json: {
          reason: "Confirm definition cancellation",
          resources: [resource],
        },
      },
      { headers: f.headers },
    )
    expect(Number(response.status)).toBe(422)
    expect(await f.state()).toEqual(before)
    expect(await f.publicOn(f.observedOn)).toHaveLength(1)
  },
)

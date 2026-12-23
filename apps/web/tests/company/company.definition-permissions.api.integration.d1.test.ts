import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { handleApiError } from "@/api/error-response/handle-api-error"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { createRuntimeApp } from "@/api/runtime-app"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { SystemSignedInSessionChannel } from "@open-base/core/system/identity/lib/system-signed-in-session-channel"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import { GET as GET_DEFINITIONS } from "@/routes/company.definitions"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { describe, expect, test } from "vitest"
import { drizzle } from "drizzle-orm/d1"
import { Hono } from "hono"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

async function createTestDatabase() {
  const binding = await createLocalD1Database()
  return { binding, database: drizzle(binding) }
}

function createApp(
  database: Awaited<ReturnType<typeof createTestDatabase>>["database"],
  capabilities: ReadonlyArray<"company:read">,
): Hono<CompanyHttpEnvironment> {
  const app = new Hono<CompanyHttpEnvironment>()
  app.onError(handleApiError)
  app.use("*", async (c, next) => {
    c.set("database", database)
    c.set("auditContext", {
      requestId: "company-definition-permissions-test",
      clientName: "api",
      clientIp: null,
      externalRequestId: null,
    })
    c.set(
      "companyActor",
      CompanyActorValue.restore({
        accountId: "d5858208-e680-4db8-a05d-8bf4f900c24e",
        employeeId: null,
        organizationIds: [COMPANY_DEFAULT_ORGANIZATION_ID],
        capabilities,
        permissions: [],
      }),
    )
    c.set("now", () => new Date("2026-08-28T00:00:00.000Z"))
    c.set("wallTime", () => Date.now())
    c.set("uuid", () => crypto.randomUUID())
    c.set("companyBusinessDate", new ResolveCompanyBusinessDateService())
    c.set("companyClock", c.var.now)
    await next()
  })
  app.get("/definitions", ...GET_DEFINITIONS)
  return app
}

describe("Company等級定義の権限", () => {
  test("旧台帳の参照・書込を登録せず、公開履歴へ統一する", () => {
    const legacy = createRuntimeApp().routes.filter((route) =>
      [
        "/company/grade-definitions",
        "/company/position-definitions",
        "/company/employee-grades",
      ].some((path) => route.path === path || route.path.startsWith(`${path}/`)),
    )
    expect(legacy).toEqual([])
  })
  test("削除した旧経路は認証済みでも404になる", async () => {
    const context = await createGovernanceTaskTestContext()
    const signedAt = new Date(Date.now() - 1000)
    const bindings = new SystemSignedInSessionChannel({
      env: {
        DB: context.database,
        COMPANY_TIME_ZONE: "Asia/Tokyo",
        AUDIT_HMAC_SECRET: "company-test-audit-secret-value",
        JWT_SECRET: "company-test-signing-secret-value",
        SIGN_IN_METHOD: "password",
      },
    }).attach({
      accountId: context.creator.accountId,
      sessionId: crypto.randomUUID(),
      authenticatedAt: signedAt,
      createdAt: signedAt,
      expiresAt: new Date(Date.now() + 86_400_000),
      method: "password",
      accountTokenVersion: 0,
    })
    const app = createRuntimeApp()
    // 認証が通っていることを、生きている経路の応答で確かめてから404を見る。
    expect((await app.request("/company/capabilities", {}, bindings)).status).toBe(200)
    for (const path of [
      "/company/employee-grades",
      "/company/grade-definitions",
      "/company/position-definitions",
    ]) {
      for (const method of ["GET", "POST", "PUT", "DELETE"]) {
        expect((await app.request(path, { method }, bindings)).status).toBe(404)
      }
    }
  })
  test("公開定義はcompany:readがあればGETでき、なければ403になる", async () => {
    const { binding, database } = await createTestDatabase()
    const allowed = await createApp(database, ["company:read"]).request(
      "/definitions",
      {
        headers: {
          "x-company-organization-id": COMPANY_DEFAULT_ORGANIZATION_ID,
        },
      },
      { DB: binding },
    )
    const denied = await createApp(database, []).request(
      "/definitions",
      {
        headers: {
          "x-company-organization-id": COMPANY_DEFAULT_ORGANIZATION_ID,
        },
      },
      {
        DB: binding,
      },
    )

    expect(allowed.status).toBe(200)
    expect(denied.status).toBe(403)
  })
})

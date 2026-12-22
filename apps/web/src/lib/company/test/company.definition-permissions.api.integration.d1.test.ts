import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { handleApiError } from "@/api/error-response/handle-api-error"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { companyRouteManifest } from "@/lib/company/route-manifest"
import type { CompanyHttpEnvironment } from "@/lib/company/request-environment/company-request-environment"
import { companyAuthenticatedRoutes, companyAuditedRoutes } from "@/routes/company"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { describe, expect, test } from "vitest"
import { drizzle } from "drizzle-orm/d1"
import { Hono } from "hono"
import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { COMPANY_TEST_MIGRATIONS_DIR } from "@/lib/company/test/migrations-directory.test-support"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

const schemaSql = readdirSync(COMPANY_TEST_MIGRATIONS_DIR)
  .filter((file) => file.endsWith(".sql"))
  .sort()
  .map((file) => readFileSync(join(COMPANY_TEST_MIGRATIONS_DIR, file), "utf8"))
  .join("\n")

async function createTestDatabase() {
  const binding = await createLocalD1Database({ schema: schemaSql })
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
  app.route("", companyAuthenticatedRoutes)
  app.route("", companyAuditedRoutes)
  return app
}

describe("Company等級定義の権限", () => {
  test("旧台帳の参照・書込を登録せず、公開履歴へ統一する", () => {
    const legacy = companyRouteManifest.filter((route) =>
      [
        "/company/grade-definitions",
        "/company/position-definitions",
        "/company/employee-grades",
      ].some((path) => route.path === path || route.path.startsWith(`${path}/`)),
    )
    expect(legacy).toEqual([])
  })
  test("削除した旧経路は認証済みでも404になる", async () => {
    const { binding, database } = await createTestDatabase()
    const app = createApp(database, ["company:read"])
    for (const path of ["/employee-grades", "/grade-definitions", "/position-definitions"]) {
      for (const method of ["GET", "POST", "PUT", "DELETE"]) {
        expect((await app.request(path, { method }, { DB: binding })).status).toBe(404)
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

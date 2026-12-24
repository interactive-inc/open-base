import { COMPANY_PERMISSION_KEYS } from "@open-base/core/company/workforce/permissions"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { z } from "zod"
import { hc } from "hono/client"
import { companyFactory } from "@/api/http/company/factory"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { organizationProfileVersionSchema } from "@/api/http/company/organization-profile-version.schema"
import { GET as legacyGET, PUT as legacyPUT } from "@/routes/company.organization-profile"
import { GET as publicGET, POST as publicPOST } from "@/routes/company.profile"
import { CompanyHTTPException } from "@/api/http/company/errors"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

const viewSchema = z
  .object({
    name: z.string(),
    representativeName: z.string().nullable(),
    locale: z.string().nullable(),
    timeZone: z.string().nullable(),
    fiscalYearStartMonth: z.number().nullable(),
    version: organizationProfileVersionSchema,
  })
  .strict()
const resourceSchema = z.object({
  organizationId: z.string(),
  type: z.literal("company-profile"),
  id: z.string(),
  revision: z.number(),
  state: z.enum(["active", "void"]),
  effectiveFrom: z.string(),
  effectiveTo: z.string().nullable(),
  attributes: z.object({
    displayName: z.string(),
    representativeName: z.string().optional(),
    locale: z.string(),
    timeZone: z.string(),
    fiscalYearStartMonth: z.number(),
  }),
})
const resourcesSchema = z.object({
  organizationId: z.string(),
  organizationRevision: z.number(),
  resources: z.array(resourceSchema),
})
const defaults = {
  name: "Confirmed Company",
  representativeName: "Confirmed Representative",
  locale: "ja-JP",
  timeZone: "Asia/Tokyo",
  fiscalYearStartMonth: 4,
  reason: "Confirmed company facts",
}

/** 両製品の全migrationと実handlerで、既存会社情報から公開履歴への接続を検証する。 */
export async function createOrganizationProfileFixture() {
  const database = await createLocalD1Database()
  await execSql(
    database,
    "INSERT INTO system_accounts (id, status, token_version, created_at, updated_at) VALUES ('e419466c-18a7-4fec-a665-7bf591769bf4', 'active', 0, 0, 0)",
  )
  await database
    .prepare(
      `UPDATE company_organizations SET name = ?1, representative_name = ?2 WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
    )
    .bind(defaults.name, defaults.representativeName)
    .run()
  const clock = { now: new Date("2026-09-07T03:00:00.000Z") }
  const actor = {
    current: CompanyActorValue.restore({
      accountId: "e419466c-18a7-4fec-a665-7bf591769bf4",
      employeeId: null,
      organizationIds: [CompanyOrganizationIdValue.DEFAULT],
      capabilities: ["company:read", "company:write"],
      permissions: COMPANY_PERMISSION_KEYS,
    }),
  }
  const app = companyFactory
    .createApp()
    .use("*", async (context, next) => {
      context.set("companyActor", actor.current)
      const execution = createContext(database, () => clock.now)
      context.set("database", execution.var.database)
      context.set("wallTime", execution.var.wallTime)
      context.set("uuid", execution.var.uuid)
      context.set("revisions", execution.var.revisions)
      context.set("now", execution.var.now)
      context.set("companyBusinessDate", new ResolveCompanyBusinessDateService())
      context.set("companyClock", execution.var.now)
      await next()
    })
    .onError((error, context) => {
      if (!(error instanceof CompanyHTTPException)) {
        throw error
      }
      return context.json({ code: error.code, detail: error.detail }, error.status)
    })
    .get("/company/organization-profile", ...legacyGET)
    .put("/company/organization-profile", ...legacyPUT)
    .get("/company/profile", ...publicGET)
    .post("/company/profile", ...publicPOST)
  const request = (
    input: Parameters<typeof app.request>[0],
    init?: Parameters<typeof app.request>[1],
  ) => app.request(input, init, { DB: database, COMPANY_TIME_ZONE: "Asia/Tokyo" })
  const client = hc<typeof app>("http://company.test", { fetch: request })
  const read = async () => {
    const response = await client.company["organization-profile"].$get()
    if (Number(response.status) !== 200) {
      throw new Error(`profile read: ${response.status}`)
    }
    return viewSchema.parse(await response.json())
  }
  const input = async () => ({ ...defaults, version: (await read()).version })
  const write = (body: Awaited<ReturnType<typeof input>>, key = "profile:edit") =>
    client.company["organization-profile"].$put({ header: { "idempotency-key": key }, json: body })
  const publicRead = async (effectiveOn?: string) => {
    const response = await client.company.profile.$get({
      header: {
        "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
      },
      query: effectiveOn === undefined ? {} : { effective_on: effectiveOn },
    })
    if (Number(response.status) !== 200) {
      throw new Error(`public profile read: ${response.status}`)
    }
    return resourcesSchema.parse(await response.json())
  }
  const publicWrite = (resource: z.infer<typeof resourceSchema>, expected: number, key: string) =>
    client.company.profile.$post({
      header: {
        "x-company-organization-id": resource.organizationId,
        "if-match": String(expected),
        "idempotency-key": key,
      },
      json: { reason: "Confirmed public profile", resources: [resource] },
    })
  const baseline = () =>
    database
      .prepare(
        `SELECT name, representative_name FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
      )
      .first<{ name: string; representative_name: string }>()
  const state = () =>
    database
      .prepare(
        `SELECT revision, (SELECT count(*) FROM company_resource_revisions WHERE resource_type = 'company-profile') AS profiles, (SELECT count(*) FROM company_profile_change_receipts) AS receipts FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}'`,
      )
      .first<{ revision: number; profiles: number; receipts: number }>()
  return {
    database,
    clock,
    actor,
    client,
    read,
    input,
    write,
    publicRead,
    publicWrite,
    baseline,
    state,
    defaults,
    request,
  }
}

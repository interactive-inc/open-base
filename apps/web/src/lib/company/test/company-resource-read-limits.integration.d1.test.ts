import { readSchemaSql } from "@open-base/core/lib/database/schema.test-support"
import { expect, test } from "vitest"
import { Hono } from "hono"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { ResourceRevisionInput } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { GET as PEOPLE_GET } from "@/routes/company.people"
import { GET as DEFINITIONS_GET } from "@/routes/company.definitions"
import { CompanyHTTPException } from "@/lib/company/errors"
import type { CompanyHttpEnvironment } from "@/lib/company/request-environment/company-request-environment"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

const schema = readSchemaSql("system-core.sql") + "\n" + readSchemaSql("company.sql")
const organizationId: string = COMPANY_DEFAULT_ORGANIZATION_ID
const day = CalendarDateValue.restore("2026-01-01")

/** HTTP の100件契約を実DBと同じパラメータ上限で検査する。 */
async function fixture(type: "person" | "grade") {
  const database = await createLocalD1Database({ schema })
  const repository = new RevisionFixture({ database })
  const resources: ResourceRevisionInput[] = Array.from(
    { length: 100 },
    (_, index): ResourceRevisionInput => ({
      organizationId,
      type,
      id: `${type}:${String(index).padStart(3, "0")}`,
      revision: 1,
      state: "active",
      effectiveFrom: day,
      effectiveTo: null,
      attributes:
        type === "person"
          ? { officialName: `Person ${index}` }
          : { code: `GRADE_${index}`, officialName: `Grade ${index}` },
    }),
  )
  for (const [revision, records] of [
    [0, resources],
    [1, [{ ...resources[0], id: `${type}:excluded` }]],
  ] as const) {
    const command = CompanyChangeValue.create({
      resources: records,
      expectedRevision: revision,
      commandId: `read-limits:${revision}`,
      actorAccountId: "5b3d7ccc-33e7-4afb-935e-d89535c31674",
      reason: "Register confirmed records",
      recordedAt: 1,
    })
    if (command instanceof Error) {
      throw command
    }
    expect(await repository.write(command)).toMatchObject({ kind: "applied" })
  }
  const prepare = database.prepare.bind(database)
  const bindCounts: number[] = []
  database.prepare = (query) => {
    const statement = prepare(query)
    const bind = statement.bind.bind(statement)
    statement.bind = (...values: unknown[]) => {
      bindCounts.push(values.length)
      if (values.length > 100) {
        throw new Error("D1 bind limit exceeded")
      }
      return bind(...values)
    }
    return statement
  }
  const app = new Hono<CompanyHttpEnvironment>()
  app.use("*", async (c, next) => {
    c.set(
      "companyActor",
      CompanyActorValue.restore({
        accountId: "1227c813-1159-4405-9f5b-5e54df944b9a",
        employeeId: null,
        organizationIds: [organizationId],
        capabilities: ["company:read"],
        permissions: ["employee:read"],
      }),
    )
    await next()
  })
  app.onError((error, c) => {
    if (!(error instanceof CompanyHTTPException)) {
      throw error
    }
    return c.json({ code: error.code }, error.status)
  })
  app.get("/company/people", ...PEOPLE_GET).get("/company/definitions", ...DEFINITIONS_GET)
  const request = (
    ids: string[],
    effectiveOn: string | null,
    company = organizationId,
    revision?: string,
  ) => {
    const query = new URLSearchParams(ids.map((id): [string, string] => ["id", id]))
    if (effectiveOn !== null) {
      query.set("effective_on", effectiveOn)
    }
    if (revision !== undefined) {
      query.set("organization_revision", revision)
    }
    return app.request(
      `/company/${type === "person" ? "people" : "definitions"}?${query.toString()}`,
      {
        headers: { "x-company-organization-id": company },
      },
      { DB: database },
    )
  }
  return { request, resources, bindCounts }
}

test.each(["person", "grade"] as const)(
  "%sを100件指定したHTTP照会は日付指定と併用できる",
  async (type) => {
    const f = await fixture(type)
    const ids = f.resources.map((resource) => resource.id)
    for (const date of [null, day]) {
      const response = await f.request(ids, date)
      expect(response.status).toBe(200)
      expect(response.headers.get("etag")).toBe('"2"')
      const body: unknown = await response.json()
      expect(body).toEqual({
        organizationId,
        organizationRevision: 2,
        resources: f.resources,
      })
    }
    expect(Math.max(...f.bindCounts)).toBeLessThanOrEqual(7)
    expect((await f.request([...ids, `${type}:excluded`], day)).status).toBe(400)
    expect((await f.request([...ids.slice(1), ids[1]], day)).status).toBe(400)
    expect((await f.request(ids, day, "01900060-0000-7000-8000-12268fccf2cc")).status).toBe(403)
  },
)

test("公開定義APIで会社版を固定し、未知の版と不正な版を最新版へ置換しない", async () => {
  const f = await fixture("grade")
  const ids = [f.resources[0].id, "grade:excluded"]
  for (const date of [null, day]) {
    const historical = await f.request(ids, date, organizationId, "1")
    expect(historical.status).toBe(200)
    expect(historical.headers.get("etag")).toBe('"1"')
    const historicalBody: unknown = await historical.json()
    expect(historicalBody).toEqual({
      organizationId,
      organizationRevision: 1,
      resources: [f.resources[0]],
    })
    const current = await f.request(ids, date, organizationId, "2")
    expect(current.status).toBe(200)
    const currentBody: unknown = await current.json()
    expect(currentBody).toMatchObject({
      organizationRevision: 2,
      resources: [{ id: f.resources[0].id }, { id: "grade:excluded" }],
    })
  }
  for (const revision of ["", "-1", "0.5", "3", "NaN", "1e0", "9007199254740992"]) {
    expect((await f.request(ids, day, organizationId, revision)).status).toBe(400)
  }
  expect((await f.request(ids, day, "01900060-0000-7000-8000-12268fccf2cc", "1")).status).toBe(403)
})

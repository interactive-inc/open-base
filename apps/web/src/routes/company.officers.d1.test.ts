import { setCompanyExecution } from "@tests/company/company-execution.test-support"
import { describe, expect, test } from "vitest"
import { Hono } from "hono"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { CompanyPermissionKey } from "@open-base/core/company/workforce/permissions"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { CompanyHTTPException } from "@/api/http/company/errors"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import { ReadCompanyOfficers } from "@open-base/core/company/officer/interface/queries/read-company-officers"
import { createContext } from "@open-base/core/lib/database/create-context"
import { GET, POST } from "@/routes/company.officers"
import { POST as POST_PEOPLE } from "@/routes/company.people"
import { employedApiFixture } from "@tests/employed-api"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const organizationId = CompanyOrganizationIdValue.DEFAULT
const accountId = "5b3d7ccc-33e7-4afb-935e-d89535c31674"
type Json = Record<string, unknown>

function actorWith(
  permissions: ReadonlyArray<CompanyPermissionKey> = ["officer:write"],
  organizationIds: ReadonlyArray<string> = [organizationId],
) {
  return CompanyActorValue.restore({
    accountId,
    employeeId: null,
    organizationIds,
    capabilities: ["company:read", "company:write"],
    permissions,
  })
}

function person(id: string): CompanyResourceDraft {
  return {
    organizationId,
    type: "person",
    id,
    revision: 1,
    state: "active",
    effectiveFrom: CalendarDateValue.restore("2020-01-01"),
    effectiveTo: null,
    attributes: { officialName: "Example Outside Person" },
  }
}

function officer(overrides: Json = {}, attributes: Json = {}) {
  return {
    organizationId,
    type: "officer",
    id: "officer:outside-director",
    revision: 1,
    state: "active",
    effectiveFrom: "2026-06-26",
    effectiveTo: null,
    ...overrides,
    attributes: {
      kind: "director",
      holderType: "person",
      personId: "person:outside",
      employeeId: null,
      corporateName: null,
      corporateNumber: null,
      outside: true,
      appointedOn: "2026-06-26",
      appointmentResolutionId: "resolution:agm-2026",
      scheduledEndOn: "2028-06-30",
      endedOn: null,
      endReason: null,
      endResolutionId: null,
      ...attributes,
    },
  }
}

async function setup() {
  const database = await createLocalD1Database()
  const revision = async () =>
    (await database
      .prepare("SELECT revision FROM company_organizations WHERE id = ?")
      .bind(organizationId)
      .first<number>("revision")) ?? 0
  const change = CompanyChangeValue.create({
    commandId: "command:seed-people",
    expectedRevision: await revision(),
    actorAccountId: accountId,
    reason: "Register people",
    recordedAt: Date.parse("2026-06-01T00:00:00Z"),
    resources: [person("person:outside"), person("person:auditor")],
  })
  if (change instanceof Error) {
    throw change
  }
  const seeded = await new RevisionFixture({ database }).write(change)
  if (seeded.kind !== "applied") {
    throw new Error(`seed failed: ${seeded.kind}`)
  }
  const appFor = (actor: CompanyActorValue) =>
    new Hono<CompanyHttpEnvironment>()
      .use("*", async (context, next) => {
        setCompanyExecution(context, database, () => new Date("2026-12-20T00:00:00Z"))
        context.set("companyActor", actor)
        await next()
      })
      .onError((error, context) => {
        if (!(error instanceof CompanyHTTPException)) {
          throw error
        }
        return context.json({ code: error.code }, error.status)
      })
      .get("/company/officers", ...GET)
      .post("/company/officers", ...POST)
      .post("/company/people", ...POST_PEOPLE)
  const send = async (
    body: Json,
    options: { actor?: CompanyActorValue; key?: string; ifMatch?: number; path?: string } = {},
  ) => {
    const response = await appFor(options.actor ?? actorWith()).request(
      options.path ?? "/company/officers",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-company-organization-id": organizationId,
          "if-match": `"${options.ifMatch ?? (await revision())}"`,
          "idempotency-key": options.key ?? crypto.randomUUID(),
        },
        body: JSON.stringify(body),
      },
      { DB: database, COMPANY_TIME_ZONE: "UTC" },
    )
    return { status: response.status, body: (await response.json()) as Json }
  }
  const list = async (query: string, actor = actorWith([])) => {
    const response = await appFor(actor).request(
      `/company/officers?${query}`,
      { headers: { "x-company-organization-id": organizationId } },
      { DB: database, COMPANY_TIME_ZONE: "UTC" },
    )
    return {
      status: response.status,
      body: (await response.json()) as { resources?: Array<{ id: string; revision: number }> },
    }
  }
  const count = async () =>
    (await database
      .prepare(
        "SELECT count(*) AS count FROM company_resource_revisions WHERE resource_type = 'officer'",
      )
      .first<number>("count")) ?? 0
  return { database, revision, send, list, count }
}

describe("/company/officers", () => {
  test("keeps the day the term was checked against the registry only on the version that was checked", async () => {
    const f = await setup()
    const checked = officer({}, { registryCheckedOn: "2026-07-10" })
    expect((await f.send({ reason: "Checked the registry", resources: [checked] })).status).toBe(
      201,
    )
    expect((await f.list("")).body.resources).toMatchObject([
      { attributes: { registryCheckedOn: "2026-07-10" } },
    ])
    const officers = await new ReadCompanyOfficers(
      createContext(f.database, () => new Date("2026-12-20T00:00:00Z")),
    ).execute({ organizationId, effectiveOn: CalendarDateValue.restore("2026-08-01") })
    expect(officers instanceof Error ? officers : [...officers.values()]).toMatchObject([
      { registry_checked_on: "2026-07-10" },
    ])
    expect(
      (
        await f.send({
          reason: "Invalid day",
          resources: [officer({ id: "officer:other" }, { registryCheckedOn: "soon" })],
        })
      ).status,
    ).toBe(400)
  })

  test("registers an outside director who is not an employee and replays the same key", async () => {
    const f = await setup()
    const before = await f.revision()
    const body = { reason: "Appointed at the general meeting", resources: [officer()] }
    const created = await f.send(body, { key: "officer-key-1", ifMatch: before })
    expect(created).toMatchObject({ status: 201, body: { replayed: false } })
    const replayed = await f.send(body, { key: "officer-key-1", ifMatch: before })
    expect(replayed).toMatchObject({
      status: 200,
      body: { replayed: true, organizationRevision: created.body.organizationRevision },
    })
    const different = await f.send(
      { ...body, reason: "Another request" },
      { key: "officer-key-1", ifMatch: before },
    )
    expect(different.status).toBe(409)
    expect(await f.count()).toBe(1)

    const listed = await f.list("effective_on=2026-06-26&kind=director")
    expect(listed.status).toBe(200)
    expect(listed.body.resources?.map((resource) => resource.id)).toEqual([
      "officer:outside-director",
    ])
    expect((await f.list("effective_on=2026-06-25")).body.resources).toEqual([])
    expect((await f.list("scheduled_end_by=2028-06-29")).body.resources).toEqual([])
    expect((await f.list("kind=director&scheduled_end_by=2028-06-30")).body.resources).toHaveLength(
      1,
    )
    expect((await f.list("scheduled_end_by=2028-06-31")).status).toBe(400)
  })

  test("refuses writers without the officer permission and other organizations", async () => {
    const f = await setup()
    const body = { reason: "Appointed", resources: [officer()] }
    expect((await f.send(body, { actor: actorWith(["org:write", "employee:write"]) })).status).toBe(
      403,
    )
    expect(
      (
        await f.send(body, {
          actor: actorWith(["officer:write"], ["01900060-0000-7000-8000-12268fccf2cc"]),
        })
      ).status,
    ).toBe(403)
    expect(await f.count()).toBe(0)
    const reader = CompanyActorValue.restore({
      accountId,
      employeeId: null,
      organizationIds: [organizationId],
      capabilities: [],
    })
    expect((await f.list("", reader)).status).toBe(403)
  })

  test("returns a conflict for a stale organization revision and accepts the retry", async () => {
    const f = await setup()
    const stale = (await f.revision()) - 1
    const body = { reason: "Appointed", resources: [officer()] }
    expect((await f.send(body, { ifMatch: stale, key: "retry-key" })).status).toBe(409)
    expect(await f.count()).toBe(0)
    expect((await f.send(body, { key: "retry-key" })).status).toBe(201)
  })

  test("records the end, refuses reopening it, and corrects it with evidence", async () => {
    const f = await setup()
    expect((await f.send({ reason: "Appointed", resources: [officer()] })).status).toBe(201)
    const ended = officer(
      { revision: 2, effectiveTo: "2027-04-01" },
      { endedOn: "2027-03-31", endReason: "resigned" },
    )
    expect((await f.send({ reason: "Resigned", resources: [ended] })).status).toBe(201)
    expect((await f.list("scheduled_end_by=2028-06-30")).body.resources).toEqual([])
    expect((await f.list("effective_on=2027-03-31")).body.resources).toHaveLength(1)
    expect((await f.list("effective_on=2027-04-01")).body.resources).toEqual([])

    const reopened = officer({ revision: 3 })
    expect((await f.send({ reason: "Reopen", resources: [reopened] })).status).toBe(422)

    const corrected = officer(
      { revision: 3, effectiveTo: "2027-03-31" },
      { endedOn: "2027-03-30", endReason: "resigned" },
    )
    const corrections = [{ type: "officer", id: corrected.id, revision: 3, correctsRevision: 2 }]
    expect(
      (await f.send({ reason: "Wrong date", resources: [corrected], corrections })).status,
    ).toBe(400)
    const accepted = await f.send({
      reason: "Wrong date",
      resources: [corrected],
      corrections,
      evidenceReferences: [
        { context: "governance", kind: "resignation-letter", id: "letter-1", version: "1" },
      ],
    })
    expect(accepted.status).toBe(201)
    const row = await f.database
      .prepare(
        "SELECT corrects_revision, actor_account_id FROM company_resource_revisions WHERE resource_type = 'officer' AND revision = 3",
      )
      .first<{ corrects_revision: number; actor_account_id: string }>()
    expect(row).toEqual({ corrects_revision: 2, actor_account_id: accountId })
    expect((await f.list("effective_on=2027-03-30")).body.resources).toHaveLength(1)
    expect((await f.list("effective_on=2027-03-31")).body.resources).toEqual([])
  })

  test("keeps the kind and the person fixed and refuses unknown people", async () => {
    const f = await setup()
    expect(
      (
        await f.send({
          reason: "Appointed",
          resources: [officer({}, { personId: "person:missing" })],
        })
      ).status,
    ).toBe(422)
    expect((await f.send({ reason: "Appointed", resources: [officer()] })).status).toBe(201)
    expect(
      (
        await f.send({
          reason: "Change kind",
          resources: [officer({ revision: 2 }, { kind: "auditor" })],
        })
      ).status,
    ).toBe(422)
    expect(
      (
        await f.send({
          reason: "Change person",
          resources: [officer({ revision: 2 }, { personId: "person:auditor" })],
        })
      ).status,
    ).toBe(422)
    expect(await f.count()).toBe(1)
  })

  test("refuses to void a person while a term points at them", async () => {
    const f = await setup()
    expect((await f.send({ reason: "Appointed", resources: [officer()] })).status).toBe(201)
    const voided = { ...person("person:outside"), revision: 2, state: "void" }
    const remove = () =>
      f.send(
        { reason: "Remove", resources: [voided] },
        { path: "/company/people", actor: actorWith(["employee:write"]) },
      )
    expect((await remove()).status).toBe(422)
    const term = officer({ revision: 2, state: "void" })
    expect((await f.send({ reason: "Registered by mistake", resources: [term] })).status).toBe(201)
    expect((await remove()).status).toBe(201)
  })

  test("lets resolution read outside officers and an audit corporation on a date", async () => {
    const f = await setup()
    const auditCorporation = officer(
      { id: "officer:accounting-auditor" },
      {
        kind: "accounting-auditor",
        holderType: "corporation",
        personId: null,
        corporateName: "Example Audit Corporation",
        corporateNumber: "9999999999990",
        outside: false,
      },
    )
    const auditor = officer(
      { id: "officer:outside-auditor" },
      { kind: "auditor", personId: "person:auditor" },
    )
    expect(
      (await f.send({ reason: "Appointed", resources: [officer(), auditor, auditCorporation] }))
        .status,
    ).toBe(201)
    const directory = new ReadCompanyOfficers(createContext(f.database))
    const officers = await directory.execute({
      organizationId,
      kinds: ["director", "auditor", "accounting-auditor"],
      effectiveOn: CalendarDateValue.restore("2026-07-01"),
    })
    if (officers instanceof Error) {
      throw officers
    }
    expect(
      [...officers.values()].map((item) => [item.kind, item.holder_type, item.outside]),
    ).toEqual(
      expect.arrayContaining([
        ["director", "person", true],
        ["auditor", "person", true],
        ["accounting-auditor", "corporation", false],
      ]),
    )
    expect(officers.get("officer:outside-auditor")).toMatchObject({
      person_id: "person:auditor",
      employee_id: null,
      officer_revision: 1,
    })
    const byId = await directory.execute({
      organizationId,
      officerIds: ["officer:outside-director"],
      effectiveOn: CalendarDateValue.restore("2026-06-25"),
    })
    expect(byId instanceof Error ? byId : byId.size).toBe(0)
  })
})

describe("/company/officers through the API root", () => {
  test("maps officer:manage to the officer writer and links an employee of the same person", async () => {
    const api = await employedApiFixture("/", "", ["employee:read", "officer:manage"])
    const employee = await api.db
      .prepare(
        "SELECT resource_id, json_extract(attributes_json, '$.personId') AS person_id FROM company_resource_heads WHERE resource_type = 'employee' AND state = 'active' ORDER BY resource_id LIMIT 1",
      )
      .first<{ resource_id: string; person_id: string }>()
    if (employee === null) {
      throw new Error("employee fixture is missing")
    }
    const revision = await api.db
      .prepare("SELECT revision FROM company_organizations WHERE id = ?")
      .bind(organizationId)
      .first<number>("revision")
    const headers = {
      "x-company-organization-id": organizationId,
      "if-match": `"${revision}"`,
    }
    const body = {
      reason: "Appointed",
      resources: [
        officer(
          { id: "officer:inside-director" },
          { outside: false, personId: employee.person_id, employeeId: employee.resource_id },
        ),
      ],
    }
    const created = await api.call(
      "company/officers",
      body,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      headers,
    )
    expect(created.status).toBe(201)

    const denied = await employedApiFixture("/", "", ["employee:read", "org:manage"])
    const refused = await denied.call(
      "company/officers",
      {
        ...body,
        resources: [
          officer({ id: "officer:other" }, { outside: false, personId: employee.person_id }),
        ],
      },
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { ...headers, "if-match": `"${revision}"` },
    )
    expect(refused.status).toBe(403)
  })
})

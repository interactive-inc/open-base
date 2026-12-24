import { COMPANY_PERMISSION_KEYS } from "@open-base/core/company/workforce/permissions"
import { Hono } from "hono"
import { z } from "zod"
import { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { CompanyHttpEnvironment } from "@/api/http/company/company-request-environment"
import { CompanyHTTPException } from "@/api/http/company/errors"
import { POST as POST_DEFINITIONS } from "@/routes/company.definitions"
import { POST as POST_START_CORRECTIONS } from "@/routes/company.employment-start-corrections"
import { POST as POST_CHANGES } from "@/routes/company.organization-changes"
import { GET as GET_SNAPSHOTS } from "@/routes/company.organization-snapshots"
import { setCompanyExecution } from "@tests/company/company-execution.test-support"
import { createUnregisteredCompanyDatabase } from "@tests/company/create-unregistered-company-database.test-support"
import { testDerivedId } from "@tests/system/system-test-id.test-support"

type Resource = Readonly<{
  organizationId: string
  type: ResourceRevisionValue["type"]
  id: string
  revision: number
  state: "active" | "void"
  effectiveFrom: string
  effectiveTo: string | null
  attributes: Readonly<Record<string, unknown>>
}>

const organizationId = CompanyOrganizationIdValue.DEFAULT
const organizationUnitId = testDerivedId("organization-unit", "root")
const evidenceReferences = [{ context: "system", kind: "document", id: "original", version: "1" }]
const env = { COMPANY_TIME_ZONE: "Asia/Tokyo" }

const actor = CompanyActorValue.restore({
  accountId: testDerivedId("account", "administrator"),
  employeeId: testDerivedId("employee", "administrator"),
  organizationIds: [organizationId],
  capabilities: ["company:read", "company:write"],
  permissions: COMPANY_PERMISSION_KEYS,
})

/** 版1の資源を作る。発効日を省くと2025年の初日、終了日を省くと期限なしにする。 */
function record(
  type: Resource["type"],
  id: string,
  attributes: Resource["attributes"],
  overrides: Partial<Resource> = {},
): Resource {
  return {
    organizationId,
    type,
    id,
    revision: 1,
    state: "active",
    effectiveFrom: "2025-01-01",
    effectiveTo: null,
    attributes,
    ...overrides,
  }
}

/** 人、従業員、雇用を、同じ開始日で一人分作る。 */
function member(name: string, startsOn = "2025-01-01") {
  const employeeId = testDerivedId("employee", name)
  const employmentId = testDerivedId("employment", name)
  const start = { effectiveFrom: startsOn }

  return {
    employeeId,
    employmentId,
    resources: [
      record("person", `person:${name}`, { officialName: name }, start),
      record("employee", employeeId, { personId: `person:${name}` }, start),
      record(
        "employment",
        employmentId,
        { employeeId, status: "ACTIVE", employmentType: "FULL_TIME" },
        start,
      ),
    ],
  }
}

/** 役職と合議体を一つずつ持つ会社を作り、組織の変更、雇用の開始日の訂正、時点の一覧をAPIで行う。 */
export async function createCompanyAppointmentTestContext() {
  const database = await createUnregisteredCompanyDatabase()

  const app = new Hono<CompanyHttpEnvironment>()
    .use("*", async (c, next) => {
      setCompanyExecution(c, database, () => new Date("2026-09-07T03:00:00.000Z"))
      c.set("companyActor", actor)
      await next()
    })
    .onError((error, c) => {
      if (!(error instanceof CompanyHTTPException)) {
        throw error
      }

      return c.json({ code: error.code }, error.status)
    })
    .post("/changes", ...POST_CHANGES)
    .post("/definitions", ...POST_DEFINITIONS)
    .post("/start-corrections", ...POST_START_CORRECTIONS)
    .get("/snapshots", ...GET_SNAPSHOTS)

  const companyRevision = async () =>
    (await database
      .prepare("SELECT revision FROM company_organizations WHERE id = ?")
      .bind(organizationId)
      .first<number>("revision")) ?? 0

  const post = async (path: string, body: Readonly<Record<string, unknown>>) => {
    const response = await app.request(
      path,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-company-organization-id": organizationId,
          "idempotency-key": crypto.randomUUID(),
          "if-match": String(await companyRevision()),
        },
        body: JSON.stringify({ reason: "Confirm company records", ...body }),
      },
      { ...env, DB: database },
    )

    const result = z.object({ code: z.string().optional() }).parse(await response.json())

    return { status: response.status, code: result.code ?? null }
  }

  /** 組織の変更を保存する。訂正を渡すと根拠を添える。 */
  const write = (
    resources: ReadonlyArray<Resource>,
    corrections: ReadonlyArray<CompanyResourceCorrection> = [],
  ) =>
    post("/changes", {
      resources,
      ...(corrections.length === 0 ? {} : { corrections, evidenceReferences }),
    })

  const define = (resources: ReadonlyArray<Resource>) => post("/definitions", { resources })

  const correctStart = (employmentId: string, correctsRevision: number, startsOn: string) =>
    post("/start-corrections", { employmentId, correctsRevision, startsOn, evidenceReferences })

  /** ある日に有効な、指定した種別の記録の識別子を並べる。 */
  const read = async (type: Resource["type"], asOf: string) => {
    const response = await app.request(
      `/snapshots?as_of=${asOf}`,
      { headers: { "x-company-organization-id": organizationId } },
      { ...env, DB: database },
    )

    return z
      .object({ resources: z.array(z.object({ type: z.string(), id: z.string() })) })
      .parse(await response.json())
      .resources.filter((resource) => resource.type === type)
      .map((resource) => resource.id)
      .toSorted()
  }

  const applied = async (result: ReturnType<typeof post>) => {
    const saved = await result

    if (saved.status !== 201) {
      throw new Error(`company setup failed: ${saved.code}`)
    }
  }

  const first = member("first")
  const second = member("second")

  await applied(
    write([
      record("organization-unit", testDerivedId("organization-unit-period", "root"), {
        organizationUnitId,
        code: "ROOT",
        officialName: "Example Company",
        kind: "COMPANY",
        parentOrganizationUnitId: null,
      }),
      ...first.resources,
      ...second.resources,
    ]),
  )

  await applied(
    define([
      record("position", "position:lead", { code: "LEAD", officialName: "Lead" }),
      record("organizational-office", "office:lead", {
        code: "LEAD",
        officialName: "Lead",
        positionId: "position:lead",
        organizationUnitId,
      }),
      record("collective-body", "body:board", {
        code: "BOARD",
        officialName: "Board",
        quorumType: "count",
        quorumValue: 1,
        decisionRule: "majority",
      }),
    ]),
  )

  /** 役職への就任。 */
  const office = (
    id: string,
    holder: Pick<ReturnType<typeof member>, "employeeId" | "employmentId">,
    overrides: Partial<Resource> = {},
  ) =>
    record(
      "office-assignment",
      id,
      {
        employeeId: holder.employeeId,
        employmentId: holder.employmentId,
        organizationalOfficeId: "office:lead",
      },
      overrides,
    )

  /** 合議体の構成員。 */
  const seat = (
    id: string,
    holder: Pick<ReturnType<typeof member>, "employeeId">,
    overrides: Partial<Resource> = {},
  ) =>
    record(
      "collective-body-membership",
      id,
      {
        collectiveBodyId: "body:board",
        employeeId: holder.employeeId,
        role: "member",
        voting: true,
      },
      overrides,
    )

  return {
    database,
    organizationId,
    organizationUnitId,
    first,
    second,
    record,
    member,
    office,
    seat,
    write,
    define,
    correctStart,
    read,
    companyRevision,
    applied,
  }
}

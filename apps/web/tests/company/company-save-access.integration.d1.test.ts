import { afterEach, describe, expect, test, vi } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { OrganizationProfileChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization-profile-change.repository"
import { OrganizationWorkforceChangeRepository } from "@open-base/core/company/organization/infrastructure/repositories/organization-workforce-change.repository"
import { CompanyRevisionRepository } from "@open-base/core/company/revision/infrastructure/repositories/company-revision.repository"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { captureMethod } from "@tests/capture-method"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { employedApiFixture } from "@tests/employed-api"

const organizationId = CompanyOrganizationIdValue.DEFAULT
const personId = "0190005f-0000-7000-8000-000000001000"
const employeeId = "0190005f-0000-7000-8000-000000002000"
const base = {
  organizationId,
  revision: 1,
  state: "active",
  effectiveFrom: CalendarDateValue.restore("2020-01-01"),
  effectiveTo: null,
} as const

async function setup() {
  const api = await employedApiFixture("/", "", [
    "employee:read",
    "employee:update",
    "employee:lifecycle:apply",
    "org:manage",
  ])
  await api.db
    .prepare(
      "UPDATE company_organizations SET name = 'Example', representative_name = 'Example' WHERE id = ?",
    )
    .bind(organizationId)
    .run()
  await publishCompanyRoot(api.db, {
    actorAccountId: api.fixture.creator.accountId,
    recordedAt: api.fixture.at.getTime(),
  })
  await api.fixture.write([
    { ...base, type: "person", id: personId, attributes: { officialName: "Example" } },
    {
      ...base,
      type: "employee",
      id: employeeId,
      attributes: { personId, employeeCode: "W001" },
    },
  ])
  const revision = () =>
    api.db
      .prepare("SELECT revision FROM company_organizations WHERE id = ?")
      .bind(organizationId)
      .first<number>("revision")
  const read = async (path: string) => (await api.call(path)).json<Record<string, unknown>>()
  const put = (path: string, body: unknown) =>
    api.call(path, body, undefined, undefined, undefined, undefined, undefined, {}, "PUT")
  const rows = (table: string) =>
    api.db.prepare(`SELECT count(*) AS total FROM ${table}`).first<number>("total")
  /** 保存が書く表の件数と会社の版。断られた保存の前後で同じになる。 */
  const written = async () => ({
    revision: await revision(),
    resources: await rows("company_resource_revisions"),
    receipts: await rows("company_command_receipts"),
    units: await rows("company_organization_unit_period_versions"),
    audits: await rows("system_audit_events"),
  })
  return { ...api, revision, read, put, written }
}

type Fixture = Awaited<ReturnType<typeof setup>>

/** 会社へ書く入口、保存の入口になるRepositoryの操作、監査に残る行。 */
const saves = {
  人物の記録: {
    send: async (f: Fixture) => {
      const body = {
        reason: "Confirmed change",
        resources: [
          { ...base, type: "person", id: personId, revision: 2, attributes: { officialName: "A" } },
        ],
      }
      return f.call("company/people", body, undefined, undefined, undefined, undefined, undefined, {
        "x-company-organization-id": organizationId,
        "if-match": String(await f.revision()),
      })
    },
    intercept: (before: () => Promise<unknown>) => {
      const save = captureMethod(CompanyRevisionRepository.prototype, "save")
      vi.spyOn(CompanyRevisionRepository.prototype, "save").mockImplementationOnce(async function (
        this: CompanyRevisionRepository,
        ...args
      ) {
        await before()
        return save(this, ...args)
      })
    },
    audit: {
      action: "company.record.saved",
      target_type: "company",
      target_id: organizationId,
      metadata: { resourceTypes: ["person"], resourceCount: 1, commandId: expect.any(String) },
    },
  },
  従業員の氏名: {
    send: async (f: Fixture) => {
      const path = "company/employee-directory/W001"
      const { profile } = await f.read(path)
      return f.put(path, { name: "Changed", profile, reason: "Confirmed change" })
    },
    intercept: (before: () => Promise<unknown>) => saves.人物の記録.intercept(before),
    audit: {
      action: "company.record.saved",
      target_type: "company",
      target_id: organizationId,
      metadata: { resourceTypes: ["person"], resourceCount: 1, commandId: expect.any(String) },
    },
  },
  会社のプロフィール: {
    send: async (f: Fixture) => {
      const path = "company/organization-profile"
      const { version } = await f.read(path)
      return f.put(path, {
        name: "Changed",
        representativeName: "Changed",
        locale: "ja-JP",
        timeZone: "Asia/Tokyo",
        fiscalYearStartMonth: 4,
        version,
        reason: "Confirmed change",
      })
    },
    intercept: (before: () => Promise<unknown>) => {
      const change = captureMethod(OrganizationProfileChangeRepository.prototype, "change")
      vi.spyOn(OrganizationProfileChangeRepository.prototype, "change").mockImplementationOnce(
        async function (this: OrganizationProfileChangeRepository, ...args) {
          await before()
          return change(this, ...args)
        },
      )
    },
    audit: {
      action: "company.record.saved",
      target_type: "company",
      target_id: organizationId,
      metadata: {
        resourceTypes: ["company-profile"],
        resourceCount: 1,
        commandId: expect.any(String),
      },
    },
  },
  組織単位: {
    send: (f: Fixture) => f.call("company/organization-units", { code: "TEAM", name: "Team" }),
    intercept: (before: () => Promise<unknown>) => {
      const append = captureMethod(OrganizationWorkforceChangeRepository.prototype, "append")
      vi.spyOn(OrganizationWorkforceChangeRepository.prototype, "append").mockImplementationOnce(
        async function (this: OrganizationWorkforceChangeRepository, ...args) {
          await before()
          return append(this, ...args)
        },
      )
    },
    audit: {
      action: "organization_unit.record.saved",
      target_type: "organization_unit",
      target_id: expect.any(String),
      metadata: { operationId: expect.any(String) },
    },
  },
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe.each(Object.entries(saves))("%sの保存", (_name, save) => {
  test("変更と同じバッチで、書いた人と対象を監査に残す", async () => {
    const f = await setup()
    const before = await f.written()
    const response = await save.send(f)
    expect(response.status, await response.clone().text()).toBeLessThan(300)
    expect((await f.written()).audits).toBe((before.audits ?? 0) + 1)

    const row = await f.db
      .prepare(
        `SELECT actor_account_id, action, target_type, target_id, outcome, authorization_json, metadata_json
         FROM system_audit_events ORDER BY rowid DESC LIMIT 1`,
      )
      .first<Record<string, string>>()
    expect(row).toMatchObject({
      action: save.audit.action,
      target_type: save.audit.target_type,
      target_id: save.audit.target_id,
      actor_account_id: f.person.accountId,
      outcome: "succeeded",
    })
    expect(JSON.parse(row?.metadata_json ?? "")).toMatchObject({
      actorEmployeeId: f.person.employeeId,
      requestId: expect.any(String),
      revision: expect.any(Number),
      ...save.audit.metadata,
    })
    expect(JSON.parse(row?.authorization_json ?? "")).toMatchObject({
      permissions: expect.arrayContaining(["employee:write:basic"]),
    })
  })

  test("確かめた後に権限を外された人の保存は、何も残さずに403で断る", async () => {
    const f = await setup()
    const before = await f.written()
    save.intercept(() =>
      f.db.prepare("DELETE FROM system_iam_role_permissions WHERE role_id = ?").bind(f.role).run(),
    )
    const response = await save.send(f)
    expect({ status: response.status, body: await response.json() }).toMatchObject({
      status: 403,
      body: { code: "company_access_denied" },
    })
    expect(await f.written()).toEqual(before)
  })

  test("監査を書けなければ、変更も残さない", async () => {
    const f = await setup()
    const before = await f.written()
    const refused = f.db.prepare("INSERT INTO system_audit_events (event_id) VALUES (NULL)")
    vi.spyOn(SystemAuditWriter.prototype, "prepareAppend").mockReturnValue([refused, refused])
    expect((await save.send(f)).status).toBeGreaterThanOrEqual(500)
    expect(await f.written()).toEqual(before)
  })
})

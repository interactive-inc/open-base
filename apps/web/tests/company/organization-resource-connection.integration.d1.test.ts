import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { describe, expect, vi, test } from "vitest"
import { hc } from "hono/client"
import { z } from "zod"
import {
  createUnpublishedEmployeeFixture,
  type UnpublishedEmployeeRoutes,
} from "@tests/company/unpublished-employee.test-support"
import { CompanyOrganizationResourceProjectionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-organization-resource-projection.adapter"
import { CompanyOrganizationResourceJournalAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-organization-resource-journal.adapter"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"

const resourceSchema = z.object({
  organizationId: z.string(),
  type: z.literal("organization-unit"),
  id: z.string(),
  revision: z.number(),
  state: z.enum(["active", "void"]),
  effectiveFrom: z.string(),
  effectiveTo: z.string().nullable(),
  attributes: z.object({
    organizationUnitId: z.string(),
    code: z.string(),
    officialName: z.string(),
    kind: z.enum(["COMPANY", "DIVISION", "DEPARTMENT", "TEAM", "OTHER"]),
    parentOrganizationUnitId: z.string().nullable(),
  }),
})
type Resource = z.infer<typeof resourceSchema>
const snapshotSchema = z.object({
  organizationRevision: z.number(),
  resources: z.array(resourceSchema),
})

/** 既存の組織APIは冪等キーを操作IDに使うため、テストの名前付きキーを同じ UUID へ写す。 */
const operationKey = (key: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u.test(key)
    ? key
    : CompanyIdValue.derive("test-operation", key)

async function fixture() {
  const base = await createUnpublishedEmployeeFixture()
  await base.publish()
  const fetcher: typeof fetch = async (
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ) => base.app.request(input, init, { ...base.environment, NOW: base.clock.now.toISOString() })
  const client = hc<UnpublishedEmployeeRoutes>("http://localhost", { fetch: fetcher }).company
  const connect = () =>
    publishCompanyRoot(base.database, {
      actorAccountId: base.actor.accountId,
      recordedAt: base.clock.now.getTime(),
    })
  const create = (code: string, key = `create:${code}`) =>
    client["organization-units"].$post({
      header: { "idempotency-key": operationKey(key) },
      json: { code, name: code, parent_code: null },
    })
  const observe = async (code: string) => {
    const response = await client["organization-units"][":code"].$get({ param: { code } })
    expect(Number(response.status)).toBe(200)
    const body = z
      .object({ organization_revision: z.number(), as_of: z.string() })
      .parse(await response.json())
    return {
      expected_organization_revision: body.organization_revision,
      expected_as_of: body.as_of,
    }
  }
  const rename = async (code: string, name: string, key: string = crypto.randomUUID()) =>
    client["organization-units"][":code"].$put({
      header: { "idempotency-key": operationKey(key) },
      param: { code },
      json: { name, parent_code: null, ...(await observe(code)) },
    })
  const snapshot = async (asOf = "2026-09-07") => {
    const response = await client["organization-snapshots"].$get({
      header: {
        "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
      },
      query: { as_of: asOf },
    })
    expect(Number(response.status)).toBe(200)
    return snapshotSchema.parse(await response.json())
  }
  const change = (resources: Resource[], revision: number, key: string) =>
    client["organization-changes"].$post({
      header: {
        "x-company-organization-id": CompanyOrganizationIdValue.DEFAULT,
        "if-match": String(revision),
        "idempotency-key": key,
      },
      json: { reason: "Confirmed organization change", resources },
    })
  const legacy = async () =>
    (
      await base.database
        .prepare(
          "SELECT * FROM company_organization_unit_period_versions ORDER BY period_id, revision",
        )
        .all()
    ).results
  const state = async () =>
    await base.database
      .prepare(`SELECT (SELECT revision FROM company_organizations WHERE id = '${CompanyOrganizationIdValue.DEFAULT}') AS companyRevision,
    (SELECT revision FROM company_organization_lifecycle_states WHERE id = 1) AS lifecycleRevision,
    (SELECT count(*) FROM company_command_receipts) AS receipts, (SELECT count(*) FROM company_resource_revisions) AS resources,
    (SELECT count(*) FROM company_organization_change_operations) AS operations, (SELECT count(*) FROM company_organization_resource_bindings) AS bindings`)
      .first()
  return {
    ...base,
    client,
    connect,
    create,
    rename,
    observe,
    snapshot,
    change,
    legacy,
    state,
  }
}

describe("organization resources and the company period records", () => {
  test("最上位の組織が公開履歴へ未接続でも、期間の台帳だけで組織を新設・改名できる", async () => {
    const f = await fixture()
    expect(Number((await f.create("UNBOUND")).status)).toBe(201)
    expect(Number((await f.rename("UNBOUND", "Renamed")).status)).toBe(200)
    const found = await f.client["organization-units"][":code"].$get({ param: { code: "UNBOUND" } })
    expect(await found.json()).toMatchObject({ name: "Renamed" })
    expect((await f.snapshot()).resources).toEqual([])
    expect(await f.state()).toMatchObject({ bindings: 0 })
  })

  test("公開履歴との対応は削除できない", async () => {
    const f = await fixture()
    await f.connect()
    await expect(
      f.database.prepare("DELETE FROM company_organization_resource_bindings").run(),
    ).rejects.toThrow("immutable")
  })

  test("保存先の形でない操作IDは、組織を保存せず入力の誤りとして断る", async () => {
    const f = await fixture()
    await f.connect()
    const before = await f.state()
    for (const key of ["smoke", "A8D9AFB7-6C37-41BD-A661-E97CF1D26265"]) {
      const response = await f.client["organization-units"].$post({
        header: { "idempotency-key": key },
        json: { code: "MALFORMED", name: "MALFORMED", parent_code: null },
      })
      expect(Number(response.status)).toBe(422)
    }
    expect(await f.state()).toEqual(before)
  })

  test("既存の新設・更新と公開APIの更新が同じ組織を変更し、再送で履歴を増やさない", async () => {
    const f = await fixture()
    await f.connect()
    expect(Number((await f.create("SHARED")).status)).toBe(201)
    const current = await f.snapshot()
    const resource = current.resources.find((resource) => resource.attributes.code === "SHARED")
    if (resource === undefined) {
      throw new Error("public organization missing")
    }
    const changed = {
      ...resource,
      revision: resource.revision + 1,
      attributes: { ...resource.attributes, officialName: "Public Name" },
    }
    expect(
      Number((await f.change([changed], current.organizationRevision, "public-rename")).status),
    ).toBe(201)
    const legacy = await f.client["organization-units"][":code"].$get({ param: { code: "SHARED" } })
    expect(Number(legacy.status)).toBe(200)
    expect(await legacy.json()).toMatchObject({ name: "Public Name" })
    expect(Number((await f.rename("SHARED", "Legacy Name")).status)).toBe(200)
    expect(
      (await f.snapshot()).resources.find((candidate) => candidate.id === resource.id),
    ).toMatchObject({ revision: 3, attributes: { officialName: "Legacy Name" } })
    const before = await f.state()
    expect(
      Number((await f.change([changed], current.organizationRevision, "public-rename")).status),
    ).toBe(200)
    expect(Number((await f.create("SHARED")).status)).toBe(200)
    expect(await f.state()).toEqual(before)
    expect(
      await f.database
        .prepare("SELECT count(*) AS count FROM company_organization_resource_mismatches")
        .first<number>("count"),
    ).toBe(0)
  })

  test("接続台帳の照会失敗を未接続と扱わず、新設を全体拒否して再試行できる", async () => {
    const f = await fixture()
    await f.connect()
    const before = await f.state()
    const history = await f.legacy()
    const prepare = f.database.prepare.bind(f.database)
    const interception = vi.spyOn(f.database, "prepare").mockImplementation((sql) => {
      const statement = prepare(sql)
      if (
        sql.startsWith('SELECT organization_unit_id FROM "company_organization_resource_bindings"')
      ) {
        const bind = statement.bind.bind(statement)
        vi.spyOn(statement, "bind").mockImplementation((...values) => {
          const bound = bind(...values)
          const all = bound.all.bind(bound)
          vi.spyOn(bound, "all").mockImplementation(async () =>
            Object.defineProperty({ ...(await all()), results: [] }, "success", { value: false }),
          )
          return bound
        })
      }
      return statement
    })
    try {
      expect(Number((await f.create("RETRY_BINDING_READ")).status)).toBe(503)
    } finally {
      interception.mockRestore()
    }
    expect(await f.state()).toEqual(before)
    expect(await f.legacy()).toEqual(history)
    expect(Number((await f.create("RETRY_BINDING_READ")).status)).toBe(201)
    expect(
      (await f.snapshot()).resources.find(
        (resource) => resource.attributes.code === "RETRY_BINDING_READ",
      ),
    ).toMatchObject({ revision: 1 })
  })

  test("公開APIで新設した組織を既存一覧から参照できる", async () => {
    const f = await fixture()
    const root = await f.connect()
    const current = await f.snapshot()
    const resource: Resource = {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type: "organization-unit",
      id: "0190005f-0000-7000-8000-0e0100000005",
      revision: 1,
      state: "active",
      effectiveFrom: "2026-09-07",
      effectiveTo: null,
      attributes: {
        organizationUnitId: "0190005f-0000-7000-8000-4051856b7055",
        code: "PUBLIC",
        officialName: "Public Department",
        kind: "DEPARTMENT",
        parentOrganizationUnitId: root.organizationUnitId,
      },
    }
    expect(
      Number((await f.change([resource], current.organizationRevision, "public-create")).status),
    ).toBe(201)
    expect(
      await (
        await f.client["organization-units"][":code"].$get({ param: { code: "PUBLIC" } })
      ).json(),
    ).toMatchObject({ id: "0190005f-0000-7000-8000-4051856b7055", name: "Public Department" })
    expect(Number((await f.rename("PUBLIC", "Changed through existing API")).status)).toBe(200)
    expect(
      (await f.snapshot()).resources.find(
        (resource) => resource.id === "0190005f-0000-7000-8000-0e0100000005",
      ),
    ).toMatchObject({ revision: 2, attributes: { officialName: "Changed through existing API" } })
  })

  test("開始日を後ろへ訂正しても過去の版を復活させず、両方の時点参照を一致させる", async () => {
    const f = await fixture()
    await f.connect()
    expect(Number((await f.create("FUTURE")).status)).toBe(201)
    const current = await f.snapshot()
    const resource = current.resources.find((resource) => resource.attributes.code === "FUTURE")
    if (resource === undefined) {
      throw new Error("public organization missing")
    }
    expect(
      Number(
        (
          await f.change(
            [{ ...resource, revision: 2, effectiveFrom: "2026-09-10" }],
            current.organizationRevision,
            "correct-start",
          )
        ).status,
      ),
    ).toBe(201)
    expect(
      (await f.snapshot("2026-09-07")).resources.some(
        (resource) => resource.attributes.code === "FUTURE",
      ),
    ).toBe(false)
    expect(
      Number(
        (await f.client["organization-units"][":code"].$get({ param: { code: "FUTURE" } })).status,
      ),
    ).toBe(404)
    f.clock.now = new Date("2026-09-10T00:00:00Z")
    expect(
      (await f.snapshot("2026-09-10")).resources.some(
        (resource) => resource.attributes.code === "FUTURE",
      ),
    ).toBe(true)
    expect(
      Number(
        (await f.client["organization-units"][":code"].$get({ param: { code: "FUTURE" } })).status,
      ),
    ).toBe(200)
  })

  test("旧台帳への片側writeをDBが拒否し、公開履歴と版を保全する", async () => {
    const f = await fixture()
    await f.connect()
    expect(Number((await f.create("GUARDED")).status)).toBe(201)
    const before = await f.state()
    const interception = vi
      .spyOn(CompanyOrganizationResourceJournalAdapter.prototype, "prepare")
      .mockResolvedValueOnce([])
    try {
      expect(Number((await f.rename("GUARDED", "Would diverge")).status)).toBe(422)
    } finally {
      interception.mockRestore()
    }
    expect(await f.state()).toEqual(before)
    expect(
      (await f.snapshot()).resources.find((resource) => resource.attributes.code === "GUARDED"),
    ).toMatchObject({ attributes: { officialName: "GUARDED" } })
  })
  test("将来の改組は新しい期間として保存し、既存APIの変更は当日の期間だけを訂正する", async () => {
    const f = await fixture()
    await f.connect()
    expect(Number((await f.create("PERIODS")).status)).toBe(201)
    const current = await f.snapshot()
    const resource = current.resources.find((resource) => resource.attributes.code === "PERIODS")
    if (resource === undefined) {
      throw new Error("resource missing")
    }
    const future = {
      ...resource,
      id: "0190005f-0000-7000-8000-0e010000000d",
      revision: 1,
      effectiveFrom: "2026-09-10",
      attributes: { ...resource.attributes, officialName: "Future Name" },
    }
    expect(
      Number(
        (
          await f.change(
            [future, { ...resource, revision: 2, effectiveTo: "2026-09-10" }],
            current.organizationRevision,
            "new-period",
          )
        ).status,
      ),
    ).toBe(201)
    expect(
      Number((await f.rename("PERIODS", "Current Name", "current-period-update")).status),
    ).toBe(200)
    expect(
      (await f.snapshot("2026-09-07")).resources.find((candidate) => candidate.id === resource.id),
    ).toMatchObject({ revision: 3, attributes: { officialName: "Current Name" } })
    expect(
      (await f.snapshot("2026-09-10")).resources.find((candidate) => candidate.id === future.id),
    ).toMatchObject({ revision: 1, attributes: { officialName: "Future Name" } })
    const beforeDateChange = await f.observe("PERIODS")
    f.clock.now = new Date("2026-09-10T00:00:00Z")
    expect(
      await (
        await f.client["organization-units"][":code"].$get({ param: { code: "PERIODS" } })
      ).json(),
    ).toMatchObject({ name: "Future Name" })
    const beforeStaleEdit = await f.state()
    expect(
      Number(
        (
          await f.client["organization-units"][":code"].$put({
            header: { "idempotency-key": operationKey("stale-future-period") },
            param: { code: "PERIODS" },
            json: { name: "Old screen", parent_code: null, ...beforeDateChange },
          })
        ).status,
      ),
    ).toBe(409)
    expect(await f.state()).toEqual(beforeStaleEdit)
    expect(
      Number((await f.rename("PERIODS", "Future Corrected", "future-period-update")).status),
    ).toBe(200)
    expect(
      (await f.snapshot("2026-09-07")).resources.find((candidate) => candidate.id === resource.id),
    ).toMatchObject({ revision: 3, attributes: { officialName: "Current Name" } })
    expect(
      Number(
        (
          await f.client["organization-units"][":code"].$delete({
            header: { "idempotency-key": operationKey("cancel-future-period") },
            param: { code: "PERIODS" },
            json: await f.observe("PERIODS"),
          })
        ).status,
      ),
    ).toBe(204)
    expect(
      Number(
        (await f.client["organization-units"][":code"].$get({ param: { code: "PERIODS" } })).status,
      ),
    ).toBe(404)
    expect(
      (await f.snapshot("2026-09-10")).resources.some(
        (candidate) => candidate.attributes.code === "PERIODS",
      ),
    ).toBe(false)
  })

  test("公開履歴への片側writeもDBが拒否する", async () => {
    const f = await fixture()
    await f.connect()
    expect(Number((await f.create("PUBLIC-GUARD")).status)).toBe(201)
    const current = await f.snapshot()
    const resource = current.resources.find(
      (resource) => resource.attributes.code === "PUBLIC-GUARD",
    )
    if (resource === undefined) {
      throw new Error("resource missing")
    }
    const before = await f.state()
    const interception = vi
      .spyOn(CompanyOrganizationResourceProjectionAdapter.prototype, "prepare")
      .mockResolvedValueOnce({ beforeWorkforce: [], statements: [] })
    try {
      expect(
        Number(
          (
            await f.change(
              [
                {
                  ...resource,
                  revision: 2,
                  attributes: { ...resource.attributes, officialName: "Would diverge" },
                },
              ],
              current.organizationRevision,
              "missing-projection",
            )
          ).status,
        ),
      ).toBe(422)
    } finally {
      interception.mockRestore()
    }
    expect(await f.state()).toEqual(before)
  })

  test("公開側と既存側の同時変更では一方だけが確定する", async () => {
    const f = await fixture()
    await f.connect()
    expect(Number((await f.create("CONCURRENT")).status)).toBe(201)
    const current = await f.snapshot()
    const resource = current.resources.find((resource) => resource.attributes.code === "CONCURRENT")
    if (resource === undefined) {
      throw new Error("resource missing")
    }
    const journalAdapter = new CompanyOrganizationResourceJournalAdapter(createContext(f.database))
    const original = journalAdapter.prepare.bind(journalAdapter)
    const interception = vi
      .spyOn(CompanyOrganizationResourceJournalAdapter.prototype, "prepare")
      .mockImplementationOnce(
        async function (this: CompanyOrganizationResourceJournalAdapter, change) {
          const statements = await original(change)
          expect(
            Number(
              (
                await f.change(
                  [
                    {
                      ...resource,
                      revision: 2,
                      attributes: { ...resource.attributes, officialName: "Public winner" },
                    },
                  ],
                  current.organizationRevision,
                  "public-winner",
                )
              ).status,
            ),
          ).toBe(201)
          return statements
        },
      )
    try {
      expect(
        Number((await f.rename("CONCURRENT", "Would overwrite winner", "legacy-loser")).status),
      ).toBe(409)
    } finally {
      interception.mockRestore()
    }
    expect(
      (await f.snapshot()).resources.find((candidate) => candidate.id === resource.id),
    ).toMatchObject({ revision: 2, attributes: { officialName: "Public winner" } })
    expect(
      await f.database
        .prepare("SELECT count(*) AS count FROM company_organization_resource_mismatches")
        .first<number>("count"),
    ).toBe(0)
  })

  test("公開側と既存側の保存失敗を全取消し、同じ依頼で再試行できる", async () => {
    const f = await fixture()
    await f.connect()
    expect(Number((await f.create("FAILURE")).status)).toBe(201)
    const current = await f.snapshot()
    const resource = current.resources.find((resource) => resource.attributes.code === "FAILURE")
    if (resource === undefined) {
      throw new Error("resource missing")
    }
    const changed = {
      ...resource,
      revision: 2,
      attributes: { ...resource.attributes, officialName: "Saved after retry" },
    }
    const before = await f.state()
    await execSql(
      f.database,
      "CREATE TRIGGER fail_period BEFORE INSERT ON company_organization_unit_period_versions BEGIN SELECT RAISE(ABORT, 'storage unavailable'); END;",
    )
    expect(
      Number((await f.change([changed], current.organizationRevision, "public-retry")).status),
    ).toBe(503)
    expect(await f.state()).toEqual(before)
    await execSql(f.database, "DROP TRIGGER fail_period")
    expect(
      Number((await f.change([changed], current.organizationRevision, "public-retry")).status),
    ).toBe(201)
    const afterPublic = await f.state()
    await execSql(
      f.database,
      "CREATE TRIGGER fail_public BEFORE INSERT ON company_resource_revisions BEGIN SELECT RAISE(ABORT, 'storage unavailable'); END;",
    )
    expect(Number((await f.rename("FAILURE", "Legacy retry", "legacy-retry")).status)).toBe(503)
    expect(await f.state()).toEqual(afterPublic)
    await execSql(f.database, "DROP TRIGGER fail_public")
    expect(Number((await f.rename("FAILURE", "Legacy retry", "legacy-retry")).status)).toBe(200)
  })
})

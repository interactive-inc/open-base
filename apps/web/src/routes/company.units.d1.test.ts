import { expect, test } from "vitest"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { publishCompanyRoot } from "@tests/company/publish-company-root.test-support"
import { employedApiFixture } from "@tests/employed-api"

const record = (
  type: CompanyResourceDraft["type"],
  id: string,
  attributes: CompanyResourceDraft["attributes"],
  changes: Partial<CompanyResourceDraft> = {},
): CompanyResourceDraft => ({
  organizationId: CompanyOrganizationIdValue.DEFAULT,
  type,
  id,
  revision: 1,
  state: "active",
  effectiveFrom: CalendarDateValue.restore("2020-01-01"),
  effectiveTo: null,
  attributes,
  ...changes,
})

const salesId = "018f47a0-0000-7000-8000-0000000000a1"

const team = {
  name: "Launch",
  purpose: "Prepare the launch",
  parent_id: null as string | null,
  private: false,
  undisclosed: false,
  charted: true,
}

type Unit = {
  id: string
  kind: string
  parent_id: string | null
  archived_at: string | null
  my: { records_by_default: boolean } | null
  members: unknown[]
}

type Body = Unit & { data: Unit[]; default_unit_id: string | null }

/** 持ち主になる人（owner）、同じ権限の別の人（other）、組織を管理する人（manager）を用意する。 */
async function open() {
  const api = await employedApiFixture("/company/", "", ["employee:read"])
  const other = api.fixture.people[2]!
  const manager = api.fixture.people[3]!
  const managing = crypto.randomUUID()
  await api.db.batch([
    api.db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:manager','custom','Manager',0,0)",
      )
      .bind(managing),
    api.db
      .prepare(
        "INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,'org:manage')",
      )
      .bind(managing),
    ...[other, manager].map((person) =>
      api.db
        .prepare(
          "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)",
        )
        .bind(crypto.randomUUID(), person.accountId, person === manager ? managing : api.role),
    ),
  ])
  const as =
    (person: typeof other) =>
    async (
      path: string,
      body?: unknown,
      method?: "PUT" | "DELETE",
      key: string = crypto.randomUUID(),
    ) => {
      const response = await api.call(
        path,
        body,
        key,
        undefined,
        undefined,
        person,
        undefined,
        {},
        method,
      )

      const text = await response.text()

      return { status: response.status, body: JSON.parse(text || "null") as Body }
    }

  return { api, owner: api.person, other, manager, as }
}

const ids = (list: { body: Body }) => list.body.data.map((unit) => unit.id)

test("作った人が持ち主になり、送り直しは同じチームを返し、変更の前後を監査に残す", async () => {
  const { api, owner, as } = await open()
  const mine = as(owner)
  const created = await mine("units", team, undefined, "team-1")
  expect(created).toMatchObject({
    status: 201,
    body: {
      ...team,
      type: "team",
      restricted: false,
      archived_at: null,
      version: 1,
      my: { role: "owner", records_by_default: false },
      members: [{ account_id: owner.accountId, role: "owner" }],
    },
  })
  expect(await mine("units", team, undefined, "team-1")).toEqual({ ...created, status: 200 })
  expect(await mine("units", { ...team, name: "Other" }, undefined, "team-1")).toMatchObject({
    status: 409,
    body: { code: "idempotency_conflict" },
  })

  const id = created.body.id
  const settings = {
    expected_version: 1,
    name: "Renamed",
    purpose: "",
    parent_id: null,
    charted: false,
    archived: true,
  }
  const updated = await mine(`units/${id}`, settings, "PUT")
  expect(updated).toMatchObject({
    status: 200,
    body: { name: "Renamed", charted: false, archived_at: expect.any(String), version: 2 },
  })
  expect(await mine(`units/${id}`, settings, "PUT")).toEqual(updated)
  expect(await mine(`units/${id}`, { ...settings, name: "Again" }, "PUT")).toMatchObject({
    status: 409,
    body: { code: "unit_changed" },
  })

  const events = await api.db
    .prepare(
      "SELECT before_json, after_json FROM system_audit_events WHERE action = 'company_unit.record.saved' ORDER BY rowid",
    )
    .all<{ before_json: string | null; after_json: string }>()
  expect(events.results.map((row) => row.before_json && JSON.parse(row.before_json).name)).toEqual([
    null,
    "Launch",
  ])
  expect(JSON.parse(events.results[1]!.after_json)).toMatchObject({
    name: "Renamed",
    parentId: null,
  })
})

test("一員は持ち主が決め、本人は抜けることと既定の置き場を選ぶことだけができる", async () => {
  const { owner, other, manager, as } = await open()
  const mine = as(owner)
  const theirs = as(other)
  const id = (await mine("units", team)).body.id
  const place = `units/${id}/members/${other.accountId}`
  const member = { role: "member", records_by_default: false }

  expect(await theirs(place, member, "PUT")).toMatchObject({
    status: 403,
    body: { code: "unit_not_owner" },
  })
  expect(await mine(`units/${id}/members/${crypto.randomUUID()}`, member, "PUT")).toMatchObject({
    status: 404,
    body: { code: "unit_account_not_found" },
  })
  expect((await mine(place, member, "PUT")).body.members).toHaveLength(2)

  expect(await theirs(place, { ...member, role: "owner" }, "PUT")).toMatchObject({ status: 403 })
  expect((await theirs(place, { ...member, records_by_default: true }, "PUT")).body.my).toEqual({
    role: "member",
    records_by_default: true,
  })
  expect((await theirs("my-unit-access")).body).toEqual({
    writable_unit_ids: expect.arrayContaining([id]),
    default_unit_id: id,
  })

  const second = (await theirs("units", { ...team, name: "Second" })).body.id
  await theirs(
    `units/${second}/members/${other.accountId}`,
    { role: "owner", records_by_default: true },
    "PUT",
  )
  expect((await theirs("my-unit-access")).body.default_unit_id).toBe(second)
  expect((await theirs(`units/${id}`)).body.my?.records_by_default).toBe(false)

  expect(await theirs(place, undefined, "DELETE")).toEqual({ status: 204, body: null })
  expect(await theirs(place, undefined, "DELETE")).toEqual({ status: 204, body: null })
  const leave = `units/${id}/members/${owner.accountId}`
  expect(await mine(leave, undefined, "DELETE")).toMatchObject({
    status: 409,
    body: { code: "unit_last_owner" },
  })

  // 持ち主が居なくなっても、組織を管理する人が引き継がせる。
  const managed = as(manager)
  expect((await managed(place, { ...member, role: "owner" }, "PUT")).status).toBe(200)
  expect((await managed(leave, undefined, "DELETE")).status).toBe(204)
  expect((await theirs(`units/${id}`)).body.members).toMatchObject([
    { account_id: other.accountId, role: "owner" },
  ])
})

test("存在を見せないチームは、一員と組織を管理する人のほかには、無いチームと同じに見える", async () => {
  const { api, owner, other, manager, as } = await open()
  const mine = as(owner)
  const theirs = as(other)
  const secret = (await mine("units", { ...team, undisclosed: true })).body
  expect(secret).toMatchObject({ private: true, undisclosed: true, restricted: true })
  const missing = await theirs(`units/${crypto.randomUUID()}`)

  expect(ids(await theirs("units"))).not.toContain(secret.id)
  expect(await theirs(`units/${secret.id}`)).toEqual(missing)
  expect(missing).toMatchObject({ status: 404, body: { code: "unit_not_found" } })
  for (const [path, body] of [
    [`units/${secret.id}/privacy`, { private: false }],
    [
      `units/${secret.id}/members/${other.accountId}`,
      { role: "member", records_by_default: false },
    ],
  ] as const) {
    expect(await theirs(path, body, "PUT")).toMatchObject({ status: 404 })
  }
  expect(await theirs("units", { ...team, parent_id: secret.id })).toMatchObject({
    status: 404,
    body: { code: "unit_parent_not_found" },
  })
  expect(ids(await as(manager)("units"))).toContain(secret.id)

  expect(await mine(`units/${secret.id}/privacy`, { private: false }, "PUT")).toMatchObject({
    status: 422,
    body: { code: "unit_undisclosed" },
  })
  expect(await mine("units", { ...team, parent_id: secret.id })).toMatchObject({ status: 422 })

  // 下のチームだけの一員には、上のチームがあることを伝えない。
  const below = (await mine("units", { ...team, undisclosed: true, parent_id: secret.id })).body
  expect(below.parent_id).toBe(secret.id)
  await mine(
    `units/${below.id}/members/${other.accountId}`,
    { role: "member", records_by_default: false },
    "PUT",
  )
  expect((await theirs(`units/${below.id}`)).body.parent_id).toBeNull()
  const settings = { purpose: "", parent_id: null, charted: true, archived: false }
  await mine(
    `units/${below.id}/members/${other.accountId}`,
    { role: "owner", records_by_default: false },
    "PUT",
  )
  await theirs(`units/${below.id}`, { ...settings, name: "Kept", expected_version: 3 }, "PUT")
  expect((await mine(`units/${below.id}`)).body).toMatchObject({
    name: "Kept",
    parent_id: secret.id,
  })
  expect(
    await mine(
      `units/${secret.id}`,
      { ...settings, name: "Loop", parent_id: below.id, expected_version: 1 },
      "PUT",
    ),
  ).toMatchObject({ status: 409, body: { code: "hierarchy_cycle" } })

  const audits = await api.db
    .prepare(
      "SELECT after_json FROM system_audit_events WHERE action = 'company_unit.record.saved'",
    )
    .all<{ after_json: string }>()
  expect(audits.results.some((row) => row.after_json.includes("Launch"))).toBe(false)
})

test("部署は組織を管理する人だけが非公開にでき、下のチームの記録も一員のほかには読めなくなる", async () => {
  const { api, owner, other, manager, as } = await open()
  const mine = as(owner)
  await publishCompanyRoot(api.db, {
    actorAccountId: owner.accountId,
    recordedAt: api.fixture.at.getTime(),
  })
  const company = (await mine("units")).body.data.find((unit) => unit.kind === "COMPANY")
  const sales = record("organization-unit", salesId, {
    organizationUnitId: salesId,
    code: "SALES",
    officialName: "Sales",
    kind: "DEPARTMENT",
    parentOrganizationUnitId: company?.id ?? null,
  })
  await api.fixture.write([sales])
  const privacy = `units/${salesId}/privacy`

  expect(await mine(privacy, { private: true }, "PUT")).toMatchObject({ status: 403 })
  expect(await mine("units", { ...team, parent_id: salesId })).toMatchObject({
    status: 422,
    body: { code: "unit_parent_refused" },
  })
  expect(
    await as(manager)(
      `units/${salesId}/members/${other.accountId}`,
      { role: "member", records_by_default: false },
      "PUT",
    ),
  ).toMatchObject({ status: 422, body: { code: "unit_appointed" } })

  const below = (await as(manager)("units", { ...team, parent_id: salesId })).body.id
  const closed = await as(manager)(privacy, { private: true }, "PUT")
  expect(closed.body).toMatchObject({ type: "department", private: true, version: 2 })
  expect((await mine(`units/${below}`)).body).toMatchObject({ private: false, restricted: true })

  // 部署が無くなっても、下のチームの記録は読めるようにならない。
  await api.fixture.write([{ ...sales, revision: 2, state: "void" }])
  expect((await mine(`units/${below}`)).body).toMatchObject({
    parent_id: salesId,
    restricted: true,
  })
  expect((await mine(`units/${salesId}`)).body.archived_at).toEqual(expect.any(String))
})

test("チームと同じ識別子の部署は、どの入口からも作れず、チームはそのまま残る", async () => {
  const { api, owner, as } = await open()
  const mine = as(owner)
  await publishCompanyRoot(api.db, {
    actorAccountId: owner.accountId,
    recordedAt: api.fixture.at.getTime(),
  })
  const company = (await mine("units")).body.data.find((unit) => unit.kind === "COMPANY")
  const { id } = (await mine("units", team)).body
  const before = await mine(`units/${id}`)

  await expect(
    api.fixture.write([
      record("organization-unit", "unit:sales", {
        organizationUnitId: id,
        code: "SALES",
        officialName: "Sales",
        kind: "DEPARTMENT",
        parentOrganizationUnitId: company?.id ?? null,
      }),
    ]),
  ).rejects.toMatchObject({ cause: { kind: "invalid", error: { code: "unit_id_in_use" } } })
  expect(await mine(`units/${id}`)).toEqual(before)
})

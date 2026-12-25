import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test, vi } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"
import { DepartmentChangeValue } from "@open-base/core/external/organization/domain/values/department-change.value"
import { DepartmentEntity } from "@open-base/core/external/organization/domain/entities/department.entity"
import { OrganizationDepartmentRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization-department.repository"

const root = "organizations"
const everything = [
  "organization:read",
  "organization:write",
  "organization:note:read",
  "organization:note:write",
]

type Json = Record<string, unknown>

async function setup(permissions = everything) {
  const api = await employedApiFixture("/external/", "organization", permissions)
  const status = async (path: string, body?: unknown, key?: string) =>
    (await api.call(path, body, key)).status
  const read = async <T = Json>(path: string) => {
    const response = await api.call(path)
    expect(response.status).toBe(200)
    return (await response.json()) as T
  }
  return { ...api, status, read }
}

const organizationOf = (extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Example Holdings",
  aliases: ["Example"],
  corporate_number: null as string | null,
  status: "active",
  reason: "Register",
  ...extra,
})

const period = (starts_on: string, ends_on: string | null, extra: Json = {}) => ({
  starts_on,
  ends_on,
  name: "Sales",
  parent_id: null as string | null,
  ...extra,
})

const departmentOf = (organization_id: string, periods: Json[], extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  organization_id,
  periods,
  ending: null,
  reason: "Register",
  ...extra,
})

const departments = (organization: string) => `${root}/${organization}/departments`
const notes = (organization: string) => `${root}/${organization}/notes`

test("機能と権限が無ければ組織を見せず、参照の権限だけでは書けない", async () => {
  const { call, status, grant } = await setup(["organization:read"])
  expect((await call(root, undefined, undefined, "none")).status).toBe(404)
  const organization = organizationOf()
  expect(await status(root)).toBe(200)
  expect(await status(root, organization)).toBe(403)
  await grant("organization:write").run()
  expect(await status(root, organization)).toBe(200)
  expect(await status(notes(organization.id as string))).toBe(403)
  await grant("organization:note:write").run()
  // メモを書くにはメモを読む権限も要る。
  const note = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    organization_id: organization.id,
    department_id: null,
    body: "First meeting memo",
    status: "active",
    reason: "Meeting",
  }
  expect(await status(notes(organization.id as string), note)).toBe(403)
  await grant("organization:note:read").run()
  expect(await status(notes(organization.id as string), note)).toBe(200)
})

test("組織の版、冪等な再送、版の競合、法人番号の検査と重なりを確かめる", async () => {
  const { call, status, read } = await setup()
  const organization = organizationOf({ corporate_number: "9999999999990" })
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(root, organization, key)).json()).toMatchObject({
      id: organization.id,
      revision: 1,
    })
  }
  expect(await status(root, { ...organization, name: "Other" }, key)).toBe(409)
  expect(await status(root, organization)).toBe(409)
  const renamed = { ...organization, expected_revision: 1, name: "Example Group" }
  expect(await status(root, renamed)).toBe(200)
  expect(await status(root, organizationOf({ corporate_number: "1999999999990" }))).toBe(400)
  const duplicate = await call(root, organizationOf({ corporate_number: "9999999999990" }))
  expect(duplicate.status).toBe(409)
  expect(await duplicate.text()).toContain("organization_corporate_number_taken")
  expect(await read<{ data: Json[] }>(`${root}?search=9999999999990`)).toMatchObject({
    data: [{ id: organization.id, revision: 2, name: "Example Group" }],
  })
  expect(await read<{ data: Json[] }>(`${root}?id=${organization.id}&history=true`)).toMatchObject({
    data: [{ revision: 2 }, { revision: 1, name: "Example Holdings" }],
  })
})

test("識別子を並べると、記録のある組織だけを最新の版でまとめて返す", async () => {
  const { status, read } = await setup()
  const first = organizationOf()
  const second = organizationOf({ name: "Example Printing" })
  for (const organization of [first, second, organizationOf({ name: "Other" })]) {
    expect(await status(root, organization)).toBe(200)
  }
  expect(await status(root, { ...second, expected_revision: 1, name: "Renamed" })).toBe(200)
  const query = [first.id, second.id, crypto.randomUUID()].map((id) => `ids=${id as string}`)
  const { data } = await read<{ data: Json[] }>(`${root}?${query.join("&")}`)
  expect(data).toHaveLength(2)
  expect(data).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id: first.id, revision: 1 }),
      expect.objectContaining({ id: second.id, revision: 2, name: "Renamed" }),
    ]),
  )
})

test("相手の仕事と規模は省け、知らない利用側の保存と登録では消えず、null で外す", async () => {
  const { call, status, read } = await setup()
  const known = {
    website: "https://example.com",
    region: "Tokyo",
    industry: "Printing",
    employee_count: 30,
    capital_yen: 10_000_000,
    established_year: 1998,
    representative_name: "Example Taro",
    annual_revenue_yen: 500_000_000,
    fiscal_year_end_month: 3,
  }
  const plain = organizationOf()
  const unknown = organizationOf({ name: "Example Printing" })
  const organization = { ...unknown, ...known }
  const latest = async () => (await read<{ data: Json[] }>(`${root}?id=${organization.id}`)).data[0]
  expect(await status(root, plain)).toBe(200)
  expect(await status(root, organization)).toBe(200)
  expect(await status(root, organizationOf({ website: "javascript:alert(1)" }))).toBe(400)
  expect(await status(root, organizationOf({ representative: "Example" }))).toBe(400)
  // 入れていない組織は、どの項目も null で返す。
  expect((await read<{ data: Json[] }>(`${root}?id=${plain.id}`)).data[0]).toMatchObject({
    name_kana: null,
    ...Object.fromEntries(Object.keys(known).map((item) => [item, null])),
  })
  const unaware = { ...unknown, expected_revision: 1, name: "Renamed" }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(root, unaware, key)).json()).toEqual({
      id: organization.id,
      revision: 2,
    })
  }
  expect(await latest()).toMatchObject({ ...known, name: "Renamed", revision: 2 })
  expect(
    await status(root, { ...unaware, expected_revision: 2, website: null, employee_count: 31 }),
  ).toBe(200)
  expect(await latest()).toMatchObject({ ...known, website: null, employee_count: 31, revision: 3 })
  const found = async (query: string) =>
    (await read<{ data: Json[] }>(`${root}?${query}`)).data.map((item) => item.id)
  expect(await found("min_annual_revenue_yen=500000000&fiscal_year_end_month=3")).toEqual([
    organization.id,
  ])
  expect(await found("max_annual_revenue_yen=499999999")).toEqual([])
  expect((await call(`${root}?fiscal_year_end_month=13`)).status).toBe(400)
})

test("部署の木は循環、親の期間からのはみ出し、別の組織の親を拒否し、ある日の組織図を返す", async () => {
  const { db, call, status, read, person } = await setup()
  const organization = organizationOf()
  const other = organizationOf()
  expect(await status(root, organization)).toBe(200)
  expect(await status(root, other)).toBe(200)
  const id = organization.id as string
  const headquarters = departmentOf(id, [period("2027-04-01", null, { name: "Headquarters" })])
  const sales = departmentOf(id, [
    period("2027-04-01", null, { name: "Sales", parent_id: headquarters.id }),
  ])
  expect(await status(departments(id), sales)).toBe(409)
  const key = crypto.randomUUID()
  expect(await status(departments(id), headquarters, key)).toBe(200)
  expect(await status(departments(id), headquarters, key)).toBe(200)
  expect(await status(departments(id), sales)).toBe(200)
  // 組織の経路と本文の組織が違えば受け付けない。
  expect(
    await status(departments(other.id as string), departmentOf(id, [period("2027-04-01", null)])),
  ).toBe(400)

  const failure = async (body: Json) => {
    const response = await call(departments(id), body)
    expect(response.status).toBe(409)
    return response.text()
  }
  // 2028年度から本部を営業の下へ移すと、営業は本部の下にあるので循環する。
  const looped = {
    ...headquarters,
    expected_revision: 1,
    periods: [
      period("2027-04-01", "2028-04-01", { name: "Headquarters" }),
      period("2028-04-01", null, { name: "Headquarters", parent_id: sales.id }),
    ],
    reason: "Reorganize",
  }
  expect(await failure(looped)).toContain("department_cycle")
  // 本部を廃止すると、営業の期間が本部の期間からはみ出す。
  const closed = {
    ...headquarters,
    expected_revision: 1,
    periods: [period("2027-04-01", "2028-04-01", { name: "Headquarters" })],
    ending: { type: "closed" },
    reason: "Close",
  }
  expect(await failure(closed)).toContain("department_parent_period_uncovered")
  const early = departmentOf(id, [
    period("2027-01-01", null, { name: "Early", parent_id: headquarters.id }),
  ])
  expect(await failure(early)).toContain("department_parent_period_uncovered")
  // 別の組織の部署を親にしない。
  const foreign = departmentOf(other.id as string, [period("2027-04-01", null)])
  expect(await status(departments(other.id as string), foreign)).toBe(200)
  const crossing = departmentOf(id, [period("2027-04-01", null, { parent_id: foreign.id })])
  expect(await failure(crossing)).toContain("department_parent_outside_organization")
  // 記録の無い組織には部署を足さない。
  const missing = crypto.randomUUID()
  expect(
    await status(departments(missing), departmentOf(missing, [period("2027-04-01", null)])),
  ).toBe(404)

  // 営業を2028年度に改称し、2029年度に本部へ統合する。
  const renamed = {
    ...sales,
    expected_revision: 1,
    periods: [
      period("2027-04-01", "2028-04-01", { name: "Sales", parent_id: headquarters.id }),
      period("2028-04-01", "2029-04-01", {
        name: "Sales and Marketing",
        parent_id: headquarters.id,
      }),
    ],
    ending: { type: "merged", into_id: headquarters.id },
    reason: "Merge into headquarters",
  }
  expect(await status(departments(id), renamed)).toBe(200)
  const chart = async (on: string) =>
    (await read<{ data: Json[] }>(`${root}/${id}/chart?on=${on}`)).data.toSorted((a, b) =>
      String(a.name).localeCompare(String(b.name)),
    )
  expect(await chart("2027-05-01")).toEqual([
    expect.objectContaining({ id: headquarters.id, name: "Headquarters", parent_id: null }),
    expect.objectContaining({ id: sales.id, name: "Sales", parent_id: headquarters.id }),
  ])
  expect((await chart("2028-05-01")).map((item) => item.name)).toEqual([
    "Headquarters",
    "Sales and Marketing",
  ])
  expect((await chart("2029-04-01")).map((item) => item.id)).toEqual([headquarters.id])
  expect((await read<{ data: Json[] }>(`${departments(id)}?search=marketing`)).data).toMatchObject([
    { id: sales.id, revision: 2 },
  ])
  // 組織と部署は、保存と閲覧のログを残さない。
  const logged = await db
    .prepare(
      "SELECT count(*) AS count FROM system_audit_events WHERE action LIKE 'organization.%' OR action LIKE 'organization_department.%'",
    )
    .first<number>("count")
  expect(logged).toBe(0)

  // データベースも別の組織の親と知らない組織を拒否する。
  const insert = (snapshot: Json) =>
    db
      .prepare(
        "INSERT INTO organization_department_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)",
      )
      .bind(
        snapshot.id,
        1,
        person.accountId,
        "request",
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify(snapshot),
      )
      .run()
  await expect(insert(crossing)).rejects.toThrow(/department_parent_outside_organization/)
  await expect(insert(departmentOf(missing, [period("2027-04-01", null)]))).rejects.toThrow(
    /organization_not_found/,
  )
  // 部署は消せるが、別の部署が親として指す部署は消せない。
  await expect(
    db
      .prepare("DELETE FROM organization_department_revisions WHERE record_id=?")
      .bind(headquarters.id)
      .run(),
  ).rejects.toThrow(/catalog_revision_retained:department_referenced/)
})

test("読んだ部署の木が保存までに変われば、保存のバッチ全体を取り消す", async () => {
  const { db, status, person } = await setup()
  const organization = organizationOf()
  expect(await status(root, organization)).toBe(200)
  const id = organization.id as string
  const repository = new OrganizationDepartmentRepository(
    withRevisionAccess(createContext(db), {
      db,
      guards: [],
      accountId: person.accountId,
      requestId: "request",
      now: new Date(),
      disclose: async () => {},
      audit: () => [],
    }),
  )
  const stale = await repository.readTree(id)
  if (stale instanceof ApplicationError) {
    throw stale
  }
  expect(await status(departments(id), departmentOf(id, [period("2027-04-01", null)]))).toBe(200)
  const department = DepartmentEntity.open(
    new DepartmentChangeValue({
      id: crypto.randomUUID(),
      expected_revision: 0,
      organization_id: id,
      periods: [{ starts_on: "2027-04-01", ends_on: null, name: "Support", parent_id: null }],
      ending: null,
    }),
  )
  if (department instanceof ApplicationError) {
    throw department
  }
  expect(await repository.save(department, crypto.randomUUID(), stale.revisions)).toMatchObject({
    code: "reference_unavailable",
  })
  expect((await repository.load(department.id, crypto.randomUUID())).latest).toBeNull()
  const fresh = await repository.readTree(id)
  if (fresh instanceof ApplicationError) {
    throw fresh
  }
  expect(await repository.save(department, crypto.randomUUID(), fresh.revisions)).toEqual({
    id: department.id,
    revision: 1,
  })
})

test("メモは本文を監査に入れず、読んだ識別子と版を残し、記録できなければ返さない", async () => {
  const { db, call, status, read } = await setup()
  const organization = organizationOf()
  expect(await status(root, organization)).toBe(200)
  const id = organization.id as string
  const department = departmentOf(id, [period("2027-04-01", null)])
  expect(await status(departments(id), department)).toBe(200)
  const body = "The purchasing manager decides above the budget line."
  const note = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    organization_id: id,
    department_id: department.id,
    body,
    status: "active",
    reason: "Meeting",
  }
  expect(await status(notes(id), { ...note, department_id: crypto.randomUUID() })).toBe(404)
  const key = crypto.randomUUID()
  expect(await status(notes(id), note, key)).toBe(200)
  expect(await status(notes(id), note, key)).toBe(200)
  expect(await status(notes(id), { ...note, body: "Other" }, key)).toBe(409)
  expect(await status(notes(id), { ...note, expected_revision: 1, department_id: null })).toBe(409)
  const retracted = { ...note, expected_revision: 1, status: "retracted", reason: "Wrong" }
  expect(await status(notes(id), retracted)).toBe(200)
  expect(await status(notes(id), { ...note, expected_revision: 2 })).toBe(409)
  expect(await read<{ data: Json[] }>(`${notes(id)}?department_id=${department.id}`)).toMatchObject(
    { data: [{ id: note.id, revision: 2, status: "retracted", body }] },
  )
  const audits = await db
    .prepare(
      "SELECT action, coalesce(metadata_json,'') || coalesce(after_json,'') || coalesce(before_json,'') AS detail FROM system_audit_events WHERE target_type='organization_note'",
    )
    .all<{ action: string; detail: string }>()
  expect(audits.results.map((row) => row.action)).toEqual(
    expect.arrayContaining(["organization_note.record.saved", "organization_note.records.read"]),
  )
  for (const row of audits.results) {
    expect(row.detail).not.toContain("purchasing manager")
  }
  const disclosure = audits.results.find((row) => row.action === "organization_note.records.read")
  expect(JSON.parse(disclosure!.detail)).toMatchObject({ records: [{ id: note.id, revision: 2 }] })
  await db
    .prepare(
      "CREATE TRIGGER block_note_reads BEFORE INSERT ON system_audit_events WHEN NEW.action='organization_note.records.read' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run()
  const failed = await call(notes(id))
  expect(failed.status).toBe(503)
  expect(await failed.text()).not.toContain("purchasing manager")
})

test("組織、部署、メモは理由を省いて書けて消せ、指す記録が残る間と古い版では断る", async () => {
  const { db, call, status } = await setup()
  const remove = (path: string, revision: number) => deleteRecord(call, path, revision)
  const { reason: _reason, ...organization } = organizationOf()
  const other = organizationOf()
  expect(await status(root, organization)).toBe(200)
  expect(await status(root, other)).toBe(200)
  const id = organization.id
  const { reason: _r1, ...headquarters } = departmentOf(id, [
    period("2027-04-01", null, { name: "Headquarters" }),
  ])
  const sales = departmentOf(id, [
    period("2027-04-01", null, { name: "Sales", parent_id: headquarters.id }),
  ])
  expect(await status(departments(id), headquarters)).toBe(200)
  expect(await status(departments(id), sales)).toBe(200)
  const note = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    organization_id: id,
    department_id: sales.id,
    body: "Prefers a short call before a visit.",
    status: "active",
  }
  expect(await status(notes(id), note)).toBe(200)

  // 部署・メモ・組織は、それを指す記録が残る間は消せない。
  const department = (department: string) => `${departments(id)}/${department}`
  expect(await remove(department(headquarters.id), 1)).toMatchObject({
    status: 409,
    error: "department_referenced",
  })
  expect(await remove(department(sales.id), 1)).toMatchObject({
    status: 409,
    error: "department_referenced",
  })
  expect(await remove(`${root}/${id}`, 1)).toMatchObject({
    status: 409,
    error: "organization_referenced",
  })
  // 別の組織の経路からは無い記録として扱う。
  expect((await remove(`${departments(other.id)}/${sales.id}`, 1)).status).toBe(404)
  expect((await remove(`${notes(other.id)}/${note.id}`, 1)).status).toBe(404)
  expect(await remove(`${notes(id)}/${note.id}`, 2)).toMatchObject({
    status: 409,
    error: "organization_note_revision_conflict",
  })

  expect((await remove(`${notes(id)}/${note.id}`, 1)).status).toBe(200)
  expect(await remove(department(sales.id), 1)).toMatchObject({
    status: 200,
    body: { id: sales.id, deleted_revisions: 1 },
  })
  expect((await remove(department(headquarters.id), 1)).status).toBe(200)
  expect(await remove(`${root}/${id}`, 1)).toMatchObject({
    status: 200,
    body: { id, deleted_revisions: 1 },
  })
  expect((await remove(`${root}/${id}`, 1)).status).toBe(404)
  // 組織と部署を消したことのログは残さず、メモは残す。
  expect(await countAuditEvents(db, "organization.record.deleted", id)).toBe(0)
  expect(await countAuditEvents(db, "organization_department.record.deleted", sales.id)).toBe(0)
  expect(await countAuditEvents(db, "organization_note.record.deleted", note.id)).toBe(1)
})

test("組織を消す権限が無ければ断る", async () => {
  const { call, status } = await setup(["organization:read", "organization:note:read"])
  const id = crypto.randomUUID()
  expect(await status(root)).toBe(200)
  expect((await deleteRecord(call, `${root}/${id}`, 1)).status).toBe(403)
  expect((await deleteRecord(call, `${departments(id)}/${crypto.randomUUID()}`, 1)).status).toBe(
    403,
  )
  expect((await deleteRecord(call, `${notes(id)}/${crypto.randomUUID()}`, 1)).status).toBe(403)
})

/** 営業先を探す一覧。取引先とリードは、組織とは別の業務の入口から記録する。 */
async function prospecting(permissions: string[] = []) {
  const api = await employedApiFixture("/", "organization,counterparty,lead", [
    "organization:read",
    "organization:write",
    ...permissions,
  ])
  const post = async (path: string, body: Json) =>
    expect((await api.call(path, body)).status).toBe(200)

  const organization = async (extra: Json = {}) => {
    const organization = organizationOf(extra)
    await post("external/organizations", organization)
    return organization.id
  }
  const counterparty = async (organization: string, status = "active") => {
    const counterparty = {
      id: crypto.randomUUID(),
      name: "Example",
      party_type: "organization",
      subject: { type: "organization", id: organization },
      relationships: [{ role: "supplier", starts_on: null, ends_on: null }],
      expected_revision: 0,
      status: "active",
      reason: "Register",
    }
    await post("external/counterparties", counterparty)
    if (status !== "active") {
      await post("external/counterparties", { ...counterparty, expected_revision: 1, status })
    }
  }
  const lead = async (extra: Parameters<typeof leadOf>[0]) => {
    const lead = leadOf(extra)
    await post("marketing/leads", lead)
    return lead
  }

  /** 一覧の本文と、断ったときの符号を返す。 */
  const list = async (query: string, enabled?: string) => {
    const response = await api.call(
      `external/organizations?${query}`,
      undefined,
      undefined,
      enabled,
    )
    const body = (await response.json()) as Json & { data?: Json[] }
    return {
      status: response.status,
      error: body.error,
      ids: body.data?.map((organization) => organization.id),
      next_offset: body.next_offset,
    }
  }
  const found = async (query: string) => {
    const { status, ids } = await list(query)
    expect(status).toBe(200)
    return ids
  }
  return { ...api, post, organization, counterparty, lead, list, found }
}

const sales = ["counterparty:read", "counterparty:write", "lead:read", "lead:write"]

test("取引先かリードの無い組織に絞るには、その機能と参照の権限を求める", async () => {
  const { list, grant } = await prospecting()
  for (const [filter, feature] of [
    ["without_counterparty", "counterparty"],
    ["without_open_lead", "lead"],
  ] as const) {
    const refused = { status: 403, error: `${feature}_reference_forbidden` }
    expect(await list(`${filter}=true`)).toMatchObject(refused)
    // 絞らなければ、組織を読む権限だけで足りる。
    expect((await list(`${filter}=false`)).status).toBe(200)
    await grant(`${feature}:read`).run()
    expect((await list(`${filter}=true`)).status).toBe(200)
    const others = ["organization", "counterparty", "lead"].filter((key) => key !== feature)
    expect(await list(`${filter}=true`, others.join(","))).toMatchObject(refused)
  }
  for (const invalid of [
    "without_counterparty=yes",
    "without_open_lead=1",
    "region=",
    "min_employee_count=-1",
    "max_employee_count=many",
    "prefecture=Tokyo",
  ]) {
    expect((await list(invalid)).status).toBe(400)
  }
})

test("取引先でない組織と、進行中のリードが無い組織に、ほかの条件と合わせて絞る", async () => {
  const { organization, counterparty, lead, post, found, call } = await prospecting(sales)
  const [untouched, customer, former, approached, refused, waiting] = [
    await organization({ region: "Tokyo", industry: "Printing", employee_count: 30 }),
    await organization({ region: "Tokyo" }),
    await organization({ region: "Osaka" }),
    await organization({ region: "Tokyo" }),
    await organization({ region: "Osaka", industry: "Printing" }),
    await organization({ region: "Tokyo" }),
  ]
  await counterparty(customer)
  // 利用を止めた取引先も、取引のあった相手なので営業先にしない。
  await counterparty(former, "inactive")
  const working = await lead({ organization_id: approached })
  const excluded = await lead({
    organization_id: refused,
    status: "excluded",
    excluded_reason: "unreachable",
  })
  const nurturing = await lead({ organization_id: waiting, status: "nurturing" })
  await lead({ organization_id: null })

  const sorted = (...ids: string[]) => ids.toSorted()
  expect(await found("without_counterparty=true")).toEqual(
    sorted(untouched, approached, refused, waiting),
  )
  expect(await found("without_open_lead=true")).toEqual(
    sorted(untouched, customer, former, refused),
  )
  const prospects = "without_counterparty=true&without_open_lead=true"
  expect(await found(prospects)).toEqual(sorted(untouched, refused))
  expect(await found(`${prospects}&region=Osaka`)).toEqual([refused])
  expect(await found(`${prospects}&industry=Printing&min_employee_count=30`)).toEqual([untouched])
  expect(await found(`${prospects}&search=example&ids=${refused}&ids=${customer}`)).toEqual([
    refused,
  ])

  // 当たり直すと外れ、対象外にするか別の組織に付け替えると戻る。前の版が指す組織は数えない。
  await post("marketing/leads", {
    ...excluded,
    expected_revision: 1,
    status: "working",
    excluded_reason: null,
  })
  expect(await found(prospects)).toEqual([untouched])
  await post("marketing/leads", { ...working, expected_revision: 1, organization_id: untouched })
  expect(await found(prospects)).toEqual([approached])
  expect((await deleteRecord(call, `marketing/leads/${working.id}`, 2)).status).toBe(200)
  expect(await found(prospects)).toEqual(sorted(untouched, approached))

  // 取引を始めたリードは進行中に数えず、その組織は取引先になって営業先から外れる。
  await post(`marketing/leads/${nurturing.id}/conversion`, {
    expected_revision: 1,
    organization_id: null,
    person_id: null,
    opportunity: null,
  })
  expect(await found("without_open_lead=true")).toContain(waiting)
  expect(await found(prospects)).toEqual(sorted(untouched, approached))
})

test("営業先に絞っても続きは同じ印で読め、組織ごとに取引先とリードを索引で確かめる", async () => {
  const { db, organization, counterparty, lead, list } = await prospecting(sales)
  const prospects: string[] = []
  for (let count = 0; count < 3; count += 1) {
    prospects.push(await organization())
    await counterparty(await organization())
    await lead({ organization_id: await organization() })
  }
  prospects.sort()

  const filters = "without_counterparty=true&without_open_lead=true&limit=2"
  const prepare = vi.spyOn(db, "prepare")
  const first = await list(filters)
  const issued = prepare.mock.calls.map(([query]) => query)
  prepare.mockRestore()
  expect(first).toMatchObject({ ids: prospects.slice(0, 2), next_offset: 2 })
  expect(await list(`${filters}&offset=2`)).toMatchObject({
    ids: prospects.slice(2),
    next_offset: null,
  })
  // どれだけ奥の頁も断らず、件数の多い台帳を最後まで読める。
  expect(await list("offset=1000000")).toMatchObject({ status: 200, ids: [], next_offset: null })

  const query = issued.find((statement) => statement.includes("excluded.id"))
  const plan = await db
    .prepare(`EXPLAIN QUERY PLAN ${query}`)
    .bind(...Array.from(query?.matchAll(/\?/g) ?? [], () => 1))
    .all<{ detail: string }>()
  const steps = plan.results.map((step) => step.detail)
  expect(steps).toEqual(
    expect.arrayContaining([
      "SEARCH counterparty_catalog_revisions USING INDEX counterparty_subject (<expr>=?)",
      "SEARCH lead_revisions USING INDEX lead_organization (<expr>=?)",
    ]),
  )
  expect(steps).not.toContain("USE TEMP B-TREE FOR ORDER BY")
})

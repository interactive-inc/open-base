import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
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
  }
  const plain = organizationOf()
  const unknown = organizationOf({ name: "Example Printing" })
  const organization = { ...unknown, ...known }
  const latest = async () => (await read<{ data: Json[] }>(`${root}?id=${organization.id}`)).data[0]
  expect(await status(root, plain)).toBe(200)
  expect(await status(root, organization)).toBe(200)
  expect(await status(root, organizationOf({ website: "javascript:alert(1)" }))).toBe(400)
  expect(await status(root, organizationOf({ representative: "Example" }))).toBe(400)
  // 入れていない組織の応答には、項目が現れない。
  expect((await read<{ data: Json[] }>(`${root}?id=${plain.id}`)).data[0]).not.toHaveProperty(
    "website",
  )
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

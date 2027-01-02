import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"

const root = "affiliations"
const features = "person,organization,affiliation"
const everything = [
  "person:read",
  "person:write",
  "organization:read",
  "organization:write",
  "affiliation:read",
  "affiliation:write",
  "affiliation:note:read",
  "affiliation:note:write",
]

type Json = Record<string, unknown>

async function setup(permissions = everything) {
  const api = await employedApiFixture("/external/", features, permissions)
  const status = async (path: string, body?: unknown, key?: string) =>
    (await api.call(path, body, key)).status
  const failure = async (path: string, body: unknown) => {
    const response = await api.call(path, body)
    const { error } = (await response.json()) as { error?: string }
    return { status: response.status, message: error }
  }
  const read = async <T = Json>(path: string) => {
    const response = await api.call(path)
    expect(response.status).toBe(200)
    return (await response.json()) as T
  }
  return { ...api, status, failure, read }
}

const personOf = () => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Alex Example",
  kana: null,
  status: "active",
  reason: "Exchanged cards",
})

const organizationOf = (name = "Example Holdings") => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name,
  aliases: [],
  corporate_number: null,
  status: "active",
  reason: "Register",
})

const departmentOf = (organization_id: string, starts_on: string, ends_on: string | null) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  organization_id,
  periods: [{ starts_on, ends_on, name: "Sales", parent_id: null }],
  ending: ends_on === null ? null : { type: "closed" },
  reason: "Register",
})

const affiliationOf = (
  person_id: string,
  organization_id: string,
  extra: Json = {},
): Json & { id: string } => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  person_id,
  organization_id,
  department_id: null,
  title: "Manager",
  starts_on: "2026-04-01",
  ends_on: null,
  ending: null,
  status: "active",
  reason: "Exchanged cards",
  ...extra,
})

/** 人物と組織を一つずつ記録する。 */
async function seed(status: (path: string, body?: unknown) => Promise<number>) {
  const person = personOf()
  const organization = organizationOf()
  expect(await status("people", person)).toBe(200)
  expect(await status("organizations", organization)).toBe(200)
  return { person, organization }
}

test("所属は機能と、所属、人物、組織の参照の権限を求め、メモを書くにはメモを読む権限も求める", async () => {
  const { call, status, grant } = await setup(["affiliation:read"])
  expect((await call(root, undefined, undefined, "person,organization")).status).toBe(404)
  // 人物と組織の機能が無ければ、前提の機能の検査で所属の機能も無効になる。
  expect((await call(root, undefined, undefined, "affiliation")).status).toBe(404)
  expect(await status(root)).toBe(403)
  await grant("person:read").run()
  expect(await status(root)).toBe(403)
  await grant("organization:read").run()
  expect(await status(root)).toBe(200)
  await grant("person:write").run()
  await grant("organization:write").run()
  const { person, organization } = await seed(status)
  const affiliation = affiliationOf(person.id, organization.id)
  expect(await status(root, affiliation)).toBe(403)
  await grant("affiliation:write").run()
  expect(await status(root, affiliation)).toBe(200)
  const note = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    affiliation_id: affiliation.id,
    body: "Prefers email",
    status: "active",
    reason: "Meeting",
  }
  const notes = `${root}/${affiliation.id}/notes`
  await grant("affiliation:note:write").run()
  expect(await status(notes, note)).toBe(403)
  await grant("affiliation:note:read").run()
  expect(await status(notes, note)).toBe(200)
})

test("同じ人物、組織、部署の期間は重ねず、兼任は認め、再送は同じ版を返す", async () => {
  const { status, failure, read, call, db, person: actor } = await setup()
  const { person, organization } = await seed(status)
  const other = organizationOf("Example Partners")
  expect(await status("organizations", other)).toBe(200)
  expect(await failure(root, affiliationOf(crypto.randomUUID(), organization.id))).toMatchObject({
    status: 404,
    message: "person_not_found",
  })
  expect(await failure(root, affiliationOf(person.id, crypto.randomUUID()))).toMatchObject({
    status: 404,
    message: "organization_not_found",
  })
  const first = affiliationOf(person.id, organization.id)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(root, first, key)).json()).toEqual({ id: first.id, revision: 1 })
  }
  expect(await status(root, { ...first, title: "Director" }, key)).toBe(409)
  const overlapping = affiliationOf(person.id, organization.id, { starts_on: "2026-06-01" })
  expect(await failure(root, overlapping)).toMatchObject({
    status: 409,
    message: "affiliation_overlap",
  })
  // 別の組織の所属は兼任として並べられる。
  expect(await status(root, affiliationOf(person.id, other.id))).toBe(200)
  // 組織と人物は最初の版から変えない。
  expect(
    await failure(root, { ...first, expected_revision: 1, organization_id: other.id }),
  ).toMatchObject({ status: 409, message: "affiliation_subject_fixed" })
  // 終了日と終わり方は一緒に記録する。
  expect(await status(root, { ...first, expected_revision: 1, ends_on: "2026-06-01" })).toBe(400)
  const left = {
    ...first,
    expected_revision: 1,
    ends_on: "2026-06-01",
    ending: { type: "left" },
    reason: "Left the company",
  }
  expect(await status(root, left)).toBe(200)
  expect(await status(root, left)).toBe(409)
  // 半開区間なので、終了日に始まる所属は重ならない。
  expect(await status(root, overlapping)).toBe(200)
  const listed = await read<{ data: Json[] }>(`${root}?person_id=${person.id}`)
  expect(listed.data).toHaveLength(3)
  const history = await read<{ data: Json[] }>(`${root}?id=${first.id}&history=true`)
  expect(history.data.map((row) => [row.revision, row.ends_on])).toEqual([
    [2, "2026-06-01"],
    [1, null],
  ])
  // 同時の保存で読みの検査をすり抜けても、データベースが重なりを拒否する。
  const racing = affiliationOf(person.id, organization.id, { starts_on: "2026-07-01" })
  await expect(
    db
      .prepare(
        "INSERT INTO affiliation_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,1,?,?,?,?,?)",
      )
      .bind(
        racing.id,
        actor.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(racing),
      )
      .run(),
  ).rejects.toThrow(/affiliation_overlap/)
})

test("開始日が分からない所属を null で記録し、始まりの無い期間として重なりを断り、後の版で開始日を入れる", async () => {
  const { status, failure, read, db, person: actor } = await setup()
  const { person, organization } = await seed(status)
  const unknownStart = affiliationOf(person.id, organization.id, { starts_on: null })
  expect(await status(root, unknownStart)).toBe(200)
  expect(await read<{ data: Json[] }>(`${root}?id=${unknownStart.id}`)).toMatchObject({
    data: [{ id: unknownStart.id, revision: 1, starts_on: null, ends_on: null }],
  })
  // 始まりが分からないので、前に終わった所属とも重なる。
  const earlier = affiliationOf(person.id, organization.id, {
    starts_on: "2020-04-01",
    ends_on: "2021-04-01",
    ending: { type: "left" },
  })
  expect(await failure(root, earlier)).toMatchObject({
    status: 409,
    message: "affiliation_overlap",
  })
  const insert = (snapshot: Json) =>
    db
      .prepare(
        "INSERT INTO affiliation_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,1,?,?,?,?,?)",
      )
      .bind(
        snapshot.id,
        actor.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        new Date().toISOString(),
        JSON.stringify(snapshot),
      )
      .run()
  await expect(insert(earlier)).rejects.toThrow(/affiliation_overlap/)
  // 終わった後は、終了日に始まる所属を並べられる。
  const left = {
    ...unknownStart,
    expected_revision: 1,
    ends_on: "2026-06-01",
    ending: { type: "left" },
  }
  expect(await status(root, left)).toBe(200)
  const next = affiliationOf(person.id, organization.id, { starts_on: "2026-06-01" })
  expect(await status(root, next)).toBe(200)
  // 開始日が分かれば、次の版で入れる。その前に終わった所属も記録できるようになる。
  expect(await status(root, { ...left, expected_revision: 2, starts_on: "2026-04-01" })).toBe(200)
  expect(await status(root, earlier)).toBe(200)
  // 開始日の項目を省くことと、部署を指す所属の開始日を空にすることは断る。
  const { starts_on: _starts, ...omitted } = affiliationOf(person.id, organization.id)
  expect(await status(root, omitted)).toBe(400)
  const department = departmentOf(organization.id, "2020-04-01", null)
  expect(await status(`organizations/${organization.id}/departments`, department)).toBe(200)
  const placed = affiliationOf(person.id, organization.id, {
    department_id: department.id,
    starts_on: null,
  })
  expect(await status(root, placed)).toBe(400)
  await expect(insert(placed)).rejects.toThrow(/CHECK constraint failed/)
})

test("終わった日が分からない所属を、終わり方だけで記録し、同じ所へ戻った後の所属も足せる", async () => {
  const { status, failure, read } = await setup()
  const { person, organization } = await seed(status)
  const working = affiliationOf(person.id, organization.id, { starts_on: "2020-04-01" })
  expect(await status(root, working)).toBe(200)
  const returned = affiliationOf(person.id, organization.id, { starts_on: "2026-04-01" })
  expect(await failure(root, returned)).toMatchObject({
    status: 409,
    message: "affiliation_overlap",
  })
  const over = { ...working, expected_revision: 1, ending: { type: "left" } }
  expect(
    await status(root, { ...over, ending: { type: "transferred", next_id: returned.id } }),
  ).toBe(400)
  const key = crypto.randomUUID()
  expect(await status(root, over, key)).toBe(200)
  expect(await status(root, over, key)).toBe(200)
  expect(await status(root, returned)).toBe(200)
  expect(await read<{ data: Json[] }>(`${root}?id=${working.id}`)).toMatchObject({
    data: [{ revision: 2, ends_on: null, ending: { type: "left" } }],
  })
  // 日が分かって入れると、ほかの所属との重なりを確かめる。
  expect(
    await failure(root, { ...over, expected_revision: 2, ends_on: "2026-05-01" }),
  ).toMatchObject({ status: 409, message: "affiliation_overlap" })
  expect(await status(root, { ...over, expected_revision: 2, ends_on: "2025-04-01" })).toBe(200)
})

test("部署を指す所属は、その組織の部署が存在した期間に含まれ、異動先は同じ組織の終了日に始まる所属に限る", async () => {
  const { status, failure, read } = await setup()
  const { person, organization } = await seed(status)
  const other = organizationOf("Example Partners")
  expect(await status("organizations", other)).toBe(200)
  const departments = (id: string) => `organizations/${id}/departments`
  const sales = departmentOf(organization.id, "2026-04-01", "2027-04-01")
  const support = departmentOf(organization.id, "2026-04-01", null)
  const elsewhere = departmentOf(other.id, "2026-04-01", null)
  expect(await status(departments(organization.id), sales)).toBe(200)
  expect(await status(departments(organization.id), support)).toBe(200)
  expect(await status(departments(other.id), elsewhere)).toBe(200)
  expect(
    await failure(root, affiliationOf(person.id, organization.id, { department_id: elsewhere.id })),
  ).toMatchObject({ status: 404, message: "department_not_found" })
  expect(
    await failure(
      root,
      affiliationOf(person.id, organization.id, {
        department_id: sales.id,
        starts_on: "2026-05-01",
      }),
    ),
  ).toMatchObject({ status: 409, message: "affiliation_department_period_uncovered" })
  const next = affiliationOf(person.id, organization.id, {
    department_id: support.id,
    starts_on: "2026-10-01",
  })
  expect(await status(root, next)).toBe(200)
  const moved = affiliationOf(person.id, organization.id, {
    department_id: sales.id,
    starts_on: "2026-05-01",
    ends_on: "2026-09-01",
    ending: { type: "transferred", next_id: next.id },
  })
  expect(await failure(root, moved)).toMatchObject({
    status: 409,
    message: "affiliation_transfer_target_invalid",
  })
  const transferred = { ...moved, ends_on: "2026-10-01" }
  expect(await status(root, transferred)).toBe(200)
  // 部署の無い所属と部署の所属は別のものとして並べられる。
  expect(await status(root, affiliationOf(person.id, organization.id))).toBe(200)
  const listed = await read<{ data: Json[] }>(`${root}?department_id=${support.id}`)
  expect(listed.data.map((row) => row.id)).toEqual([next.id])
  // 人物の版は所属を足しても増えない。
  const people = await read<{ data: Json[] }>(`people?id=${person.id}&history=true`)
  expect(people.data).toHaveLength(1)
})

test("決裁の流れでの役割は、記録した人、根拠、確かめた日とともに残し、取り消した所属には足さない", async () => {
  const { status, failure, read, db, person: actor, call } = await setup()
  const { person, organization } = await seed(status)
  const affiliation = affiliationOf(person.id, organization.id)
  expect(await status(root, affiliation)).toBe(200)
  const roles = `${root}/${affiliation.id}/roles`
  const roleOf = (extra: Json = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    affiliation_id: affiliation.id,
    role: "approver",
    evidence: "business_card",
    checked_on: "2026-04-10",
    status: "active",
    reason: "Exchanged cards",
    ...extra,
  })
  const approver = roleOf()
  expect(await status(roles, approver)).toBe(200)
  expect(await status(roles, { ...roleOf(), affiliation_id: crypto.randomUUID() })).toBe(400)
  expect(await failure(roles, roleOf())).toMatchObject({
    status: 409,
    message: "affiliation_role_taken",
  })
  expect(await failure(roles, roleOf({ role: "user", checked_on: "2999-01-01" }))).toMatchObject({
    status: 409,
    message: "affiliation_role_checked_in_future",
  })
  expect(await status(roles, roleOf({ role: "influencer", evidence: "inferred" }))).toBe(200)
  const listed = await read<{ data: Json[] }>(roles)
  expect(listed.data).toHaveLength(2)
  expect(listed.data.find((row) => row.id === approver.id)).toMatchObject({
    actor_account_id: actor.accountId,
    evidence: "business_card",
    checked_on: "2026-04-10",
  })
  const notes = `${root}/${affiliation.id}/notes`
  const note = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    affiliation_id: affiliation.id,
    body: "Prefers a morning call",
    status: "active",
    reason: "Meeting",
  }
  expect(await status(notes, note)).toBe(200)
  expect(await read<{ data: Json[] }>(notes)).toMatchObject({ data: [{ body: note.body }] })
  const log = await db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action='affiliation_note.records.read' AND actor_account_id=?",
    )
    .bind(actor.accountId)
    .first<string>("metadata_json")
  expect(JSON.parse(log ?? "null")).toMatchObject({ records: [{ id: note.id, revision: 1 }] })
  expect(log).not.toContain(note.body)
  const voided = { ...affiliation, expected_revision: 1, status: "voided", reason: "Mistake" }
  expect(await status(root, voided)).toBe(200)
  expect(await failure(root, { ...voided, expected_revision: 2 })).toMatchObject({
    status: 409,
    message: "affiliation_voided",
  })
  expect(await failure(roles, roleOf({ role: "user" }))).toMatchObject({
    status: 409,
    message: "affiliation_voided",
  })
  expect((await call(roles, { ...approver, expected_revision: 1, role: "user" })).status).toBe(409)
})

test("所属、役割、メモは理由を省いて書けて消せ、重なりの検査は残り、指す記録が残る間は消さない", async () => {
  const { status, failure, db, call } = await setup()
  const remove = (path: string, revision: number) => deleteRecord(call, path, revision)
  const { person, organization } = await seed(status)
  const { reason: _reason, ...affiliation } = affiliationOf(person.id, organization.id)
  expect(await status(root, affiliation)).toBe(200)
  expect(await status(root, { ...affiliation, expected_revision: 1, title: "Director" })).toBe(200)
  // 理由を省いても、同じ人物と組織の期間の重なりは断る。
  expect(await failure(root, affiliationOf(person.id, organization.id))).toMatchObject({
    status: 409,
  })
  const roles = `${root}/${affiliation.id}/roles`
  const notes = `${root}/${affiliation.id}/notes`
  const role = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    affiliation_id: affiliation.id,
    role: "approver",
    evidence: "business_card",
    checked_on: "2026-04-10",
    status: "active",
  }
  const note = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    affiliation_id: affiliation.id,
    body: "Prefers a morning call",
    status: "active",
  }
  expect(await status(roles, role)).toBe(200)
  expect(await status(notes, note)).toBe(200)

  const path = `${root}/${affiliation.id}`
  expect(await remove(path, 2)).toMatchObject({ status: 409, error: "affiliation_referenced" })
  expect(await remove(`people/${person.id}`, 1)).toMatchObject({
    status: 409,
    error: "person_referenced",
  })
  expect(await remove(`organizations/${organization.id}`, 1)).toMatchObject({
    status: 409,
    error: "organization_referenced",
  })
  // 別の所属の経路からは無い記録として扱う。
  const other = crypto.randomUUID()
  expect((await remove(`${root}/${other}/roles/${role.id}`, 1)).status).toBe(404)
  expect((await remove(`${root}/${other}/notes/${note.id}`, 1)).status).toBe(404)
  expect(await remove(`${roles}/${role.id}`, 2)).toMatchObject({
    status: 409,
    error: "affiliation_role_revision_conflict",
  })
  expect((await remove(`${roles}/${role.id}`, 1)).status).toBe(200)
  expect((await remove(`${notes}/${note.id}`, 1)).status).toBe(200)
  expect(await remove(path, 1)).toMatchObject({
    status: 409,
    error: "affiliation_revision_conflict",
  })
  expect(await remove(path, 2)).toMatchObject({
    status: 200,
    body: { id: affiliation.id, deleted_revisions: 2 },
  })
  expect((await remove(path, 2)).status).toBe(404)
  // 所属が消えれば、人物と組織も消せる。
  expect((await remove(`people/${person.id}`, 1)).status).toBe(200)
  expect((await remove(`organizations/${organization.id}`, 1)).status).toBe(200)
  expect(await countAuditEvents(db, "affiliation.record.deleted", affiliation.id)).toBe(1)
  expect(await countAuditEvents(db, "affiliation_role.record.deleted", role.id)).toBe(1)
  expect(await countAuditEvents(db, "affiliation_note.record.deleted", note.id)).toBe(1)
})

test("所属を消す権限が無ければ断る", async () => {
  const { call } = await setup(["affiliation:read", "affiliation:note:read"])
  const id = crypto.randomUUID()
  expect((await deleteRecord(call, `${root}/${id}`, 1)).status).toBe(403)
  expect((await deleteRecord(call, `${root}/${id}/roles/${crypto.randomUUID()}`, 1)).status).toBe(
    403,
  )
  expect((await deleteRecord(call, `${root}/${id}/notes/${crypto.randomUUID()}`, 1)).status).toBe(
    403,
  )
})

test("登録していない部署の名前を残し、知らない利用側の保存では消えず、登録した部署とは一緒に持てない", async () => {
  const { call, status, read } = await setup()
  const { person, organization } = await seed(status)
  const unnamed = affiliationOf(person.id, organization.id)
  const affiliation = { ...unnamed, department_name: "Sales Planning" }
  const department = departmentOf(organization.id, "2026-04-01", null)
  expect(await status(`organizations/${organization.id}/departments`, department)).toBe(200)
  expect(await status(root, { ...affiliation, department_id: department.id })).toBe(400)
  expect(await status(root, affiliation)).toBe(200)

  const unaware = { ...unnamed, expected_revision: 1, title: "Director" }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await (await call(root, unaware, key)).json()).toEqual({
      id: affiliation.id,
      revision: 2,
    })
  }
  const latest = async () => (await read<{ data: Json[] }>(`${root}?id=${affiliation.id}`)).data[0]
  expect(await latest()).toMatchObject({ title: "Director", department_name: "Sales Planning" })
  expect(await status(root, { ...unaware, expected_revision: 2, department_name: null })).toBe(200)
  expect(await latest()).toMatchObject({ department_name: null, revision: 3 })
})

test("異動した日には新所属だけを連絡先の候補とし、旧所属を指定すれば当時の連絡先も読める", async () => {
  const { call } = await employedApiFixture("/external/", features + ",contact", [
    ...everything,
    "contact:read",
    "contact:write",
  ])
  const status = async (path: string, body?: unknown) => (await call(path, body)).status
  const { person, organization } = await seed(status)
  const next = affiliationOf(person.id, organization.id, { starts_on: "2026-10-01" })
  const previous = affiliationOf(person.id, organization.id, {
    ends_on: "2026-10-01",
    ending: { type: "transferred", next_id: next.id },
  })
  for (const entry of [next, previous]) {
    expect(await status(root, entry)).toBe(200)
    expect(
      await status("contacts", {
        id: crypto.randomUUID(),
        expected_revision: 0,
        owner: { type: "affiliation", affiliation_id: entry.id },
        channel: { type: "email", address: entry === next ? "new@example.com" : "old@example.com" },
        purpose: "work",
        valid_from: null,
        valid_until: null,
        marketing_email: null,
        status: "active",
        reason: "New contact",
      }),
    ).toBe(200)
  }
  const contacts = async (query: string) => (await call("contacts?" + query)).json()
  const forPerson = `person_id=${person.id}&usable_on=`
  const old = { data: [{ owner: { affiliation_id: previous.id } }] }
  expect(await contacts(forPerson + "2026-09-30")).toMatchObject(old)
  expect(await contacts(forPerson + "2026-10-01")).toMatchObject({
    data: [{ owner: { affiliation_id: next.id } }],
  })
  expect(await contacts("affiliation_id=" + previous.id)).toMatchObject(old)
  expect(await status("contacts?usable_on=2026-10-01")).toBe(400)
})

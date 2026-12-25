import { expect, test } from "vitest"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"

const permissions = ["lead:read", "lead:write"]

type Json = Record<string, unknown>
type Page = { data: Json[]; next_after: string | null; next_offset: number | null }

async function setup(granted: string[] = permissions) {
  const api = await employedApiFixture("/", "lead,organization,person", granted)
  const save = async (body: Json, key?: string) => {
    const response = await api.call("marketing/leads", body, key)
    return { status: response.status, ...((await response.json()) as Json) }
  }
  const list = async (query = "") => {
    const response = await api.call(`marketing/leads?${query}`)
    expect(response.status).toBe(200)
    return (await response.json()) as Page
  }
  const remove = (id: string, revision: number) =>
    deleteRecord(api.call, `marketing/leads/${id}`, revision)
  return { ...api, save, list, remove }
}

test("機能と権限を求め、読んだ識別子と版だけを監査に残し、残せなければ開示しない", async () => {
  const { call, save, list, grant, db } = await setup([])
  const lead = leadOf({
    person_name: "Alex Example",
    phone: "03-0000-0000",
    email: "you@example.com",
  })
  expect((await call("marketing/leads", undefined, undefined, "organization")).status).toBe(404)
  expect((await call("marketing/leads")).status).toBe(403)
  await grant("lead:read").run()
  expect(await list()).toEqual({ data: [], next_after: null, next_offset: null })
  expect((await save(lead)).status).toBe(403)
  await grant("lead:write").run()
  expect(await save(lead)).toEqual({ status: 200, id: lead.id, revision: 1 })

  const read = await list("search=alex&phone=0300000000&email=YOU@example.com")
  expect(read.data).toMatchObject([
    { record_id: lead.id, revision: 1, person_name: "Alex Example" },
  ])
  const log = async () =>
    (
      await db
        .prepare(
          "SELECT action || coalesce(metadata_json,'') || coalesce(before_json,'') || coalesce(after_json,'') AS detail FROM system_audit_events WHERE action LIKE 'lead.%' ORDER BY rowid",
        )
        .all<{ detail: string }>()
    ).results.map((row) => row.detail)
  const disclosed = (await log()).findLast((detail) => detail.startsWith("lead.records.read"))
  expect(disclosed).toContain(lead.id)
  expect((await log()).join()).not.toMatch(/alex|0000-0000|0300000000|you@example/i)

  await db
    .prepare(
      "CREATE TRIGGER block_lead_reads BEFORE INSERT ON system_audit_events WHEN NEW.action='lead.records.read' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run()
  const failed = await call(`marketing/leads?id=${lead.id}`)
  expect(failed.status).toBe(503)
  expect(await failed.text()).not.toContain("Alex Example")
})

test("会社名だけのリードを作って直し、履歴を残し、古い版と違う内容の再送を断る", async () => {
  const { save, list, call } = await setup()
  const lead = leadOf()
  const key = crypto.randomUUID()
  expect(await save(lead, key)).toEqual({ status: 200, id: lead.id, revision: 1 })
  expect(await save(lead, key)).toEqual({ status: 200, id: lead.id, revision: 1 })
  expect(await save({ ...lead, note: "Other" }, key)).toMatchObject({
    status: 409,
    error: "idempotency_key_reused",
  })

  const working = { ...lead, expected_revision: 1, status: "working", phone: "０３-0000-0000" }
  expect(await save(working)).toMatchObject({ status: 200, revision: 2 })
  expect(await save({ ...lead, expected_revision: 1 })).toMatchObject({
    status: 409,
    error: "lead_revision_conflict",
  })

  // 同じ版を前提にした二つの訂正は、どちらか一つだけが次の版になる。
  const edits = await Promise.all(
    ["First", "Second"].map((note) => save({ ...working, expected_revision: 2, note })),
  )
  expect(new Set(edits.map((edit) => edit.status))).toEqual(new Set([200, 409]))

  const history = await list(`id=${lead.id}&history=true&limit=2`)
  expect(history.data.map((row) => [row.revision, row.phone])).toEqual([
    [3, "03-0000-0000"],
    [2, "03-0000-0000"],
  ])
  expect(history).toMatchObject({ next_after: null, next_offset: 2 })
  expect(await list(`id=${lead.id}&history=true&limit=2&offset=2`)).toMatchObject({
    data: [{ revision: 1, status: "new" }],
    next_offset: null,
  })

  // 省いた項目を空とみなさず、形の違う入力を断る。
  const { phone: _phone, ...partial } = working
  for (const body of [
    partial,
    { ...lead, company_name: null },
    { ...lead, status: "excluded" },
    { ...lead, note: "a".repeat(20_000) },
  ]) {
    expect((await call("marketing/leads", body)).status).toBe(400)
  }
})

test("一覧は最後の識別子から続け、担当の決まっていないリードを選べる", async () => {
  const { save, list, call, person } = await setup()
  const leads = [person.employeeId, null, null].map((owner) => leadOf({ owner_employee_id: owner }))
  for (const lead of leads) {
    expect(await save(lead)).toMatchObject({ status: 200 })
  }
  const ids = leads.map((lead) => lead.id).toSorted()
  const first = await list("limit=2")
  expect(first.data.map((row) => row.id)).toEqual(ids.slice(0, 2))
  expect(first).toMatchObject({ next_after: ids[1], next_offset: null })
  const rest = await list(`limit=2&after=${first.next_after}`)
  expect(rest.data.map((row) => row.id)).toEqual(ids.slice(2))
  expect(rest.next_after).toBeNull()

  expect((await list("unassigned=true")).data).toHaveLength(2)
  expect((await list(`owner_employee_id=${person.employeeId}`)).data).toHaveLength(1)
  for (const query of [
    `unassigned=true&owner_employee_id=${person.employeeId}`,
    "offset=10",
    `id=${ids[0]}&history=true&after=${ids[0]}`,
  ]) {
    expect((await call(`marketing/leads?${query}`)).status).toBe(400)
  }
})

test("担当者は在籍、組織と人物は記録と参照の権限を確かめ、リードが指す組織と人物は消さない", async () => {
  const { call, save, list, grant } = await setup([
    ...permissions,
    "organization:write",
    "person:write",
  ])
  expect(await save(leadOf({ owner_employee_id: "unknown" }))).toMatchObject({
    status: 409,
    error: "lead_owner_unavailable",
  })
  const party = { expected_revision: 0, name: "Alex Example", status: "active" }
  for (const [type, path, fields] of [
    ["organization", "external/organizations", { aliases: [], corporate_number: null }],
    ["person", "external/people", { kana: null }],
  ] as const) {
    const id = crypto.randomUUID()
    const lead = leadOf({ [`${type}_id`]: id })
    expect(await save(lead)).toMatchObject({ status: 403, error: `${type}_reference_forbidden` })
    await grant(`${type}:read`).run()
    expect(await save(lead)).toMatchObject({ status: 409, error: `lead_${type}_unavailable` })
    expect((await call(path, { ...party, ...fields, id })).status).toBe(200)
    expect(await save(lead)).toMatchObject({ status: 200 })
    expect((await list(`${type}_id=${id}`)).data).toMatchObject([{ id: lead.id }])
    expect(await deleteRecord(call, `${path}/${id}`, 1)).toMatchObject({
      status: 409,
      error: `${type}_referenced`,
    })
  }
})

test("取引を始めた状態には、取引開始でなければできない", async () => {
  const { call, save, list } = await setup()
  const lead = leadOf()
  const converted = { ...lead, status: "converted" }
  expect(await save(converted)).toMatchObject({ status: 409, error: "lead_conversion_required" })
  expect(await save(lead)).toMatchObject({ status: 200 })
  expect(await save({ ...converted, expected_revision: 1 })).toMatchObject({
    status: 409,
    error: "lead_conversion_required",
  })
  // 始めた日は取引開始が決めるので、入力では受けない。
  const dated = { ...lead, expected_revision: 1, converted_on: "2027-04-01" }
  expect((await call("marketing/leads", dated)).status).toBe(400)
  expect((await list("status=converted")).data).toEqual([])
})

test("重複は残した方を指して対象外にし、残した方は重複にも削除もできない", async () => {
  const { save, list, remove } = await setup()
  const survivor = leadOf()
  const other = leadOf()
  const merged = leadOf()
  for (const lead of [survivor, other, merged]) {
    expect(await save(lead)).toMatchObject({ status: 200 })
  }
  const duplicate = (lead: Json, of: string, expected_revision = 1) => ({
    ...lead,
    expected_revision,
    status: "excluded",
    excluded_reason: "duplicate",
    duplicate_of_id: of,
  })
  expect(await save(duplicate(merged, crypto.randomUUID()))).toMatchObject({
    status: 409,
    error: "lead_survivor_unavailable",
  })
  expect(await save(duplicate(merged, survivor.id))).toMatchObject({ status: 200 })
  expect(await save(duplicate(other, merged.id))).toMatchObject({
    status: 409,
    error: "lead_survivor_unavailable",
  })
  expect(await save(duplicate(survivor, other.id))).toMatchObject({
    status: 409,
    error: "lead_referenced",
  })
  expect(await remove(survivor.id, 1)).toMatchObject({ status: 409, error: "lead_referenced" })
  expect((await list(`duplicate_of_id=${survivor.id}`)).data).toMatchObject([
    { id: merged.id, status: "excluded" },
  ])

  // 印を外せば、残した方だったリードも消せる。
  expect(await save({ ...merged, expected_revision: 2 })).toMatchObject({ status: 200 })
  expect(await remove(survivor.id, 1)).toMatchObject({ status: 200 })
})

test("誤って入れたリードは消せ、断られた相手と同意の記録がある相手は消せない", async () => {
  const { save, remove, db } = await setup()
  const mistaken = leadOf({ person_name: "Alex Example", phone: "03-0000-0000" })
  expect(await save(mistaken)).toMatchObject({ status: 200 })
  expect(await save({ ...mistaken, expected_revision: 1, note: "Wrong list" })).toMatchObject({
    status: 200,
  })
  expect(await remove(mistaken.id, 1)).toMatchObject({
    status: 409,
    error: "lead_revision_conflict",
  })
  expect(await remove(mistaken.id, 2)).toMatchObject({
    status: 200,
    body: { id: mistaken.id, deleted_revisions: 2 },
  })
  expect(await remove(mistaken.id, 2)).toMatchObject({ status: 404, error: "lead_not_found" })
  expect(await countAuditEvents(db, "lead.record.deleted", mistaken.id)).toBe(1)

  const refusal = { on: "2027-04-01", evidence: { kind: "verbal", reference: null } }
  for (const kept of [
    { call_refusal: { on: "2027-04-01", note: "No sales calls" } },
    { marketing_email: { consent: null, refusal } },
    {
      status: "excluded",
      excluded_reason: "refused",
      call_refusal: { on: "2027-04-01", note: null },
    },
  ] as Json[]) {
    const lead = { ...leadOf(), ...kept }
    expect(await save(lead)).toMatchObject({ status: 200 })
    expect(await remove(lead.id, 1)).toMatchObject({ status: 409, error: "lead_consent_retained" })
  }
  const called = { ...leadOf(), call_refusal: { on: "2027-04-01", note: null } }
  expect(await save(called)).toMatchObject({ status: 200 })
  expect(await save({ ...called, expected_revision: 1, call_refusal: null })).toMatchObject({
    status: 409,
    error: "lead_call_refusal_removed",
  })

  // 対象外から戻しても、重複にしても、断られたことは残る。
  expect(await save({ ...leadOf(), status: "excluded", excluded_reason: "refused" })).toMatchObject(
    { status: 400 },
  )
  expect(await save({ ...called, expected_revision: 1, status: "working" })).toMatchObject({
    status: 200,
  })
  expect(await remove(called.id, 2)).toMatchObject({ status: 409, error: "lead_consent_retained" })
  const survivor = leadOf()
  expect(await save(survivor)).toMatchObject({ status: 200 })
  const duplicate = {
    ...called,
    expected_revision: 2,
    status: "excluded",
    excluded_reason: "duplicate",
    duplicate_of_id: survivor.id,
  }
  expect(await save(duplicate)).toMatchObject({ status: 409, error: "lead_survivor_lacks_refusal" })
  expect(
    await save({ ...survivor, expected_revision: 1, call_refusal: called.call_refusal }),
  ).toMatchObject({ status: 200 })
  expect(await save(duplicate)).toMatchObject({ status: 200, revision: 3 })
})

test("会社名の読みとFAXの番号で探せ、FAXを断られた記録は省いた版でも消せず、持つリードは消さない", async () => {
  const { save, list, remove } = await setup()
  const fax_refusal = { on: "2027-04-01", note: "Stop sending" }
  const lead = {
    ...leadOf({ fax: "０３ー００００ー０００１" }),
    company_name_kana: "エグザンプルホールディングス",
    fax_refusal,
  }
  expect(await save(lead)).toMatchObject({ status: 200 })
  expect(await save(leadOf({ phone: "03-0000-0001" }))).toMatchObject({ status: 200 })
  for (const query of ["search=ホールディングス", "fax=0300000001"]) {
    expect((await list(query)).data).toMatchObject([{ id: lead.id, fax_refusal }])
  }

  const { fax_refusal: _refusal, company_name_kana: _kana, ...omitted } = lead
  expect(await save({ ...omitted, expected_revision: 1 })).toMatchObject({
    status: 409,
    error: "lead_fax_refusal_removed",
  })
  const refused = { status: "excluded", excluded_reason: "refused", fax_refusal }
  expect(await save({ ...omitted, expected_revision: 1, ...refused })).toMatchObject({
    status: 200,
  })
  expect((await list(`id=${lead.id}`)).data).toMatchObject([
    { revision: 2, company_name_kana: "エグザンプルホールディングス" },
  ])
  expect(await remove(lead.id, 2)).toMatchObject({ status: 409, error: "lead_consent_retained" })
})

test("メールが届かなかった日は、日本の今日より後を断り、同じアドレスの版だけが引き継ぐ", async () => {
  const { save, list, call } = await setup()
  const lead = leadOf({ email: "you@example.com" })
  const bounced = { ...lead, email_undeliverable_on: "2027-04-02" }
  const saveAt = (now: string) =>
    call("marketing/leads", bounced, undefined, undefined, undefined, undefined, now)

  // 日本では、協定世界時の15時に日付が変わる。
  const early = await saveAt("2027-04-01T14:59:59.000Z")
  expect([early.status, await early.json()]).toMatchObject([
    409,
    { error: "lead_undeliverable_in_future" },
  ])
  expect((await saveAt("2027-04-01T15:00:00.000Z")).status).toBe(200)

  expect(await save({ ...lead, expected_revision: 1, note: "Called" })).toMatchObject({
    status: 200,
  })
  expect(await save({ ...lead, expected_revision: 2, email: "me@example.com" })).toMatchObject({
    status: 200,
  })
  const history = await list(`id=${lead.id}&history=true`)
  expect(history.data.map((row) => row.email_undeliverable_on)).toEqual([
    null,
    "2027-04-02",
    "2027-04-02",
  ])
})

test("リードを変える権限が無ければ、消すことも断る", async () => {
  const { remove } = await setup(["lead:read"])
  expect(await remove(crypto.randomUUID(), 1)).toMatchObject({ status: 403 })
})

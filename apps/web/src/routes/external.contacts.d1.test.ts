import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"

const features = "person,organization,affiliation,contact"
const readers = ["person:read", "organization:read", "affiliation:read"]
const writers = ["person:write", "organization:write", "affiliation:write"]

type Json = Record<string, unknown>

async function setup(permissions: string[]) {
  const api = await employedApiFixture("/external/", features, [...writers, ...permissions])
  const status = async (path: string, body?: unknown, key?: string) =>
    (await api.call(path, body, key)).status
  const failure = async (path: string, body: unknown) => {
    const response = await api.call(path, body)
    const { error } = (await response.json()) as { error?: string }
    return { status: response.status, error }
  }
  const read = async <T = Json>(path: string) => {
    const response = await api.call(path)
    expect(response.status).toBe(200)
    return (await response.json()) as T
  }
  return { ...api, status, failure, read }
}

const contactOf = (owner: Json, extra: Json = {}): Json & { id: string } => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  owner,
  channel: { type: "email", address: "you@example.com" },
  purpose: "work",
  valid_from: null,
  valid_until: null,
  marketing_email: null,
  status: "active",
  reason: "Exchanged cards",
  ...extra,
})

/** 持ち主の識別子を、記録されていないものに差し替える。部署は組織を残して部署だけを差し替える。 */
const missing = (owner: Json): Json => {
  const key = { person: "person_id", affiliation: "affiliation_id" }[owner.type as string]
  if (key) {
    return { ...owner, [key]: crypto.randomUUID() }
  }
  if (owner.type === "organization") {
    return { ...owner, organization_id: crypto.randomUUID() }
  }
  return { ...owner, department_id: crypto.randomUUID() }
}

/** 人物と組織と、人物の組織への所属を一つずつ記録する。 */
async function seed(status: (path: string, body?: unknown) => Promise<number>) {
  const person = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Alex Example",
    kana: null,
    status: "active",
    reason: "Exchanged cards",
  }
  const organization = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Holdings",
    aliases: [],
    corporate_number: null,
    status: "active",
    reason: "Register",
  }
  const affiliation = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    person_id: person.id,
    organization_id: organization.id,
    department_id: null,
    title: null,
    starts_on: "2026-04-01",
    ends_on: null,
    ending: null,
    status: "active",
    reason: "Exchanged cards",
  }
  expect(await status("people", person)).toBe(200)
  expect(await status("organizations", organization)).toBe(200)
  expect(await status("affiliations", affiliation)).toBe(200)
  return { person, organization, affiliation }
}

test("連絡先は機能と、連絡先、人物、組織、所属の参照の権限を求め、読んだ識別子と版だけを監査に残す", async () => {
  const { call, status, grant, db, role, read, person: actor } = await setup([])
  const without = (enabled: string) => call("contacts", undefined, undefined, enabled)
  expect((await without("person,organization,affiliation")).status).toBe(404)
  // 連絡先の前提の機能が欠ければ、連絡先も無効になる。
  expect((await without("person,organization,contact")).status).toBe(404)
  await grant("contact:read").run()
  expect(await status("contacts")).toBe(403)
  for (const key of readers) {
    await grant(key).run()
  }
  expect(await status("contacts")).toBe(200)
  const { person } = await seed(status)
  const contact = contactOf({ type: "person", person_id: person.id })
  expect(await status("contacts", contact)).toBe(403)
  await grant("contact:write").run()
  expect(await status("contacts", contact)).toBe(200)
  const history = `contacts?id=${contact.id}&history=true`
  expect(await read(history)).toMatchObject({ data: [{ revision: 1, channel: contact.channel }] })
  const log = await db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action='contact.records.read' AND actor_account_id=? ORDER BY rowid DESC",
    )
    .bind(actor.accountId)
    .first<string>("metadata_json")
  expect(JSON.parse(log ?? "null")).toMatchObject({ records: [{ id: contact.id, revision: 1 }] })
  expect(log).not.toContain("you@example.com")
  await db
    .prepare(
      "CREATE TRIGGER block_contact_reads BEFORE INSERT ON system_audit_events WHEN NEW.action='contact.records.read' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run()
  const failed = await call(history)
  expect(failed.status).toBe(503)
  expect(await failed.text()).not.toContain("you@example.com")
  await db
    .prepare(
      "DELETE FROM system_iam_role_permissions WHERE role_id=? AND permission_key='affiliation:read'",
    )
    .bind(role)
    .run()
  expect(await status("contacts", { ...contact, expected_revision: 1 })).toBe(403)
})

test("連絡先の持ち主は人物、所属、組織、部署のどれか一つで、記録されたものに限り、最初の版から変えない", async () => {
  const { status, failure, read, call } = await setup([...readers, "contact:read", "contact:write"])
  const { person, organization, affiliation } = await seed(status)
  const department = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    organization_id: organization.id,
    periods: [{ starts_on: "2026-04-01", ends_on: null, name: "Sales", parent_id: null }],
    ending: null,
    reason: "Register",
  }
  expect(await status(`organizations/${organization.id}/departments`, department)).toBe(200)
  const owners = [
    { type: "person", person_id: person.id },
    { type: "affiliation", affiliation_id: affiliation.id },
    { type: "organization", organization_id: organization.id },
    { type: "department", organization_id: organization.id, department_id: department.id },
  ]
  for (const owner of owners) {
    expect(await failure("contacts", contactOf(missing(owner)))).toMatchObject({
      status: 404,
      error: "contact_owner_not_found",
    })
  }
  const saved = []
  for (const owner of owners) {
    const contact = contactOf(owner, {
      channel: { type: "phone", number: "+81-3-0000-0000" },
      purpose: "general",
    })
    const key = crypto.randomUUID()
    for (let i = 0; i < 2; i++) {
      expect(await (await call("contacts", contact, key)).json()).toEqual({
        id: contact.id,
        revision: 1,
      })
    }
    expect(await status("contacts", { ...contact, purpose: "billing" }, key)).toBe(409)
    saved.push(contact)
  }
  // 同じ人物の同じアドレスでも、名前やアドレスで一つにまとめず別の記録として残す。
  const first = contactOf(owners[0]!)
  const second = contactOf(owners[0]!)
  expect(await status("contacts", first)).toBe(200)
  expect(await status("contacts", second)).toBe(200)
  const ofPerson = await read<{ data: Json[] }>(`contacts?person_id=${person.id}`)
  expect(ofPerson.data.map((row) => row.id)).toEqual(
    expect.arrayContaining([saved[0]!.id, first.id, second.id]),
  )
  expect(ofPerson.data).toHaveLength(3)
  const ofDepartment = await read<{ data: Json[] }>(
    `contacts?organization_id=${organization.id}&department_id=${department.id}`,
  )
  expect(ofDepartment.data.map((row) => row.id)).toEqual([saved[3]!.id])
  const both = `contacts?person_id=${person.id}&organization_id=${organization.id}`
  expect((await call(both)).status).toBe(400)
  expect(
    await failure("contacts", { ...first, expected_revision: 1, owner: owners[2] }),
  ).toMatchObject({ status: 409, error: "contact_subject_fixed" })
  expect(
    await failure("contacts", {
      ...first,
      expected_revision: 1,
      channel: { type: "phone", number: "+81-3-0000-0000" },
    }),
  ).toMatchObject({ status: 409, error: "contact_subject_fixed" })
  // 有効期間は半開区間で、開始は終了より前に置く。
  const reversed = { valid_from: "2027-01-01", valid_until: "2026-12-01" }
  expect(await status("contacts", { ...first, expected_revision: 1, ...reversed })).toBe(400)
  const voided = { ...first, expected_revision: 1, status: "voided", reason: "Moved" }
  expect(await status("contacts", voided)).toBe(200)
  expect(await failure("contacts", { ...voided, expected_revision: 2 })).toMatchObject({
    status: 409,
    error: "contact_voided",
  })
})

test("宣伝のメールの同意と拒否は日付と根拠とともに残し、消すことも日を前に戻すこともできない", async () => {
  const { status, failure, read } = await setup([...readers, "contact:read", "contact:write"])
  const { person } = await seed(status)
  const owner = { type: "person", person_id: person.id }
  const consent = { on: "2026-05-01", evidence: { kind: "form", reference: "signup-0001" } }
  const contact = contactOf(owner, { marketing_email: { consent, refusal: null } })
  // 電話と住所には宣伝のメールの記録を持たせない。
  const phone = { type: "phone", number: "+81-3-0000-0000" }
  expect(await status("contacts", { ...contact, id: crypto.randomUUID(), channel: phone })).toBe(
    400,
  )
  expect(await status("contacts", contact)).toBe(200)
  const cleared = { ...contact, expected_revision: 1, marketing_email: null }
  expect(await failure("contacts", cleared)).toMatchObject({
    status: 409,
    error: "contact_marketing_record_removed",
  })
  const earlier = {
    ...contact,
    expected_revision: 1,
    marketing_email: { consent: { ...consent, on: "2026-04-01" }, refusal: null },
  }
  expect(await failure("contacts", earlier)).toMatchObject({
    status: 409,
    error: "contact_marketing_record_removed",
  })
  const refusal = { on: "2026-06-01", evidence: { kind: "email", reference: null } }
  const refused = {
    ...contact,
    expected_revision: 1,
    marketing_email: { consent, refusal },
    reason: "Asked to stop",
  }
  expect(await status("contacts", refused)).toBe(200)
  const withdrawn = {
    ...refused,
    expected_revision: 2,
    marketing_email: { consent, refusal: null },
  }
  expect(await failure("contacts", withdrawn)).toMatchObject({
    status: 409,
    error: "contact_marketing_record_removed",
  })
  const history = await read<{ data: Json[] }>(`contacts?id=${contact.id}&history=true`)
  expect(history.data.map((row) => row.marketing_email)).toEqual([
    { consent, refusal },
    { consent, refusal: null },
  ])
})

test("連絡先は理由を省いて直せて消せ、宣伝のメールの同意か拒否を記録した連絡先は消さずに取り消す", async () => {
  const { status, failure, call, db } = await setup([...readers, "contact:read", "contact:write"])
  const remove = (path: string, revision: number) => deleteRecord(call, path, revision)
  const { person, affiliation } = await seed(status)
  const { reason: _reason, ...contact } = contactOf({ type: "person", person_id: person.id })
  expect(await status("contacts", contact)).toBe(200)
  const moved = {
    ...contact,
    expected_revision: 1,
    channel: { type: "email", address: "me@example.com" },
  }
  expect(await status("contacts", moved)).toBe(200)
  // 持ち主の人物は、連絡先が指す間は消せない。
  expect(await remove(`people/${person.id}`, 1)).toMatchObject({
    status: 409,
    error: "person_referenced",
  })
  expect(await remove(`contacts/${contact.id}`, 1)).toMatchObject({
    status: 409,
    error: "contact_revision_conflict",
  })
  expect(await remove(`contacts/${contact.id}`, 2)).toMatchObject({
    status: 200,
    body: { id: contact.id, deleted_revisions: 2 },
  })
  expect((await remove(`contacts/${contact.id}`, 2)).status).toBe(404)
  expect(await countAuditEvents(db, "contact.record.deleted", contact.id)).toBe(1)
  const deleted = await db
    .prepare(
      "SELECT coalesce(metadata_json,'') || coalesce(before_json,'') AS detail FROM system_audit_events WHERE action='contact.record.deleted' AND target_id=?",
    )
    .bind(contact.id)
    .first<string>("detail")
  expect(deleted).not.toContain("example.com")

  // 同意を記録した後に拒否へ変えた連絡先も、取消にしても、同意の証拠として残す。
  const consent = { on: "2026-05-01", evidence: { kind: "form", reference: "signup-0001" } }
  const subscribed = contactOf(
    { type: "affiliation", affiliation_id: affiliation.id },
    { marketing_email: { consent, refusal: null } },
  )
  expect(await status("contacts", subscribed)).toBe(200)
  const voided = { ...subscribed, expected_revision: 1, status: "voided" }
  expect(await status("contacts", voided)).toBe(200)
  expect(await remove(`contacts/${subscribed.id}`, 2)).toMatchObject({
    status: 409,
    error: "contact_consent_retained",
  })
  expect(
    await failure("contacts", { ...voided, expected_revision: 2, marketing_email: null }),
  ).toMatchObject({
    status: 409,
  })
  await expect(
    db.prepare("DELETE FROM contact_revisions WHERE record_id=?").bind(subscribed.id).run(),
  ).rejects.toThrow(/contact_consent_retained/)
})

test("連絡先を消す権限が無ければ断る", async () => {
  const { call } = await setup([...readers, "contact:read"])
  expect((await deleteRecord(call, `contacts/${crypto.randomUUID()}`, 1)).status).toBe(403)
})

test("メールアドレスか番号の完全一致で、持ち主をまたいで連絡先を探し、探した値を監査に残さない", async () => {
  const { status, read, call, db } = await setup([...readers, "contact:read", "contact:write"])
  const { person, organization } = await seed(status)
  const phone = contactOf(
    { type: "person", person_id: person.id },
    { channel: { type: "phone", number: "(03) 0000-1111" } },
  )
  const fax = contactOf(
    { type: "organization", organization_id: organization.id },
    { channel: { type: "fax", number: "０３－００００－１１１１" } },
  )
  expect(await status("contacts", phone)).toBe(200)
  expect(await status("contacts", fax)).toBe(200)
  const idsOf = async (query: string) =>
    new Set((await read<{ data: Json[] }>(`contacts?${query}`)).data.map((row) => row.id))
  expect(await idsOf("value=03-0000-1111")).toEqual(new Set([phone.id, fax.id]))
  expect(await idsOf(`value=0300001111&organization_id=${organization.id}`)).toEqual(
    new Set([fax.id]),
  )
  expect(await idsOf("value=0000-1111")).toEqual(new Set())
  expect((await call("contacts?value=")).status).toBe(400)
  const logs = await db
    .prepare(
      "SELECT group_concat(metadata_json) AS log FROM system_audit_events WHERE action='contact.records.read'",
    )
    .first<string>("log")
  expect(logs).toContain(fax.id)
  expect(logs).not.toMatch(/0000-1111|0300001111/)
})

test("住所の都道府県と市区町村は省け、一部だけの住所も受ける", async () => {
  const { status, read } = await setup([...readers, "contact:read", "contact:write"])
  const { organization } = await seed(status)
  const owner = { type: "organization", organization_id: organization.id }
  const address = { type: "address", country: "JP", postal_code: null, lines: ["1-1 Example"] }
  const contact = contactOf(owner, { channel: address, purpose: "shipping" })
  expect(await status("contacts", contact)).toBe(200)
  const split = {
    ...contact,
    expected_revision: 1,
    channel: { ...address, region: "Tokyo", city: "Chiyoda", lines: [] },
  }
  expect(await status("contacts", split)).toBe(200)
  const history = await read<{ data: Json[] }>(`contacts?id=${contact.id}&history=true`)
  expect(history.data.map((row) => row.channel)).toEqual([
    split.channel,
    { ...address, region: null, city: null },
  ])
  const nowhere = { ...split, expected_revision: 2, channel: { ...address, lines: [] } }
  expect(await status("contacts", nowhere)).toBe(400)
})

test("電話を断られた記録は、省いた版でも消せず、持つ連絡先は取り消すだけにする", async () => {
  const { status, failure, call, db, read } = await setup([
    ...readers,
    "contact:read",
    "contact:write",
  ])
  const { person } = await seed(status)
  const contact = contactOf(
    { type: "person", person_id: person.id },
    { channel: { type: "phone", number: "03-0000-0000" } },
  )
  const call_refusal = { on: "2026-05-01", note: "No sales calls" }
  expect(
    await status("contacts", {
      ...contact,
      channel: { type: "email", address: "you@example.com" },
      call_refusal,
    }),
  ).toBe(400)
  expect(await status("contacts", contact)).toBe(200)
  const refused = { ...contact, expected_revision: 1, call_refusal }
  // 同じ版を同時に直した二つは、片方だけが残る。
  const raced = await Promise.all([
    call("contacts", refused),
    call("contacts", { ...refused, purpose: "general" }),
  ])
  expect(new Set(raced.map((response) => response.status))).toEqual(new Set([200, 409]))
  const latest = await read<{ data: Json[] }>(`contacts?id=${contact.id}`)
  expect(latest.data).toMatchObject([{ revision: 2, call_refusal }])

  for (const change of [
    { call_refusal: undefined },
    { call_refusal: null },
    { call_refusal: { ...call_refusal, on: "2026-04-30" } },
  ]) {
    expect(
      await failure("contacts", { ...refused, expected_revision: 2, ...change }),
    ).toMatchObject({ status: 409, error: "contact_call_refusal_removed" })
  }
  const voided = { ...refused, expected_revision: 2, status: "voided" }
  const key = crypto.randomUUID()
  // 同じ要求が同時に二度届いても、版は一つだけ足し、どちらにも同じ版を返す。
  const resent = await Promise.all([call("contacts", voided, key), call("contacts", voided, key)])
  for (const response of resent) {
    expect(await response.json()).toEqual({ id: contact.id, revision: 3 })
  }
  expect(await deleteRecord(call, `contacts/${contact.id}`, 3)).toMatchObject({
    status: 409,
    error: "contact_consent_retained",
  })
  await expect(
    db.prepare("DELETE FROM contact_revisions WHERE record_id=?").bind(contact.id).run(),
  ).rejects.toThrow(/contact_consent_retained/)
})

test("FAXを断られた記録も、FAXの番号だけが持ち、省いた版でも消せず、持つ連絡先は取り消すだけにする", async () => {
  const { status, failure, call, read } = await setup([...readers, "contact:read", "contact:write"])
  const { organization } = await seed(status)
  const contact = contactOf(
    { type: "organization", organization_id: organization.id },
    { channel: { type: "fax", number: "03-0000-0001" }, purpose: "general" },
  )
  const fax_refusal = { on: "2026-05-01", note: "Stop sending" }
  const phone = { type: "phone", number: "03-0000-0001" }
  expect(await status("contacts", { ...contact, channel: phone, fax_refusal })).toBe(400)
  expect(await status("contacts", contact)).toBe(200)
  const refused = { ...contact, expected_revision: 1, fax_refusal }
  expect(await status("contacts", refused)).toBe(200)

  for (const change of [
    { fax_refusal: undefined },
    { fax_refusal: null },
    { fax_refusal: { ...fax_refusal, on: "2026-04-30" } },
  ]) {
    expect(
      await failure("contacts", { ...refused, expected_revision: 2, ...change }),
    ).toMatchObject({ status: 409, error: "contact_fax_refusal_removed" })
  }
  expect(await status("contacts", { ...refused, expected_revision: 2, status: "voided" })).toBe(200)
  expect(await deleteRecord(call, `contacts/${contact.id}`, 3)).toMatchObject({
    status: 409,
    error: "contact_consent_retained",
  })
  const history = await read<{ data: Json[] }>(`contacts?id=${contact.id}&history=true`)
  expect(history.data.map((row) => row.fax_refusal)).toEqual([fax_refusal, fax_refusal, null])
})

test("メールが届かなかった日は、日本の今日より後を断り、同じアドレスの版だけが引き継ぐ", async () => {
  const { status, call, read } = await setup([...readers, "contact:read", "contact:write"])
  const { person } = await seed(status)
  const contact = contactOf({ type: "person", person_id: person.id })
  expect(await status("contacts", contact)).toBe(200)
  const bounced = { ...contact, expected_revision: 1, undeliverable_on: "2027-04-02" }
  const saveAt = async (now: string, body: Json, key = crypto.randomUUID()) => {
    const response = await call("contacts", body, key, undefined, undefined, undefined, now)
    return { status: response.status, ...((await response.json()) as Json) }
  }

  // 日本では、協定世界時の15時に日付が変わる。
  expect(await saveAt("2027-04-01T14:59:59.000Z", bounced)).toMatchObject({
    status: 409,
    error: "contact_undeliverable_in_future",
  })
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await saveAt("2027-04-01T15:00:00.000Z", bounced, key)).toEqual({
      status: 200,
      id: contact.id,
      revision: 2,
    })
  }

  const noted = { ...contact, expected_revision: 2, purpose: "billing" }
  expect(await status("contacts", noted)).toBe(200)
  const moved = {
    ...noted,
    expected_revision: 3,
    channel: { type: "email", address: "me@example.com" },
  }
  expect(await status("contacts", moved)).toBe(200)
  const history = await read<{ data: Json[] }>(`contacts?id=${contact.id}&history=true`)
  expect(history.data.map((row) => row.undeliverable_on)).toEqual([
    null,
    "2027-04-02",
    "2027-04-02",
    null,
  ])

  const phone = { type: "phone", number: "03-0000-0000" }
  const unmailed = contactOf(contact.owner as Json, {
    channel: phone,
    undeliverable_on: "2026-05-01",
  })
  expect(await status("contacts", unmailed)).toBe(400)
})

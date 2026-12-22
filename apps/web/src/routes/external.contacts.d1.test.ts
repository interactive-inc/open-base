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

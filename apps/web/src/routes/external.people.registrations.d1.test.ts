import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"

type Json = Record<string, unknown>

const registrations = "people/registrations"
const mail = { kind: "email", id: "you@example.com" }
const crm = { kind: "crm-contact", id: "C-1" }

const registrationOf = (extra: Json = {}) => ({
  name: "Alex Example",
  links: [mail],
  reason: "Imported from the CRM",
  ...extra,
})

async function setup(permissions = ["person:read", "person:write"]) {
  const api = await employedApiFixture("/external/", "person", permissions)
  const send = async (path: string, body?: unknown, key?: string) => {
    const response = await api.call(path, body, key)
    return { status: response.status, body: (await response.json()) as Json }
  }
  return { ...api, send }
}

test("人物の登録は変更の権限を求め、メールの外部リンクは小文字にそろえて照合する", async () => {
  const { db, send, grant, person } = await setup(["person:read"])
  expect((await send(registrations, registrationOf())).status).toBe(403)
  await grant("person:write").run()
  const key = crypto.randomUUID()
  const created = await send(
    registrations,
    registrationOf({ kana: "Arekkusu", links: [{ kind: "email", id: "You@Example.com" }] }),
    key,
  )
  expect(created).toMatchObject({ status: 200, body: { revision: 1, outcome: "created" } })
  const id = created.body.id as string
  expect(
    await send(registrations, registrationOf({ kana: "Arekkusu", links: [mail] }), key),
  ).toEqual(created)
  const found = await send("people?link_kind=email&link_id=YOU@example.com")
  expect(found.body).toMatchObject({
    data: [{ id, name: "Alex Example", kana: "Arekkusu", aliases: [], links: [mail] }],
  })
  const updated = await send(
    registrations,
    registrationOf({ name: "A. Example", kana: "Other", links: [mail, crm] }),
  )
  expect(updated.body).toEqual({ id, revision: 2, outcome: "updated" })
  expect((await send("people?search=a. example")).body).toMatchObject({ data: [{ id }] })
  expect((await send(registrations, registrationOf({ links: [crm] }))).body).toEqual({
    id,
    revision: 2,
    outcome: "unchanged",
  })
  const audits = await db
    .prepare(
      "SELECT coalesce(metadata_json,'') || coalesce(after_json,'') AS detail FROM system_audit_events WHERE target_type='person' AND actor_account_id=?",
    )
    .bind(person.accountId)
    .all<{ detail: string }>()
  expect(audits.results.length).toBeGreaterThan(0)
  for (const row of audits.results) {
    expect(row.detail).not.toContain("example.com")
    expect(row.detail).not.toContain("Alex")
  }
})

test("同名でもメールが違えば別の人物として作り、別々の人物に付いた外部リンクでは選ばない", async () => {
  const { send } = await setup()
  const alex = await send(registrations, registrationOf())
  const namesake = await send(
    registrations,
    registrationOf({ links: [{ kind: "email", id: "other@example.com" }] }),
  )
  expect(namesake.body).toMatchObject({ outcome: "created" })
  expect(namesake.body.id).not.toBe(alex.body.id)
  const ambiguous = await send(
    registrations,
    registrationOf({ links: [mail, { kind: "email", id: "other@example.com" }] }),
  )
  expect(ambiguous).toMatchObject({ status: 409, body: { error: "person_ambiguous" } })
  expect(ambiguous.body.person_ids).toHaveLength(2)
  expect(ambiguous.body.person_ids).toEqual(
    expect.arrayContaining([alex.body.id, namesake.body.id]),
  )
  // 人物の訂正でも、別の人物の最新の版が持つ外部リンクは持てない。
  const record = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Sam Example",
    kana: null,
    links: [mail],
    status: "active",
    reason: "Exchanged cards",
  }
  expect(await send("people", record)).toMatchObject({
    status: 409,
    body: { error: "person_link_taken" },
  })
  expect((await send("people", { ...record, links: [crm] })).status).toBe(200)
})

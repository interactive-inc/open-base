import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"

type Json = Record<string, unknown>

const personOf = (extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Alex Example",
  kana: null as string | null,
  status: "active",
  reason: "Exchanged cards",
  ...extra,
})

test("人物の権限、冪等な再送、版の競合を確かめ、同名でも別の人物として残す", async () => {
  const { db, call, grant, person } = await employedApiFixture("/external/", "person", [
    "person:read",
  ])
  const status = async (path: string, body?: unknown, key?: string) =>
    (await call(path, body, key)).status
  const alex = personOf({ kana: "Arekkusu" })
  expect((await call("people", undefined, undefined, "none")).status).toBe(404)
  expect(await status("people", alex)).toBe(403)
  await grant("person:write").run()
  const key = crypto.randomUUID()
  expect(await status("people", alex, key)).toBe(200)
  expect(await (await call("people", alex, key)).json()).toMatchObject({ id: alex.id, revision: 1 })
  expect(await status("people", { ...alex, name: "Other" }, key)).toBe(409)
  expect(await status("people", alex)).toBe(409)
  expect(await status("people", { ...alex, email: "you@example.com" })).toBe(400)
  // 同じ氏名の別の人物を登録しても統合しない。
  const namesake = personOf()
  expect(await status("people", namesake)).toBe(200)
  const found = (await (await call("people?search=Alex")).json()) as { data: Json[] }
  expect(found.data).toHaveLength(2)
  expect(found.data.map((item) => item.id)).toEqual(expect.arrayContaining([alex.id, namesake.id]))
  const byKana = (await (await call("people?search=arekkusu")).json()) as { data: Json[] }
  expect(byKana.data).toMatchObject([{ id: alex.id }])
  const log = await db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action='person.records.read' AND actor_account_id=? ORDER BY occurred_at DESC LIMIT 1",
    )
    .bind(person.accountId)
    .first<string>("metadata_json")
  expect(log).not.toContain("Alex")
  expect(log).not.toContain("arekkusu")
  // 識別子を並べると、記録のある人物だけをまとめて返す。
  const listed = async (...ids: string[]) =>
    (await (await call(`people?${ids.map((id) => `ids=${id}`).join("&")}`)).json()) as {
      data: Json[]
    }
  const both = await listed(namesake.id, alex.id, crypto.randomUUID())
  expect(new Set(both.data.map((item) => item.id))).toEqual(new Set([alex.id, namesake.id]))
  expect((await listed(alex.id)).data).toMatchObject([{ id: alex.id }])
})

test("人物へのメモは読む権限を絞り、本文を監査に入れず、記録できなければ返さない", async () => {
  const { db, call, grant } = await employedApiFixture("/external/", "person", [
    "person:read",
    "person:write",
  ])
  const status = async (path: string, body?: unknown, key?: string) =>
    (await call(path, body, key)).status
  const alex = personOf()
  expect(await status("people", alex)).toBe(200)
  const notes = `people/${alex.id}/notes`
  const body = "Mentioned a planned move to another company next spring."
  const note = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    person_id: alex.id,
    body,
    status: "active",
    reason: "Meeting",
  }
  expect(await status(notes)).toBe(403)
  await grant("person:note:write").run()
  expect(await status(notes, note)).toBe(403)
  await grant("person:note:read").run()
  const stranger = crypto.randomUUID()
  expect(await status(`people/${stranger}/notes`, { ...note, person_id: stranger })).toBe(404)
  expect(await status(notes, { ...note, person_id: stranger })).toBe(400)
  const key = crypto.randomUUID()
  expect(await status(notes, note, key)).toBe(200)
  expect(await status(notes, note, key)).toBe(200)
  expect(await status(notes, note)).toBe(409)
  const corrected = { ...note, expected_revision: 1, body: `${body} Confirmed.` }
  expect(await status(notes, corrected)).toBe(200)
  const history = (await (await call(`${notes}?id=${note.id}&history=true`)).json()) as {
    data: Json[]
  }
  expect(history.data).toMatchObject([{ revision: 2 }, { revision: 1, body }])
  const audits = await db
    .prepare(
      "SELECT action, coalesce(metadata_json,'') || coalesce(after_json,'') || coalesce(before_json,'') AS detail FROM system_audit_events WHERE target_type='person_note'",
    )
    .all<{ action: string; detail: string }>()
  expect(audits.results.map((row) => row.action)).toEqual(
    expect.arrayContaining(["person_note.record.saved", "person_note.records.read"]),
  )
  for (const row of audits.results) {
    expect(row.detail).not.toContain("planned move")
  }
  const disclosure = audits.results.find((row) => row.action === "person_note.records.read")
  expect(JSON.parse(disclosure!.detail)).toMatchObject({
    records: [
      { id: note.id, revision: 2 },
      { id: note.id, revision: 1 },
    ],
  })
  await db
    .prepare(
      "CREATE TRIGGER block_person_note_reads BEFORE INSERT ON system_audit_events WHEN NEW.action='person_note.records.read' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run()
  const failed = await call(notes)
  expect(failed.status).toBe(503)
  expect(await failed.text()).not.toContain("planned move")
})

test("人物は理由を省いて直せ、メモと他の業務の参照が無くなってから読んだ版で外部リンクごと消せる", async () => {
  const { db, call } = await employedApiFixture("/external/", "person,organization,affiliation", [
    "person:read",
    "person:write",
    "person:note:read",
    "person:note:write",
    "organization:read",
    "organization:write",
    "affiliation:read",
    "affiliation:write",
  ])
  const status = async (path: string, body?: unknown) => (await call(path, body)).status
  const remove = (path: string, revision: number) => deleteRecord(call, path, revision)
  const { reason: _reason, ...alex } = personOf({ links: [{ kind: "crm", id: "A-1" }] })
  expect(await status("people", alex)).toBe(200)
  expect(await status("people", { ...alex, expected_revision: 1, status: "inactive" })).toBe(200)
  const note = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    person_id: alex.id,
    body: "Prefers mornings.",
    status: "active",
  }
  expect(await status(`people/${alex.id}/notes`, note)).toBe(200)
  // メモが指す人物は消さない。
  expect(await remove(`people/${alex.id}`, 2)).toMatchObject({
    status: 409,
    error: "person_referenced",
  })
  // 別の人物のメモとしては消せず、古い版でも消さない。
  expect((await remove(`people/${crypto.randomUUID()}/notes/${note.id}`, 1)).status).toBe(404)
  expect((await remove(`people/${alex.id}/notes/${note.id}`, 2)).status).toBe(409)
  expect(await remove(`people/${alex.id}/notes/${note.id}`, 1)).toMatchObject({
    status: 200,
    body: { id: note.id, deleted_revisions: 1 },
  })
  // 他の業務（所属）が指す人物も消さない。
  const organization = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Holdings",
    aliases: [],
    corporate_number: null,
    status: "active",
  }
  expect(await status("organizations", organization)).toBe(200)
  const affiliation = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    person_id: alex.id,
    organization_id: organization.id,
    department_id: null,
    title: "Manager",
    starts_on: "2026-04-01",
    ends_on: null,
    ending: null,
    status: "active",
  }
  expect(await status("affiliations", affiliation)).toBe(200)
  expect(await remove(`people/${alex.id}`, 2)).toMatchObject({
    status: 409,
    error: "person_referenced",
  })
  expect((await remove(`affiliations/${affiliation.id}`, 1)).status).toBe(200)
  expect(await remove(`people/${alex.id}`, 1)).toMatchObject({
    status: 409,
    error: "person_revision_conflict",
  })
  expect(await remove(`people/${alex.id}`, 2)).toMatchObject({
    status: 200,
    body: { id: alex.id, deleted_revisions: 2 },
  })
  expect((await remove(`people/${alex.id}`, 2)).status).toBe(404)
  expect(await countAuditEvents(db, "person.record.deleted", alex.id)).toBe(1)
  expect(await countAuditEvents(db, "person_note.record.deleted", note.id)).toBe(1)
  // 外部リンクの写しも消え、同じ外部リンクを別の人物が持てる。
  expect(
    await db
      .prepare("SELECT count(*) AS n FROM person_links WHERE person_id=?")
      .bind(alex.id)
      .first("n"),
  ).toBe(0)
  expect(await status("people", personOf({ links: [{ kind: "crm", id: "A-1" }] }))).toBe(200)
})

test("登録した人物を消すと受付も消え、同じ冪等キーの登録は新しい人物を作る", async () => {
  const { db, call } = await employedApiFixture("/external/", "person", [
    "person:read",
    "person:write",
  ])
  const key = crypto.randomUUID()
  const registration = { name: "Alex Example", links: [{ kind: "email", id: "you@example.com" }] }
  const created = (await (await call("people/registrations", registration, key)).json()) as {
    id: string
  }
  expect((await deleteRecord(call, `people/${created.id}`, 1)).status).toBe(200)
  expect(
    await db
      .prepare("SELECT count(*) AS n FROM person_registration_receipts WHERE person_id=?")
      .bind(created.id)
      .first("n"),
  ).toBe(0)
  // 受付は版と一緒にしか消せない。
  const again = (await (await call("people/registrations", registration, key)).json()) as {
    id: string
    outcome: string
  }
  expect(again).toMatchObject({ outcome: "created" })
  expect(again.id).not.toBe(created.id)
  await expect(
    db.prepare("DELETE FROM person_registration_receipts WHERE person_id=?").bind(again.id).run(),
  ).rejects.toThrow(/catalog_revision_retained/)
})

test("人物の変更の権限が無い人は人物を、メモの変更の権限が無い人はメモを消せない", async () => {
  const { call } = await employedApiFixture("/external/", "person", ["person:read"])
  const id = crypto.randomUUID()
  expect((await deleteRecord(call, `people/${id}`, 1)).status).toBe(403)
  expect((await deleteRecord(call, `people/${id}/notes/${crypto.randomUUID()}`, 1)).status).toBe(
    403,
  )
})

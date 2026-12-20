import { expect, test } from "vitest"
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
  for (const row of audits.results) expect(row.detail).not.toContain("planned move")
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

import { expect, test } from "vitest"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"
import { labelOf, reportOf } from "@open-base/core/feedback/feedback/test/feedback.test-support"

const root = "support/feedback"
const own = ["feedback:read", "feedback:write"]
const all = [...own, "feedback:manage"]

type Json = Record<string, unknown>
type Row = Json & { id: string; revision: number }

/** 報告する人（`person`）と、別の報告する人、全員の報告を扱う人を置く。 */
async function setup(features = "all") {
  const api = await employedApiFixture("/", features, own, 1)
  const { db, person, fixture } = api
  const colleague = fixture.people[2]!
  const manager = fixture.people[0]!
  await grantPermissions(db, colleague.accountId, own)
  await grantPermissions(db, manager.accountId, all)

  const answer = async (path: string, body?: unknown, as = person, key?: string, now?: Date) => {
    const response = await api.call(path, body, key, undefined, undefined, as, now?.toISOString())
    return { status: response.status, ...((await response.json()) as Json) }
  }

  const list = async (path: string, as = person) => {
    const page = await answer(path, undefined, as)
    expect(page, JSON.stringify(page)).toMatchObject({ status: 200 })
    return (page as unknown as { data: Row[] }).data
  }

  const reported = async (extra: Parameters<typeof reportOf>[0] = {}, as = person, now?: Date) => {
    const report = reportOf(extra)
    expect(await answer(root, report, as, undefined, now)).toEqual({
      status: 200,
      id: report.id,
      revision: 1,
    })
    return report
  }

  const change = (id: string, body: Json, as = manager, key?: string) =>
    answer(`${root}/${id}/changes`, body, as, key)

  const reply = (id: string, body: string, as = person, key?: string, now?: Date) =>
    answer(`${root}/${id}/replies`, { id: crypto.randomUUID(), body }, as, key, now)

  const label = async (name: string) => {
    const record = labelOf(name)
    expect(await answer(`${root}/labels`, record, manager)).toMatchObject({ status: 200 })
    return record
  }

  const remove = (path: string, revision: number, as = manager) =>
    deleteRecord(api.call, `${root}/${path}`, revision, as)

  const count = async (table: string) =>
    (await db.prepare(`SELECT count(*) AS count FROM ${table}`).first<{ count: number }>())?.count

  return {
    ...api,
    colleague,
    manager,
    answer,
    list,
    reported,
    change,
    reply,
    label,
    remove,
    count,
  }
}

test("自分の報告だけが、一覧でも識別子でも見え、管理の権限があれば全員の報告が見える", async () => {
  const { person, colleague, manager, answer, list, reported, reply } = await setup()
  const mine = await reported()
  const theirs = await reported({ title: "Other" }, colleague)
  expect((await list(root)).map((row) => row.id)).toEqual([mine.id])
  expect(await list(`${root}?id=${theirs.id}`)).toEqual([])
  expect(await list(`${root}?id=${theirs.id}&history=true`)).toEqual([])
  expect(await list(`${root}?search=other`)).toEqual([])
  const hidden = { status: 404, error: "feedback_not_found" }
  expect(await answer(`${root}/${theirs.id}/replies`)).toMatchObject(hidden)
  expect(await reply(theirs.id, "Same here")).toMatchObject(hidden)
  expect(await answer(`${root}/${crypto.randomUUID()}/replies`)).toMatchObject(hidden)

  expect((await list(root, manager)).map((row) => row.reporter_account_id).sort()).toEqual(
    [person.accountId, colleague.accountId].sort(),
  )
  expect(await reply(theirs.id, "Fixed in the next version", manager)).toMatchObject({
    status: 200,
  })
  expect(await list(`${root}/${theirs.id}/replies`, colleague)).toMatchObject([
    { body: "Fixed in the next version", actor_account_id: manager.accountId },
  ])
})

test("終了、再開、種類、ラベル、消去、ラベルの管理は、管理の権限が無ければ自分の報告でも断る", async () => {
  const { person, list, reported, change, answer, label, remove } = await setup()
  const report = await reported()
  const search = await label("Search")
  const forbidden = { status: 403 }
  expect(await change(report.id, { expected_revision: 1, status: "closed" }, person)).toMatchObject(
    forbidden,
  )
  expect(await answer(`${root}/labels`, labelOf("Other"))).toMatchObject(forbidden)
  expect(await remove(report.id, 1, person)).toMatchObject(forbidden)
  expect(await remove(`labels/${search.id}`, 1, person)).toMatchObject(forbidden)
  expect(await list(`${root}/labels`)).toMatchObject([{ id: search.id, name: "Search" }])
})

test("終了と再開を版で残し、状態、種類、ラベル、語で絞る。古い版からの変更は断る", async () => {
  const { list, reported, change, label } = await setup()
  const search = await label("Search")
  const bug = await reported({ label_ids: [search.id] })
  const wish = await reported({ type: "request", title: "Sort by date" })
  const closing = { expected_revision: 1, status: "closed" }
  const key = crypto.randomUUID()
  expect(await change(bug.id, closing, undefined, key)).toEqual({
    status: 200,
    id: bug.id,
    revision: 2,
  })
  expect(await change(bug.id, closing, undefined, key)).toMatchObject({ revision: 2 })
  expect(await change(bug.id, closing)).toMatchObject({
    status: 409,
    error: "feedback_revision_conflict",
  })
  const idsOf = async (query: string) => (await list(`${root}?${query}`)).map((row) => row.id)
  expect(await idsOf("status=closed")).toEqual([bug.id])
  expect(await idsOf("status=open")).toEqual([wish.id])
  expect(await idsOf("type=request")).toEqual([wish.id])
  expect(await idsOf(`label_id=${search.id}`)).toEqual([bug.id])
  expect(await idsOf("search=HALF%20WAY")).toHaveLength(2)
  expect(await idsOf("search=sort")).toEqual([wish.id])
  expect(
    await change(bug.id, { expected_revision: 2, status: "open", label_ids: [] }),
  ).toMatchObject({ status: 200, revision: 3 })
  expect(await list(`${root}?id=${bug.id}&history=true`)).toMatchObject([
    { revision: 3, status: "open", labels: [], title: bug.title },
    { revision: 2, status: "closed", labels: [{ id: search.id, name: "Search" }] },
    { revision: 1, status: "open" },
  ])
  expect(await change(crypto.randomUUID(), closing)).toMatchObject({
    status: 404,
    error: "feedback_not_found",
  })
})

test("再送と、同じ人の同じ内容の開いた報告は二重にならず、終了した後の同じ内容は新しい報告になる", async () => {
  const { colleague, answer, reported, change, reply, count } = await setup()
  const report = reportOf()
  const key = crypto.randomUUID()
  const saved = { status: 200, id: report.id, revision: 1 }
  expect(await answer(root, report, undefined, key)).toEqual(saved)
  expect(await answer(root, report, undefined, key)).toEqual(saved)
  expect(await answer(root, { ...report, id: crypto.randomUUID() })).toEqual(saved)
  expect(await answer(root, { ...report, body: "Other" }, undefined, key)).toMatchObject({
    error: "idempotency_key_reused",
  })
  const together = reportOf({ title: "Twice at once" })
  const both = await Promise.all([
    answer(root, together),
    answer(root, { ...together, id: crypto.randomUUID() }),
  ])
  expect(both).toMatchObject([{ status: 200 }, { status: 200 }])
  expect(new Set(both.map((result) => (result as Json).id)).size).toBe(1)
  expect(await count("feedback_heads")).toBe(2)

  await reported({ title: report.title }, colleague)
  await change(report.id, { expected_revision: 1, status: "closed" })
  await reported({ title: report.title })
  expect(await count("feedback_heads")).toBe(4)

  const body = { id: crypto.randomUUID(), body: "Still stops" }
  const again = crypto.randomUUID()
  const path = `${root}/${report.id}/replies`
  expect(await answer(path, body, undefined, again)).toMatchObject({ status: 200 })
  expect(await answer(path, body, undefined, again)).toMatchObject({ status: 200, id: body.id })
  expect(await answer(path, { ...body, body: "Other" }, undefined, again)).toMatchObject({
    error: "idempotency_key_reused",
  })
  expect(await count("feedback_replies")).toBe(1)
  expect(await reply(report.id, "Once more")).toMatchObject({ status: 200 })
})

test("最後に動いた報告を先に返し、返信の数と時刻を添える。返信は書いた順に返す", async () => {
  const { fixture, list, reported, reply } = await setup()
  const at = (seconds: number) => new Date(Date.parse(fixture.context.env.NOW!) + seconds * 1000)
  const first = await reported({ title: "First" }, undefined, at(1))
  const second = await reported({ title: "Second" }, undefined, at(2))
  expect((await list(root)).map((row) => row.id)).toEqual([second.id, first.id])
  for (const [index, body] of ["one", "two", "three"].entries()) {
    expect(await reply(first.id, body, undefined, undefined, at(3 + index))).toMatchObject({
      status: 200,
    })
  }
  expect(await list(root)).toMatchObject([
    {
      id: first.id,
      reported_at: at(1).toISOString(),
      reply_count: 3,
      last_replied_at: at(5).toISOString(),
    },
    { id: second.id, reply_count: 0, last_replied_at: null },
  ])
  const bodies = async (query: string) =>
    (await list(`${root}/${first.id}/replies?${query}`)).map((row) => row.body)
  expect(await bodies("limit=2")).toEqual(["one", "two"])
  expect(await bodies("limit=2&offset=2")).toEqual(["three"])
})

test("ラベルの名前は重ならず、名前を変えると報告でも変わり、消しても報告と返信が残る", async () => {
  const { manager, answer, list, reported, change, reply, label, remove } = await setup()
  const search = await label("Search")
  const report = await reported({ label_ids: [search.id] })
  await reply(report.id, "Still stops")
  expect(await answer(`${root}/labels`, labelOf("SEARCH"), manager)).toMatchObject({
    status: 409,
    error: "feedback_label_name_taken",
  })
  const together = await Promise.all([
    answer(`${root}/labels`, labelOf("Export"), manager),
    answer(`${root}/labels`, labelOf("export"), manager),
  ])
  expect(together.map((result) => result.status).sort()).toEqual([200, 409])
  const renamed = { ...search, expected_revision: 1, name: "Find" }
  expect(await answer(`${root}/labels`, renamed, manager)).toMatchObject({ revision: 2 })
  expect(await list(root)).toMatchObject([{ labels: [{ id: search.id, name: "Find" }] }])

  expect(await remove(`labels/${search.id}`, 1)).toMatchObject({
    status: 409,
    error: "feedback_label_revision_conflict",
  })
  expect(await remove(`labels/${search.id}`, 2)).toMatchObject({ status: 200 })
  expect(await remove(`labels/${search.id}`, 2)).toMatchObject({
    status: 404,
    error: "feedback_label_not_found",
  })
  expect(await list(root)).toMatchObject([{ id: report.id, labels: [], reply_count: 1 }])
  expect(await change(report.id, { expected_revision: 1, status: "closed" })).toMatchObject({
    status: 200,
  })
  expect(await change(report.id, { expected_revision: 2, label_ids: [search.id] })).toMatchObject({
    status: 404,
    error: "feedback_label_not_found",
  })
})

test("報告を消すと返信も全ての版も消え、消した報告には返信できない", async () => {
  const { reported, reply, change, remove, count } = await setup()
  const report = await reported()
  const kept = await reported({ title: "Kept" })
  await reply(report.id, "one")
  await reply(kept.id, "two")
  await change(report.id, { expected_revision: 1, status: "closed" })
  expect(await remove(report.id, 1)).toMatchObject({
    status: 409,
    error: "feedback_revision_conflict",
  })
  expect(await remove(report.id, 2)).toMatchObject({ status: 200 })
  expect(await remove(report.id, 2)).toMatchObject({ status: 404, error: "feedback_not_found" })
  expect(await count("feedback_revisions")).toBe(1)
  expect(await count("feedback_replies")).toBe(1)
  expect(await reply(report.id, "three")).toMatchObject({ status: 404 })
})

test("連絡先やURLを含む報告と返信は断り、題も本文も返信も検索語も監査に残さない", async () => {
  const { db, answer, list, reported, reply, change } = await setup()
  const rejected = { status: 422, error: "feedback_private_text_detected" }
  expect(await answer(root, reportOf({ body: "Ask you@example.com" }))).toMatchObject(rejected)
  const report = await reported({ title: "Quiet title", body: "Quiet body" })
  expect(await reply(report.id, "https://example.com")).toMatchObject(rejected)
  await reply(report.id, "Quiet reply")
  await change(report.id, { expected_revision: 1, status: "closed" })
  await list(`${root}?search=quiet`)
  await list(`${root}/${report.id}/replies`)
  const audits = await db
    .prepare("SELECT * FROM system_audit_events WHERE target_type LIKE 'feedback%'")
    .all<Json>()
  expect(audits.results.map((row) => row.action)).toEqual(
    expect.arrayContaining(["feedback.record.saved", "feedback_reply.record.saved"]),
  )
  expect(JSON.stringify(audits.results)).not.toMatch(/quiet/i)
})

test("表は、題と本文と報告した人の書き換え、版の飛び、返信の書き換えを拒否する", async () => {
  const { db, person, reported, reply } = await setup()
  const report = await reported()
  await reply(report.id, "one")
  const append = (revision: number, extra: Json) =>
    db
      .prepare(
        `INSERT INTO feedback_revisions SELECT record_id,?,actor_account_id,request_id,?,recorded_at,json_patch(snapshot_json,?) FROM feedback_revisions WHERE record_id=?`,
      )
      .bind(
        revision,
        crypto.randomUUID(),
        JSON.stringify({ expected_revision: revision - 1, ...extra }),
        report.id,
      )
      .run()
  for (const extra of [
    { title: "Other" },
    { body: "Other" },
    { reporter_account_id: crypto.randomUUID() },
  ]) {
    await expect(append(2, extra)).rejects.toThrow("catalog_revision_conflict")
  }
  await expect(append(3, {})).rejects.toThrow("catalog_revision_conflict")
  await expect(append(2, { status: "done" })).rejects.toThrow("CHECK")
  await expect(db.prepare("UPDATE feedback_replies SET revision=1").run()).rejects.toThrow(
    "catalog_revision_immutable",
  )
  const plan = await db
    .prepare(
      `EXPLAIN QUERY PLAN SELECT 1 FROM feedback_revisions
        WHERE json_extract(snapshot_json, '$.reporter_account_id') = ?`,
    )
    .bind(person.accountId)
    .all()
  expect(JSON.stringify(plan.results)).toContain("feedback_reporter")
})

test("有効にしなければ、権限があっても使えない", async () => {
  const { answer } = await setup("none")
  expect((await answer(root)).status).toBe(404)
  expect((await answer(root, reportOf())).status).toBe(404)
})

test("返信と終了・再開は報告者だけに一度ずつ通知し、題と本文は含めない", async () => {
  const { db, person, manager, reported, answer, change } = await setup()
  const report = await reported({ title: "Private subject" })
  const reply = { id: crypto.randomUUID(), body: "Private answer" }
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect(await answer(`${root}/${report.id}/replies`, reply, manager, key)).toMatchObject({
      status: 200,
    })
  }
  for (const [index, status] of ["closed", "open", "open"].entries()) {
    const request = crypto.randomUUID()
    for (let i = 0; i < 2; i++) {
      expect(
        await change(report.id, { expected_revision: index + 1, status }, manager, request),
      ).toMatchObject({ status: 200 })
    }
  }
  const results = await db
    .prepare(
      "SELECT m.kind,m.title,m.body,d.recipient_account_id FROM system_notification_messages m JOIN system_notification_deliveries d ON d.message_id=m.id WHERE m.kind LIKE 'feedback:%' ORDER BY m.rowid",
    )
    .all()
  expect(results.results.map((row) => row.kind)).toEqual([
    "feedback:replied",
    "feedback:closed",
    "feedback:reopened",
  ])
  for (const row of results.results) {
    expect(row.recipient_account_id).toBe(person.accountId)
  }
  expect(JSON.stringify(results.results)).not.toContain("Private")
})

test("報告者が参照の資格を失っても対応を残し、新しい通知を発行しない", async () => {
  const { db, role, manager, reported, change, reply } = await setup()
  const report = await reported()
  await db
    .prepare(
      "DELETE FROM system_iam_role_permissions WHERE role_id=? AND permission_key='feedback:read'",
    )
    .bind(role)
    .run()
  expect(await reply(report.id, "Checked", manager)).toMatchObject({ status: 200 })
  expect(await change(report.id, { expected_revision: 1, status: "closed" })).toMatchObject({
    status: 200,
  })
  expect(
    await db
      .prepare("SELECT count(*) FROM system_notification_messages WHERE kind LIKE 'feedback:%'")
      .first("count(*)"),
  ).toBe(0)
})

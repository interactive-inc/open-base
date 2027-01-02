import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { employedApiFixture } from "@tests/employed-api"

const path = "knowledge/documents"
test("複数資料の閲覧条件を本文、検索、履歴と検証に適用する", async () => {
  const { call, db, role, fixture, person } = await employedApiFixture(
    "/",
    "document",
    ["document:read", "document:write", "document:verify"],
    0,
  )
  const reader = fixture.people[1]!,
    outsider = fixture.people[2]!
  for (const p of [reader, outsider]) {
    await db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), p.accountId, role)
      .run()
  }
  const read = async (who: typeof person, query: string) => {
    const res = await call(path + "?" + query, undefined, undefined, undefined, undefined, who)
    expect(res.status).toBe(200)
    const result: { data: { id: string; verification: string }[] } = await res.json()
    return result.data
  }
  const base = {
    kind: "minutes",
    name: "Meeting",
    body: "Context",
    origin: "statement",
    attribution: "Participants",
    subject: "Support",
    effective_from: "2020-01-01",
    effective_until: null,
    readers: [reader.employeeId],
    sources: [],
  }
  const draft = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    action: "draft",
    reason: "New",
    content: base,
  }
  const publish = (id: string, revision = 1) => ({
    id,
    expected_revision: revision,
    action: "publish",
    reason: "Reviewed",
  })
  const second = {
    ...draft,
    id: crypto.randomUUID(),
    content: { ...base, readers: [reader.employeeId, outsider.employeeId] },
  }
  const sample = "１２３４－５６７８－９０１８"
  const rejected = await call(path, { ...draft, content: { ...base, body: sample } })
  expect(rejected.status).toBe(400)
  expect(await rejected.text()).not.toContain(sample)
  expect(await read(person, "id=" + draft.id)).toEqual([])
  for (const item of [draft, second]) {
    expect((await call(path, item)).status).toBe(200)
    expect(await read(reader, "id=" + item.id)).toEqual([])
    expect((await call(path, publish(item.id))).status).toBe(200)
  }
  const summary = {
    ...second,
    id: crypto.randomUUID(),
    content: {
      ...second.content,
      name: "Combined",
      body: "Derived",
      kind: "summary",
      origin: "inference",
      sources: [draft, second].map((item) => ({
        id: item.id,
        revision: 2,
        locator: "p1",
        relation: "supports",
      })),
    },
  }
  const bad = { ...summary, id: crypto.randomUUID() }
  expect((await call(path, bad, undefined, undefined, undefined, outsider)).status).toBe(409)
  const key = crypto.randomUUID()
  for (let i = 0; i < 2; i++) {
    expect((await call(path, summary, key)).status).toBe(200)
  }
  expect((await call(path, publish(summary.id))).status).toBe(200)
  const verify = { ...publish(summary.id, 2), action: "verify" }
  expect((await call(path, verify)).status).toBe(409)
  expect((await call(path, verify, undefined, undefined, undefined, outsider)).status).toBe(409)
  expect((await call(path, verify, undefined, undefined, undefined, reader)).status).toBe(200)
  const query = "subject=Support&search=Derived"
  const bySource = `source_id=${draft.id}&verification=verified`
  expect(await read(reader, bySource)).toMatchObject([{ id: summary.id }])
  expect(await read(reader, `source_id=${draft.id}&verification=unchecked`)).toEqual([])
  expect(await read(outsider, bySource)).toEqual([])
  expect(await read(reader, query)).toMatchObject([{ id: summary.id, verification: "verified" }])
  expect(await read(reader, query + "&as_of=2019-01-01")).toEqual([])
  expect(await read(outsider, query)).toEqual([])
  const history = "id=" + summary.id + "&history=true"
  expect(await read(outsider, history)).toEqual([])
  expect(await read(reader, history)).toHaveLength(2)
  expect((await read(reader, query))[0]).not.toHaveProperty("content.readers")
  expect((await read(person, query))[0]).toHaveProperty("content.readers")
  const revision = {
    ...draft,
    expected_revision: 2,
    content: { ...base, readers: [outsider.employeeId] },
  }
  expect((await call(path, revision)).status).toBe(200)
  expect((await call(path, publish(draft.id, 3))).status).toBe(200)
  expect(await read(reader, query)).toEqual([])
  expect(await read(reader, bySource)).toEqual([])
  expect(await read(reader, history)).toEqual([])
  expect(await read(outsider, history)).toEqual([])
  expect(await read(person, query)).toEqual([])
  expect((await call(path, { ...summary, expected_revision: 3 })).status).toBe(409)
  expect(
    (
      await call(path, {
        ...summary,
        expected_revision: 3,
        content: { ...summary.content, sources: summary.content.sources.slice(1) },
      })
    ).status,
  ).toBe(409)
  const revised = {
    ...summary,
    expected_revision: 3,
    content: {
      ...summary.content,
      sources: summary.content.sources.map((s) => (s.id === draft.id ? { ...s, revision: 4 } : s)),
    },
  }
  expect((await call(path, revised)).status).toBe(200)
  expect((await call(path, publish(summary.id, 4))).status).toBe(200)
  expect(await read(outsider, query)).toMatchObject([{ id: summary.id, verification: "unchecked" }])
  expect(await read(reader, query)).toEqual([])
  const withdraw = { ...publish(second.id, 2), action: "withdraw" }
  expect((await call(path, withdraw)).status).toBe(200)
  expect(await read(outsider, query)).toEqual([])
  expect(await read(outsider, history)).toEqual([])
  // 出典を読めなくなった後も、保存した下書きの再送は同じ版を返す。
  const resent = await call(path, summary, key)
  expect(resent.status).toBe(200)
  expect(await resent.json()).toMatchObject({ id: summary.id, revision: 1 })
  const unavailable = await call(path, { ...revised, expected_revision: 5 })
  expect(unavailable.status).toBe(409)
  expect(await unavailable.text()).toContain("article_source_unavailable")
})

test("作成した人だけが読んだ版で資料を消せ、撤回は戻せ、決定の記録と出典に挙がる資料は残す", async () => {
  const { call, db, role, fixture, person } = await employedApiFixture(
    "/",
    "document",
    ["document:read", "document:write"],
    0,
  )
  const other = fixture.people[1]!
  await db
    .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
    .bind(crypto.randomUUID(), other.accountId, role)
    .run()
  const remove = (id: string, revision: number, asPerson = person) =>
    call(
      `${path}/${id}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      asPerson,
      undefined,
      {},
      "DELETE",
    )
  const content = {
    kind: "minutes",
    name: "Meeting",
    body: "Context",
    origin: "statement",
    attribution: "Participants",
    subject: "Support",
    effective_from: "2020-01-01",
    effective_until: null,
    readers: [other.employeeId],
    sources: [],
  }
  // 理由を省いても下書き、公開、撤回ができ、撤回は下書きを足して戻せる。
  const note = { id: crypto.randomUUID(), expected_revision: 0, action: "draft", content }
  expect((await call(path, note)).status).toBe(200)
  expect((await call(path, { id: note.id, expected_revision: 1, action: "publish" })).status).toBe(
    200,
  )
  expect((await call(path, { id: note.id, expected_revision: 2, action: "withdraw" })).status).toBe(
    200,
  )
  expect(
    (await call(path, { ...note, expected_revision: 3 }, undefined, undefined, undefined, other))
      .status,
  ).toBe(409)
  expect((await call(path, { ...note, expected_revision: 3 })).status).toBe(200)
  // 他の資料が出典に挙げる資料は消さない。
  expect((await call(path, { id: note.id, expected_revision: 4, action: "publish" })).status).toBe(
    200,
  )
  const summary = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    action: "draft",
    content: {
      ...content,
      kind: "summary",
      origin: "inference",
      sources: [{ id: note.id, revision: 5, locator: "p1", relation: "supports" }],
    },
  }
  expect((await call(path, summary)).status).toBe(200)
  expect((await remove(note.id, 5, other)).status).toBe(404)
  expect((await remove(note.id, 4)).status).toBe(409)
  const referenced = await remove(note.id, 5)
  expect(referenced.status).toBe(409)
  expect(await referenced.text()).toContain("article_referenced")
  expect((await remove(summary.id, 1)).status).toBe(200)
  expect(await countAuditEvents(db, "article.record.deleted", summary.id)).toBe(1)
  const removed = await remove(note.id, 5)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: note.id, deleted_revisions: 5 })
  expect((await remove(note.id, 5)).status).toBe(404)
  expect(await countAuditEvents(db, "article.record.deleted", note.id)).toBe(1)
  // 決定の記録は理由を省けず、種類を変えられず、撤回を戻せず、消せない。
  const source = { ...note, id: crypto.randomUUID(), reason: "Source" }
  expect((await call(path, source)).status).toBe(200)
  expect(
    (await call(path, { id: source.id, expected_revision: 1, action: "publish" })).status,
  ).toBe(200)
  const decision = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    action: "draft",
    content: {
      ...content,
      kind: "decision",
      sources: [{ id: source.id, revision: 2, locator: "p1", relation: "supports" }],
    },
  }
  const missing = await call(path, decision)
  expect(missing.status).toBe(409)
  expect(await missing.text()).toContain("article_reason_required")
  expect((await call(path, { ...decision, reason: "Decided" })).status).toBe(200)
  expect(
    (
      await call(path, {
        ...decision,
        expected_revision: 1,
        reason: "Change",
        content: { ...decision.content, kind: "minutes" },
      })
    ).status,
  ).toBe(409)
  const kept = await remove(decision.id, 1)
  expect(kept.status).toBe(409)
  expect(await kept.text()).toContain("decision_article_retained")
  await expect(
    db
      .prepare("DELETE FROM document_catalog_revisions WHERE record_id = ?")
      .bind(decision.id)
      .run(),
  ).rejects.toThrow(/catalog_revision_retained/)
  expect(
    (await call(path, { id: decision.id, expected_revision: 1, action: "withdraw", reason: "Old" }))
      .status,
  ).toBe(200)
  expect((await call(path, { ...decision, expected_revision: 2, reason: "Again" })).status).toBe(
    409,
  )
  expect(await countAuditEvents(db, "article.record.deleted", decision.id)).toBe(0)
})

test("知識台帳の変更権限が無い人は資料を消せない", async () => {
  const { call } = await employedApiFixture("/", "document", ["document:read"], 0)
  const response = await call(
    `${path}/${crypto.randomUUID()}?expected_revision=1`,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    {},
    "DELETE",
  )
  expect(response.status).toBe(403)
})

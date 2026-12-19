import { expect, test } from "vitest"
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
  for (const p of [reader, outsider])
    await db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), p.accountId, role)
      .run()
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
  for (let i = 0; i < 2; i++) expect((await call(path, summary, key)).status).toBe(200)
  expect((await call(path, publish(summary.id))).status).toBe(200)
  const verify = { ...publish(summary.id, 2), action: "verify" }
  expect((await call(path, verify)).status).toBe(409)
  expect((await call(path, verify, undefined, undefined, undefined, outsider)).status).toBe(409)
  expect((await call(path, verify, undefined, undefined, undefined, reader)).status).toBe(200)
  const query = "subject=Support&search=Derived"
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
})

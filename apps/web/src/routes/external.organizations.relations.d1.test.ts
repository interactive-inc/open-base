import { expect, test } from "vitest"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"

const root = "organizations"
const relations = `${root}/relations`

type Json = Record<string, unknown>

async function setup(permissions = ["organization:read", "organization:write"]) {
  const api = await employedApiFixture("/external/", "organization", permissions)

  /** 状態と、断ったときの符号を返す。 */
  const send = async (body?: unknown, key?: string, path = relations) => {
    const response = await api.call(path, body, key)
    const result = (await response.json().catch(() => ({}))) as Json
    return { status: response.status, body: result, error: result.error }
  }

  const organization = async (name = "Example Holdings") => {
    const id = crypto.randomUUID()
    const organization = {
      id,
      expected_revision: 0,
      name,
      aliases: [],
      corporate_number: null,
      status: "active",
    }
    expect((await api.call(root, organization)).status).toBe(200)
    return id
  }

  const idsOf = async (query: string) => {
    const response = await api.call(`${relations}?${query}`)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: { id: string }[] }).data.map(({ id }) => id)
  }

  return { ...api, send, organization, idsOf }
}

const relationOf = (from: string, to: string, extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  from_organization_id: from,
  to_organization_id: to,
  kind: "member_of",
  starts_on: "2027-04-01" as string | null,
  ends_on: null as string | null,
  note: null as string | null,
  ...extra,
})

test("組織の参照の権限で読み、変更の権限で書いて消し、機能が無効なら使えない", async () => {
  const { call, send, grant } = await setup(["organization:read"])
  const relation = relationOf(crypto.randomUUID(), crypto.randomUUID())
  expect((await call(relations, undefined, undefined, "none")).status).toBe(404)
  expect((await send()).status).toBe(200)
  expect((await send(relation)).status).toBe(403)
  expect((await deleteRecord(call, `${relations}/${relation.id}`, 1)).status).toBe(403)
  await grant("organization:write").run()
  expect(await send(relation)).toMatchObject({
    status: 409,
    error: "organization_relation_from_unavailable",
  })

  const writer = await setup(["organization:write"])
  expect((await writer.send()).status).toBe(403)
  expect((await writer.send(relation)).status).toBe(403)
})

test("関係を登録して直し、再送には同じ版を返し、取り違えた組織と種類は直せない", async () => {
  const { send, organization } = await setup()
  const company = await organization()
  const association = await organization("Example Association")
  const relation = relationOf(company, association, { note: "Regular member" })
  const key = crypto.randomUUID()
  for (let attempt = 0; attempt < 2; attempt += 1) {
    expect(await send(relation, key)).toMatchObject({
      status: 200,
      body: { id: relation.id, revision: 1 },
    })
  }
  expect(await send({ ...relation, note: "Other" }, key)).toMatchObject({
    status: 409,
    error: "idempotency_key_reused",
  })
  expect(await send(relationOf(company, crypto.randomUUID()))).toMatchObject({
    status: 409,
    error: "organization_relation_to_unavailable",
  })
  expect(await send({ ...relation, expected_revision: 1, kind: "parent_of" })).toMatchObject({
    status: 409,
    error: "organization_relation_subject_fixed",
  })

  // 同じ版を読んだ二人が同時に直すと、一人だけが通る。
  const edits = await Promise.all(
    ["2028-04-01", "2029-04-01"].map((ends_on) =>
      send({ ...relation, expected_revision: 1, ends_on }),
    ),
  )
  expect(edits.map((edit) => edit.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(edits.find((edit) => edit.status === 409)).toMatchObject({
    error: "organization_relation_revision_conflict",
  })
  const history = await send(undefined, undefined, `${relations}?id=${relation.id}&history=true`)
  expect(history.body).toMatchObject({
    data: [{ revision: 2 }, { revision: 1, ends_on: null, note: "Regular member" }],
    next_offset: null,
  })
})

test("自分自身との関係、逆さの期間、知らない種類、余分な項目は断る", async () => {
  const { send, organization } = await setup()
  const company = await organization()
  const association = await organization("Example Association")
  for (const invalid of [
    { to_organization_id: company },
    { ends_on: "2027-04-01" },
    { starts_on: "2027-02-30" },
    { kind: "partner_of" },
    { note: " " },
    { reason: "Unknown field" },
  ]) {
    expect((await send(relationOf(company, association, invalid))).status).toBe(400)
  }
  expect((await send(undefined, undefined, `${relations}?history=true`)).status).toBe(400)
})

test("同じ組と種類の期間は重ならず、同時に届いた最初の登録も片方だけが残る", async () => {
  const { send, organization, idsOf } = await setup()
  const company = await organization()
  const association = await organization("Example Association")
  const raced = await Promise.all([
    send(relationOf(company, association, { ends_on: "2028-04-01" })),
    send(relationOf(company, association, { starts_on: null, ends_on: "2028-04-01" })),
  ])
  expect(raced.map((result) => result.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(raced.find((result) => result.status === 409)).toMatchObject({
    error: "organization_relation_overlap",
  })
  expect(await idsOf(`organization_id=${company}`)).toHaveLength(1)

  // 終わった後の再加入は別の関係として持てる。その始まりを、前の関係に重なるまで早められない。
  const rejoined = relationOf(company, association, { starts_on: "2028-04-01" })
  expect((await send(rejoined)).status).toBe(200)
  expect(await send({ ...rejoined, expected_revision: 1, starts_on: "2028-03-31" })).toMatchObject({
    status: 409,
    error: "organization_relation_overlap",
  })
  expect((await send({ ...rejoined, expected_revision: 1, starts_on: "2028-05-01" })).status).toBe(
    200,
  )
})

test("向きと種類が違えば別の関係で、親は一つに限らず、互いに親でもよい", async () => {
  const { send, organization, idsOf } = await setup()
  const company = await organization()
  const partner = await organization("Example Partner")
  const holding = await organization("Example Group")
  const branch = await organization("Example Branch")
  for (const relation of [
    relationOf(company, partner),
    relationOf(partner, company),
    relationOf(company, partner, { kind: "parent_of" }),
    relationOf(partner, company, { kind: "parent_of" }),
    relationOf(holding, company, { kind: "parent_of" }),
    relationOf(branch, company, { kind: "branch_of" }),
  ]) {
    expect((await send(relation)).status).toBe(200)
  }
  expect(await idsOf(`organization_id=${company}&kind=parent_of`)).toHaveLength(3)
  expect(await idsOf(`organization_id=${company}&kind=branch_of`)).toHaveLength(1)
})

test("組織の識別子から、その日の関係を両方の向きで引き、続きを読める", async () => {
  const { send, organization, idsOf } = await setup()
  const company = await organization()
  const association = await organization("Example Association")
  const parent = await organization("Example Group")
  const joined = relationOf(company, association, { ends_on: "2028-04-01" })
  const owned = relationOf(parent, company, { kind: "parent_of", starts_on: null })
  const merged = relationOf(association, parent, { starts_on: "2028-04-01" })
  for (const relation of [joined, owned, merged]) {
    expect((await send(relation)).status).toBe(200)
  }
  const both = [joined.id, owned.id].toSorted()
  expect((await idsOf(`organization_id=${company}&on=2027-04-01`)).toSorted()).toEqual(both)
  expect(await idsOf(`organization_id=${company}&on=2028-04-01`)).toEqual([owned.id])
  expect(await idsOf(`organization_id=${parent}&on=2027-04-01`)).toEqual([owned.id])
  expect(await idsOf(`organization_id=${association}&on=2027-04-01`)).toEqual([joined.id])
  expect(await idsOf(`organization_id=${association}&kind=member_of`)).toHaveLength(2)

  const first = await send(undefined, undefined, `${relations}?organization_id=${company}&limit=1`)
  expect(first.body).toMatchObject({ data: [{ id: both[0] }], next_offset: 1 })
  expect(await idsOf(`organization_id=${company}&limit=1&offset=1`)).toEqual([both[1]])
  expect(await idsOf("offset=1000000")).toEqual([])
})

test("関係のどちらかの側にある組織は消せず、関係を消せば消せ、ログを残さない", async () => {
  const { db, call, send, organization } = await setup()
  const company = await organization()
  const association = await organization("Example Association")
  const relation = relationOf(company, association)
  expect((await send(relation)).status).toBe(200)
  for (const id of [company, association]) {
    expect(await deleteRecord(call, `${root}/${id}`, 1)).toMatchObject({
      status: 409,
      error: "organization_referenced",
    })
  }

  expect((await send({ ...relation, expected_revision: 1, note: "Left" })).status).toBe(200)
  expect(await deleteRecord(call, `${relations}/${relation.id}`, 1)).toMatchObject({
    status: 409,
    error: "organization_relation_revision_conflict",
  })
  expect(await deleteRecord(call, `${relations}/${relation.id}`, 2)).toMatchObject({
    status: 200,
    body: { id: relation.id, deleted_revisions: 2 },
  })
  expect(await deleteRecord(call, `${relations}/${relation.id}`, 2)).toMatchObject({
    status: 404,
    error: "organization_relation_not_found",
  })
  for (const id of [company, association]) {
    expect((await deleteRecord(call, `${root}/${id}`, 1)).status).toBe(200)
  }
  const logged = await db
    .prepare("SELECT count(*) AS count FROM system_audit_events WHERE target_id = ?")
    .bind(relation.id)
    .first<number>("count")
  expect(logged).toBe(0)
})

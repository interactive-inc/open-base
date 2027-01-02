import { expect, test } from "vitest"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"

test("取引先は組織か人物の主体を必ず指し、主体の機能と参照の権限を確かめ、主体を変えず、同じ主体を二つの取引先に使わない", async () => {
  const { call, grant, subjectOf } = await employedApiFixture(
    "/external/",
    "counterparty,organization,person",
    ["counterparty:read", "counterparty:write"],
  )
  const failure = async (body: unknown, enabled?: string) => {
    const response = await call("counterparties", body, undefined, enabled)
    const { error } = (await response.json()) as { error?: string }
    return { status: response.status, error }
  }
  const party = {
    id: crypto.randomUUID(),
    name: "Example",
    party_type: "organization",
    relationships: [{ role: "supplier", starts_on: null, ends_on: null }],
    expected_revision: 0,
    status: "active",
    reason: "Register",
  }
  expect((await call("counterparties", party)).status).toBe(400)
  const subjected = await subjectOf(party)
  expect(await failure(subjected)).toMatchObject({
    status: 403,
    error: "counterparty_subject_forbidden",
  })
  await grant("organization:read").run()
  expect(await failure(subjected, "counterparty,person")).toMatchObject({
    status: 403,
    error: "counterparty_subject_forbidden",
  })
  const unknown = { ...party, subject: { type: "organization", id: crypto.randomUUID() } }
  expect(await failure(unknown)).toMatchObject({
    status: 404,
    error: "counterparty_subject_not_found",
  })
  // 個人の取引先は人物を、法人の取引先は組織を指す。
  const individual = { ...subjected, party_type: "individual" }
  expect((await call("counterparties", individual)).status).toBe(400)
  const sample = "１２３４－５６７８－９０１８"
  const rejected = await call("counterparties", { ...subjected, reason: sample })
  expect(rejected.status).toBe(400)
  expect(await rejected.text()).not.toContain(sample)
  expect((await call("counterparties", subjected)).status).toBe(200)
  const duplicate = { ...subjected, id: crypto.randomUUID(), name: "Duplicate" }
  expect(await failure(duplicate)).toMatchObject({
    status: 409,
    error: "counterparty_subject_taken",
  })
  const { subject: other } = await subjectOf({ id: crypto.randomUUID() })
  const moved = { ...subjected, expected_revision: 1, subject: other }
  expect((await call("counterparties", moved)).status).toBe(409)
  // 取引形態を落として顧客にすり替える変更は拒否する。
  const { party_type: _, ...untyped } = subjected
  expect((await call("counterparties", { ...untyped, expected_revision: 1 })).status).toBe(409)
  const renamed = { ...subjected, name: "Updated", expected_revision: 1 }
  expect((await call("counterparties", renamed)).status).toBe(200)
})

test("担当の従業員は在籍する人だけに決め、担当を知らない利用側の保存では消えず、担当で絞れる", async () => {
  const { call, fixture, person, subjectOf } = await employedApiFixture(
    "/external/",
    "counterparty,organization",
    ["counterparty:read", "counterparty:write", "organization:read"],
  )
  const partyOf = (extra: Record<string, unknown> = {}) =>
    subjectOf({
      id: crypto.randomUUID(),
      name: "Example",
      expected_revision: 0,
      status: "active",
      ...extra,
    })
  const idsOf = async (owner: string) => {
    const response = await call(`counterparties?owner_employee_id=${owner}`)
    const { data } = (await response.json()) as { data: { id: string }[] }
    return data.map(({ id }) => id)
  }
  const other = fixture.people[0]!.employeeId
  const unowned = await partyOf()
  const party = { ...unowned, owner_employee_id: person.employeeId }
  const plain = await partyOf()

  const unknown = await call(
    "counterparties",
    await partyOf({ owner_employee_id: crypto.randomUUID() }),
  )
  expect(unknown.status).toBe(409)
  expect(await unknown.text()).toContain("counterparty_owner_unavailable")
  expect((await call("counterparties", party)).status).toBe(200)
  expect((await call("counterparties", plain)).status).toBe(200)
  expect(await idsOf(person.employeeId)).toEqual([party.id])

  const unaware = { ...unowned, name: "Renamed", expected_revision: 1 }
  const key = crypto.randomUUID()
  // 同じ要求が同時に二度届いても、版は一つだけ足す。
  for (const response of await Promise.all([
    call("counterparties", unaware, key),
    call("counterparties", unaware, key),
  ])) {
    expect(await response.json()).toEqual({ id: party.id, revision: 2 })
  }
  expect(await idsOf(person.employeeId)).toEqual([party.id])

  const next = { ...unaware, expected_revision: 2 }
  // 同じ版を同時に直した二つは、片方だけが残る。
  const raced = await Promise.all([
    call("counterparties", { ...next, owner_employee_id: other }),
    call("counterparties", { ...next, owner_employee_id: other, name: "Raced" }),
  ])
  expect(raced.map(({ status }) => status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(await idsOf(person.employeeId)).toEqual([])
  expect(await idsOf(other)).toEqual([party.id])

  const cleared = { ...next, expected_revision: 3, owner_employee_id: null }
  expect((await call("counterparties", cleared)).status).toBe(200)
  expect(await idsOf(other)).toEqual([])
})

test("会社の番号で探せ、別の取引先と重ねず、利用を止めても番号を持ち続け、外すか消すと使い直せる", async () => {
  const { call, subjectOf } = await employedApiFixture("/external/", "counterparty,organization", [
    "counterparty:read",
    "counterparty:write",
    "organization:read",
  ])
  const partyOf = (extra: Record<string, unknown> = {}) =>
    subjectOf({
      id: crypto.randomUUID(),
      name: "Example",
      expected_revision: 0,
      status: "active",
      ...extra,
    })
  const save = async (body: unknown) => {
    const response = await call("counterparties", body)
    const { error } = (await response.json()) as { error?: string }
    return [response.status, error]
  }
  const list = async (query: string) => {
    const response = await call(`counterparties?${query}`)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: Record<string, unknown>[] }).data
  }
  const taken = [409, "counterparty_code_taken"]
  const [first, second] = [await partyOf(), await partyOf()]

  // 同じ番号の二つが同時に届いても、片方だけが残り、もう片方は理由を返す。
  const raced = await Promise.all([
    save({ ...first, code: "C-0001" }),
    save({ ...second, code: "Ｃ－０００１" }),
  ])
  expect(raced).toContainEqual([200, undefined])
  expect(raced).toContainEqual(taken)
  const [holder, other] = raced[0]?.[0] === 200 ? [first, second] : [second, first]

  expect(await save({ ...other, code: null })).toEqual([200, undefined])
  expect(await save({ ...other, expected_revision: 1, code: "C-0001" })).toEqual(taken)
  for (const code of ["C-0001", "Ｃ－０００１", "Ｃー０００１"]) {
    expect(await list(`code=${encodeURIComponent(code)}`)).toMatchObject([
      { id: holder.id, code: "C-0001" },
    ])
  }
  expect(await list("code=C-000")).toEqual([])
  expect((await call("counterparties?code=")).status).toBe(400)

  // 番号を知らない利用側が利用を止めても、番号は残る。
  const stopped = { ...holder, expected_revision: 1, status: "inactive" }
  expect(await save(stopped)).toEqual([200, undefined])
  expect(await list(`id=${holder.id}`)).toMatchObject([{ status: "inactive", code: "C-0001" }])
  expect(await save({ ...other, expected_revision: 1, code: "C-0001" })).toEqual(taken)
  expect(await save({ ...stopped, expected_revision: 2, code: null })).toEqual([200, undefined])
  expect(await save({ ...other, expected_revision: 1, code: "C-0001" })).toEqual([200, undefined])

  expect(await deleteRecord(call, `counterparties/${other.id as string}`, 2)).toMatchObject({
    status: 200,
  })
  expect(await save({ ...holder, expected_revision: 3, code: "C-0001" })).toEqual([200, undefined])
})

test("商品からサービスへのすり替えを拒否する", async () => {
  const { call } = await employedApiFixture("/", "offering", ["offering:read", "offering:write"])
  const product = {
    id: crypto.randomUUID(),
    name: "Example",
    code: "UNIT",
    type: "product",
    expected_revision: 0,
    status: "active",
    reason: "Register",
  }
  const offerings = "catalog/offerings"
  expect((await call(offerings, product)).status).toBe(200)
  expect(
    (await call(offerings, { ...product, type: "service", expected_revision: 1 })).status,
  ).toBe(409)
  expect(
    (await call(offerings, { ...product, name: "Updated", expected_revision: 1 })).status,
  ).toBe(200)
})

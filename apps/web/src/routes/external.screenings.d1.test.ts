import { expect, test } from "vitest"
import {
  cleared,
  screeningOf,
} from "@open-base/core/external/screening/test/screening.test-support"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"

const root = "external/screenings"
const features = "counterparty,organization,person,screening"
const parties = ["organization:read", "person:read"]

type Json = Record<string, unknown>
type Row = Json & { id: string; revision: number }
type Who = "requester" | "checker" | "reader"
type Options = Readonly<{ key?: string; features?: string; now?: string }>

/** 試験で使う確認の日（2027-04-01）より後の時刻。確認した日が今日より後の結果は断られる。 */
const afterCheck = "2027-04-10T00:00:00Z"

/**
 * 組織と人物を一つずつ登録し、依頼だけの人（requester）、確認する人（checker）、確認の権限を一つも持たずに相手と取引先を
 * 読めて変えられる人（reader）を用意する。
 */
async function setup() {
  const api = await employedApiFixture("/", features, [...parties, "screening:request"], 0)
  const { db, fixture } = api
  const people = {
    requester: api.person,
    checker: fixture.people[1]!,
    reader: fixture.people[2]!,
  }
  for (const [name, permissions] of [
    ["checker", [...parties, "screening:read", "screening:write"]],
    [
      "reader",
      [...parties, "organization:write", "person:write", "counterparty:read", "counterparty:write"],
    ],
  ] as const) {
    const role = crypto.randomUUID()
    await db.batch([
      db
        .prepare(
          "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,?,'custom',?,0,0)",
        )
        .bind(role, `custom:${name}`, name),
      db
        .prepare(
          "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)",
        )
        .bind(crypto.randomUUID(), people[name].accountId, role),
      ...permissions.map((permission) =>
        db
          .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
          .bind(role, permission),
      ),
    ])
  }
  const call = (who: Who, path: string, body?: Json, options: Options = {}) =>
    api.call(
      path,
      body,
      options.key,
      options.features,
      undefined,
      people[who],
      options.now ?? afterCheck,
    )
  const register = async (path: string, body: Json) => {
    const id = crypto.randomUUID()
    const response = await call("reader", path, { id, expected_revision: 0, ...body })
    expect(response.status).toBe(200)
    return id
  }
  const organization = {
    type: "organization" as const,
    id: await register("external/organizations", {
      name: "Example Holdings",
      aliases: [],
      corporate_number: null,
      status: "active",
    }),
  }
  const person = {
    type: "person" as const,
    id: await register("external/people", {
      name: "Alex Example",
      kana: null,
      status: "active",
    }),
  }
  await register("external/counterparties", {
    name: "Example Holdings",
    subject: organization,
    status: "active",
  })
  const save = async (who: Who, body: Json, options?: Options) => {
    const response = await call(who, root, body, options)
    return { status: response.status, ...((await response.json()) as Json) }
  }
  const list = async (query = "") => {
    const response = await call("checker", `${root}?${query}`)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: Row[] }).data
  }
  const remove = (who: Who, path: string, revision: number) =>
    deleteRecord(api.call, path, revision, people[who])
  return { db, api, call, save, list, remove, organization, person }
}

test("最新の確認が失効したときと同日に懸念があったときは一覧のページに関わらず再確認に回す", async () => {
  const { organization, save, call } = await setup()
  const query = root + "?limit=1&organization_id=" + organization.id
  const read = async (now = afterCheck) => (await call("checker", query, undefined, { now })).json()
  const first = screeningOf({ ...cleared, subject: organization })
  const latest = screeningOf({
    ...cleared,
    subject: organization,
    checked_on: "2027-04-09",
    valid_until: "2027-04-10",
  })
  for (const check of [first, latest]) {
    expect(await save("checker", check)).toMatchObject({ status: 200 })
  }
  expect(await read()).toMatchObject({
    clearance: {
      status: "clear",
      valid_until: "2027-04-10",
      sources: [{ id: latest.id, revision: 1 }],
    },
  })
  expect(await read("2027-04-11T00:00:00Z")).toMatchObject({ clearance: { status: "review" } })
  expect(
    await save("checker", {
      ...latest,
      id: crypto.randomUUID(),
      result: "concern",
      note: "Check again",
    }),
  ).toMatchObject({ status: 200 })
  expect(await read()).toMatchObject({ clearance: { status: "review" } })
  expect((await call("reader", query)).status).toBe(403)
})

test("相手と取引先を読めて変えられる人にも、確認の有無も結果も見せない", async () => {
  const { call, save, remove, organization, person } = await setup()
  const checks = [organization, person].map((subject) =>
    screeningOf({ subject, ...cleared, result: "concern", method: "Zebra list", note: "Grounds" }),
  )
  for (const check of checks) {
    expect(await save("checker", check)).toEqual({ status: 200, id: check.id, revision: 1 })
    expect((await save("reader", check)).status).toBe(403)
    expect(await remove("reader", `${root}/${check.id}`, 1)).toMatchObject({ status: 403 })
  }
  expect((await call("reader", root)).status).toBe(403)
  expect((await save("reader", screeningOf({ subject: organization }))).status).toBe(403)

  for (const [path, name] of [
    [`external/organizations?id=${organization.id}&history=true`, "Example Holdings"],
    [`external/people?id=${person.id}&history=true`, "Alex Example"],
    ["external/counterparties?search=Example", "Example Holdings"],
  ] as const) {
    const text = await (await call("reader", path)).text()
    expect(text).toContain(name)
    expect(text).not.toMatch(/screening|concern|zebra|grounds|checked_on|valid_until/i)
  }
  for (const path of ["external/organizations", "external/people", "external/counterparties"]) {
    expect(await (await call("reader", `${path}?search=zebra`)).json()).toMatchObject({ data: [] })
  }
})

test("依頼だけの人は確認を頼めるが、結果も、頼んだ後の続きも読めず、どの結果の後も同じ応答を受ける", async () => {
  const { call, save, remove, organization, person } = await setup()
  for (const [subject, result] of [
    [organization, "clear"],
    [person, "concern"],
  ] as const) {
    const request = screeningOf({ subject })
    expect(await save("requester", request)).toEqual({ status: 200, id: request.id, revision: 1 })
    // 頼んだ本人でも、依頼を直すこと、結果を付けること、消すことはできない。
    for (const extra of [{ note: "More" }, { ...cleared, result }]) {
      expect((await save("requester", { ...request, ...extra, expected_revision: 1 })).status).toBe(
        403,
      )
    }
    expect((await save("requester", screeningOf({ subject, ...cleared }))).status).toBe(403)
    expect(await remove("requester", `${root}/${request.id}`, 1)).toMatchObject({ status: 403 })
    for (const query of ["", `?id=${request.id}`, "?status=requested"]) {
      expect((await call("requester", root + query)).status).toBe(403)
    }
    // 待っている依頼があることは分かるが、断る文は中身を言わない。
    const pending = await save("requester", screeningOf({ subject }))
    expect(pending).toMatchObject({ status: 409, error: "screening_request_pending" })
    expect(JSON.stringify(pending)).not.toContain(request.id)

    expect(
      await save("checker", { ...request, ...cleared, result, expected_revision: 1 }),
    ).toMatchObject({ status: 200, revision: 2 })
    // 終わった依頼と同じ識別子で送っても、結果は分からない。
    expect(await save("requester", { ...request, note: "Again" })).toMatchObject({
      status: 409,
      error: "screening_revision_conflict",
    })
    expect(await save("requester", screeningOf({ subject }))).toMatchObject({ status: 200 })
  }
  const other = screeningOf({ subject: { type: "organization", id: crypto.randomUUID() } })
  expect(await save("requester", other)).toMatchObject({
    status: 404,
    error: "screening_subject_not_found",
  })
})

test("機能が無効なら使えず、相手の機能か参照の権限が無ければ、相手があるかを答えずに断る", async () => {
  const { db, call, save, organization, person } = await setup()
  expect(
    (await call("checker", root, undefined, { features: "counterparty,organization,person" }))
      .status,
  ).toBe(404)
  const request = screeningOf({ subject: person })
  expect(await save("requester", request, { features: "organization,screening" })).toMatchObject({
    status: 403,
    error: "screening_subject_forbidden",
  })
  expect(
    await save("requester", screeningOf({ subject: organization }), {
      features: "organization,screening",
    }),
  ).toMatchObject({ status: 200 })
  expect(await save("requester", request)).toMatchObject({ status: 200 })

  await db
    .prepare("DELETE FROM system_iam_role_permissions WHERE permission_key='person:read'")
    .run()
  for (const id of [person.id, crypto.randomUUID()]) {
    expect(
      await save("checker", screeningOf({ subject: { type: "person", id }, ...cleared })),
    ).toMatchObject({ status: 403, error: "screening_subject_forbidden" })
  }
  // 人物を読めなくても、頼まれた確認の結果は付けられる。
  expect(await save("checker", { ...request, ...cleared, expected_revision: 1 })).toMatchObject({
    status: 200,
    revision: 2,
  })
})

test("結果を付け、直し、取り消すと、前の結果と理由が履歴に残る", async () => {
  const { call, save, list, organization, person } = await setup()
  const check = screeningOf({ subject: organization, ...cleared })
  const key = crypto.randomUUID()
  for (let count = 0; count < 2; count++) {
    expect(await save("checker", check, { key })).toEqual({
      status: 200,
      id: check.id,
      revision: 1,
    })
  }
  expect(await save("checker", { ...check, result: "concern" }, { key })).toMatchObject({
    status: 409,
    error: "idempotency_key_reused",
  })

  // 同じ版を前提にした二つの訂正は、どちらか一つだけが次の版になる。
  const corrected = { ...check, expected_revision: 1, result: "concern", reason: "Found later" }
  const edits = await Promise.all([
    save("checker", corrected),
    save("checker", { ...corrected, method: "Other" }),
  ])
  expect(edits.map((edit) => edit.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(edits.find((edit) => edit.status === 409)).toMatchObject({
    error: "screening_revision_conflict",
  })
  expect(
    await save("checker", { ...corrected, subject: person, expected_revision: 2 }),
  ).toMatchObject({ status: 409, error: "screening_subject_fixed" })
  const cancelled = screeningOf({
    id: check.id,
    subject: organization,
    status: "cancelled",
    expected_revision: 2,
    reason: "Wrong party",
  })
  expect(await save("checker", cancelled)).toMatchObject({ status: 200, revision: 3 })
  expect(await save("checker", { ...cancelled, expected_revision: 3 })).toMatchObject({
    status: 409,
    error: "invalid_screening_transition",
  })
  expect(await list(`id=${check.id}&history=true`)).toMatchObject([
    { revision: 3, status: "cancelled", result: null, reason: "Wrong party" },
    { revision: 2, status: "completed", result: "concern", reason: "Found later" },
    { revision: 1, status: "completed", result: "clear", method: "Public records" },
  ])

  const other = screeningOf({ subject: person, ...cleared })
  expect(await save("checker", other)).toMatchObject({ status: 200 })
  expect((await list(`person_id=${person.id}&status=completed`)).map((row) => row.id)).toEqual([
    other.id,
  ])
  expect(await list(`organization_id=${organization.id}&status=completed`)).toEqual([])

  for (const body of [
    { ...other, result: null },
    { ...other, checked_on: null },
    { ...other, valid_until: "2027-03-31" },
    { ...other, reason: " " },
    { ...other, approved: true },
    screeningOf({ subject: person, method: "Phone" }),
  ]) {
    expect((await call("checker", root, body)).status).toBe(400)
  }
  for (const query of [
    `organization_id=${organization.id}&person_id=${person.id}`,
    "search=Example",
    "history=true",
  ]) {
    expect((await call("checker", `${root}?${query}`)).status).toBe(400)
  }
  expect((await call("checker", root, other, { key: "not-a-uuid" })).status).toBe(400)
})

test("確認した日が会社の今日より後の結果を断り、日付が変われば受ける", async () => {
  const { save, organization } = await setup()
  const check = screeningOf({ subject: organization, ...cleared, checked_on: "2027-04-11" })
  expect(await save("checker", check, { now: "2027-04-10T14:59:59Z" })).toMatchObject({
    status: 409,
    error: "screening_checked_in_future",
  })
  expect(await save("checker", check, { now: "2027-04-10T15:00:00Z" })).toMatchObject({
    status: 200,
    revision: 1,
  })
})

test("監査には識別子と版だけを残し、残せなければ結果を返さない", async () => {
  const { db, call, save, list, remove, person } = await setup()
  const check = screeningOf({ subject: person, ...cleared, method: "Zebra list", note: "Grounds" })
  expect(await save("checker", check)).toMatchObject({ status: 200 })
  expect(await list(`person_id=${person.id}`)).toHaveLength(1)
  const request = screeningOf({ subject: person })
  expect(await save("requester", request)).toMatchObject({ status: 200 })
  expect(await remove("checker", `${root}/${request.id}`, 1)).toMatchObject({ status: 200 })

  const events = (
    await db
      .prepare(
        "SELECT action, action || coalesce(target_id,'') || coalesce(metadata_json,'') || coalesce(before_json,'') || coalesce(after_json,'') AS detail FROM system_audit_events WHERE action LIKE 'screening.%' ORDER BY rowid",
      )
      .all<{ action: string; detail: string }>()
  ).results
  expect(events.map((event) => event.action)).toEqual([
    "screening.record.saved",
    "screening.records.read", // 一覧のページ外を含む判定の根拠
    "screening.records.read", // 一覧のページ
    "screening.record.saved",
    "screening.record.deleted",
  ])
  expect(events[1]!.detail).toContain(check.id)
  expect(events[2]!.detail).toContain(check.id)
  const details = events.map((event) => event.detail).join()
  expect(details).not.toContain(person.id)
  expect(details).not.toMatch(/clear|concern|zebra|grounds|2027-04-01|alex/i)

  await db
    .prepare(
      "CREATE TRIGGER block_screening_audit BEFORE INSERT ON system_audit_events WHEN NEW.action LIKE 'screening.%' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run()
  const unread = await call("checker", `${root}?person_id=${person.id}`)
  expect(unread.status).toBe(503)
  expect(await unread.text()).not.toMatch(/clear|zebra|grounds/i)
  expect((await save("requester", request)).status).not.toBe(200)
  expect(await db.prepare("SELECT count(*) AS count FROM screening_revisions").first("count")).toBe(
    1,
  )
})

test("結果を付けていない依頼だけを消し、結果を付けた記録と、確認のある相手は残す", async () => {
  const { db, save, list, remove, organization, person } = await setup()
  const request = screeningOf({ subject: person })
  expect(await save("requester", request)).toMatchObject({ status: 200 })
  const refusedPerson = await remove("reader", `external/people/${person.id}`, 1)
  expect(refusedPerson).toMatchObject({ status: 409, error: "person_referenced" })
  expect(JSON.stringify(refusedPerson.body)).not.toMatch(/screening|確認/)
  expect(await remove("checker", `${root}/${request.id}`, 2)).toMatchObject({
    status: 409,
    error: "screening_revision_conflict",
  })
  expect(await remove("checker", `${root}/${request.id}`, 1)).toMatchObject({
    status: 200,
    body: { id: request.id, deleted_revisions: 1 },
  })
  expect(await remove("checker", `${root}/${request.id}`, 1)).toMatchObject({
    status: 404,
    error: "screening_not_found",
  })
  expect(await countAuditEvents(db, "screening.record.deleted", request.id)).toBe(1)
  expect(await remove("reader", `external/people/${person.id}`, 1)).toMatchObject({ status: 200 })

  // 取引先が指していない組織でも、確認があれば消さない。
  const check = screeningOf({ subject: organization, ...cleared })
  expect(await save("checker", check)).toMatchObject({ status: 200 })
  await db.prepare("DELETE FROM counterparty_catalog_revisions").run()
  const refusedOrganization = await remove("reader", `external/organizations/${organization.id}`, 1)
  expect(refusedOrganization).toMatchObject({ status: 409, error: "organization_referenced" })
  expect(JSON.stringify(refusedOrganization.body)).not.toMatch(/screening|確認/)
  const cancelled = screeningOf({ id: check.id, subject: organization, status: "cancelled" })
  expect(await save("checker", { ...cancelled, expected_revision: 1 })).toMatchObject({
    status: 200,
  })
  for (const revision of [1, 2]) {
    expect(await remove("checker", `${root}/${check.id}`, revision)).toMatchObject({
      status: 409,
      error: "screening_result_retained",
    })
  }
  expect(await list()).toHaveLength(1)
})

test("依頼を消すことと結果を付けることが重なっても、付いた結果は失われない", async () => {
  const { save, list, remove, organization } = await setup()
  const request = screeningOf({ subject: organization })
  expect(await save("requester", request)).toMatchObject({ status: 200 })
  const [removed, completed] = await Promise.all([
    remove("checker", `${root}/${request.id}`, 1),
    save("checker", { ...request, ...cleared, expected_revision: 1 }),
  ])
  const rows = await list()
  if (completed.status === 200) {
    expect(removed.status).toBe(409)
    expect(rows).toMatchObject([{ id: request.id, revision: 2, result: "clear" }])
  } else {
    expect(completed.status).toBe(409)
    expect(removed.status).toBe(200)
    expect(rows).toEqual([])
  }
})

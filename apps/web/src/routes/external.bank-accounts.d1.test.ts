import { expect, test } from "vitest"
import { bankAccountOf } from "@open-base/core/external/bank-account/test/bank-account.test-support"
import { countAuditEvents } from "@tests/count-audit-events"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"

const permissions = [
  "counterparty:read",
  "counterparty:write",
  "organization:read",
  "bank_account:read",
  "bank_account:write",
]

type Json = Record<string, unknown>
type Page = { data: Json[]; next_offset: number | null }

/** 取引先を一つ登録し、口座を保存、一覧、削除する関数を返す。 */
async function setup(granted: string[] = permissions) {
  const api = await employedApiFixture("/", "counterparty,organization,bank-account", permissions)
  const party = await api.subjectOf({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Holdings",
    status: "active",
  })
  expect((await api.call("external/counterparties", party)).status).toBe(200)
  await api.db
    .prepare(
      "DELETE FROM system_iam_role_permissions WHERE role_id=? AND permission_key NOT IN (SELECT value FROM json_each(?))",
    )
    .bind(api.role, JSON.stringify(granted))
    .run()
  const save = async (body: Json, key?: string) => {
    const response = await api.call("external/bank-accounts", body, key)
    return { status: response.status, ...((await response.json()) as Json) }
  }
  const list = async (query = "") => {
    const response = await api.call(`external/bank-accounts?${query}`)
    expect(response.status).toBe(200)
    return (await response.json()) as Page
  }
  const remove = (id: string, revision: number) =>
    deleteRecord(api.call, `external/bank-accounts/${id}`, revision)
  const accountOf = (extra: Parameters<typeof bankAccountOf>[0] = {}) =>
    bankAccountOf({ counterparty_id: party.id, holder_name: "Alex Example", ...extra })
  return { ...api, party, save, list, remove, accountOf }
}

test("取引先を読めて変えられる人にも、口座の有無も中身も見せない", async () => {
  const { call, save, list, remove, accountOf, grant, party } = await setup(permissions.slice(0, 3))
  const account = accountOf()
  expect((await call("external/bank-accounts")).status).toBe(403)
  expect((await save(account)).status).toBe(403)
  expect(await remove(account.id, 1)).toMatchObject({ status: 403 })

  // 変更だけの権限では、同じ口座がもうあるという断りから番号を確かめられるので、書き込みにも参照の権限を求める。
  await grant("bank_account:write").run()
  expect((await save(account)).status).toBe(403)
  expect(await remove(account.id, 1)).toMatchObject({ status: 403 })
  await grant("bank_account:read").run()
  expect(await save(account)).toEqual({ status: 200, id: account.id, revision: 1 })
  expect((await list()).data).toHaveLength(1)

  for (const path of [
    "external/counterparties",
    `external/counterparties?id=${party.id}&history=true`,
    "external/counterparties?search=Example",
  ]) {
    const text = await (await call(path)).text()
    expect(text).toContain("Example Holdings")
    expect(text).not.toMatch(/alex|0012345|example bank|bank_account|holder/i)
  }
  for (const search of ["Alex", "0012345", "Example Bank"]) {
    expect(
      await (await call(`external/counterparties?search=${encodeURIComponent(search)}`)).json(),
    ).toEqual({ data: [], next_offset: null })
  }
})

test("機能を無効にするか、前提の取引先を無効にすると、口座は使えない", async () => {
  const { call } = await setup()
  for (const features of ["counterparty,organization", "bank-account,organization"]) {
    expect((await call("external/bank-accounts", undefined, undefined, features)).status).toBe(404)
  }
})

test("読んだ識別子と版だけを監査に残し、残せなければ番号を返さない", async () => {
  const { db, call, save, list, remove, accountOf } = await setup()
  const account = accountOf()
  expect(await save(account)).toMatchObject({ status: 200 })
  expect(await save({ ...account, expected_revision: 1, number: "7654321" })).toMatchObject({
    status: 200,
  })
  expect((await list("search=alex")).data).toMatchObject([{ id: account.id, revision: 2 }])
  expect(await remove(account.id, 2)).toMatchObject({ status: 200 })
  const other = accountOf()
  expect(await save(other)).toMatchObject({ status: 200 })

  const events = (
    await db
      .prepare(
        "SELECT action, action || coalesce(target_id,'') || coalesce(metadata_json,'') || coalesce(before_json,'') || coalesce(after_json,'') AS detail FROM system_audit_events WHERE action LIKE 'bank_account.%' ORDER BY rowid",
      )
      .all<{ action: string; detail: string }>()
  ).results
  expect(events.map((event) => event.action)).toEqual([
    "bank_account.record.saved",
    "bank_account.record.saved",
    "bank_account.records.read",
    "bank_account.record.deleted",
    "bank_account.record.saved",
  ])
  expect(events[2]!.detail).toContain(account.id)
  expect(events.map((event) => event.detail).join()).not.toMatch(
    /alex|0012345|7654321|example bank|head office/i,
  )

  await db
    .prepare(
      "CREATE TRIGGER block_bank_account_audit BEFORE INSERT ON system_audit_events WHEN NEW.action LIKE 'bank_account.%' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run()
  const unread = await call(`external/bank-accounts?id=${other.id}`)
  expect(unread.status).toBe(503)
  expect(await unread.text()).not.toMatch(/alex|0012345/i)
  // 監査に残せなければ、保存も削除も行わない。
  expect((await save({ ...other, expected_revision: 1, number: "1" })).status).not.toBe(200)
  expect((await remove(other.id, 1)).status).not.toBe(200)
  expect(
    await db
      .prepare("SELECT max(revision) AS revision FROM bank_account_revisions WHERE record_id=?")
      .bind(other.id)
      .first("revision"),
  ).toBe(1)
})

test("番号を直すと前の番号と理由が履歴に残り、理由の無い版と、先頭の0が落ちた番号を断る", async () => {
  const { call, save, list, accountOf } = await setup()
  const account = accountOf({ number: "０01-2345" })
  const key = crypto.randomUUID()
  expect(await save(account, key)).toEqual({ status: 200, id: account.id, revision: 1 })
  expect(await save(account, key)).toEqual({ status: 200, id: account.id, revision: 1 })
  expect(await save({ ...account, number: "1" }, key)).toMatchObject({
    status: 409,
    error: "idempotency_key_reused",
  })

  const moved = { ...account, expected_revision: 1, number: "7654321", reason: "Moved" }
  // 同じ版を前提にした二つの訂正は、どちらか一つだけが次の版になる。
  const edits = await Promise.all([save(moved), save({ ...moved, number: "7654322" })])
  expect(edits.map((edit) => edit.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(edits.find((edit) => edit.status === 409)).toMatchObject({
    error: "bank_account_revision_conflict",
  })
  expect((await list(`id=${account.id}&history=true`)).data).toMatchObject([
    { revision: 2, reason: "Moved" },
    { revision: 1, number: "0012345", reason: "Registered" },
  ])

  const { reason: _reason, ...unexplained } = moved
  for (const body of [
    unexplained,
    { ...moved, reason: " " },
    { ...moved, bank_code: "5" },
    { ...moved, branch_code: "1" },
    { ...moved, number: "1/2" },
    { ...moved, swift: "EXAMXX00" },
  ]) {
    const response = await call("external/bank-accounts", body)
    expect(response.status).toBe(400)
    expect(await response.text()).not.toMatch(/7654321|alex/i)
  }
  expect((await call("external/bank-accounts", account, "not-a-uuid")).status).toBe(400)
})

test("名義の読みで探せ、読みを知らない利用側の訂正では消えず、名義を変えた版には引き継がない", async () => {
  const { save, list, accountOf } = await setup()
  const account = accountOf()
  expect(await save({ ...account, holder_name_kana: "アレックス" })).toMatchObject({ status: 200 })
  expect((await list(`search=${encodeURIComponent("アレックス")}`)).data).toMatchObject([
    { id: account.id, holder_name_kana: "アレックス" },
  ])
  const key = crypto.randomUUID()
  const moved = { ...account, expected_revision: 1, number: "7654321" }
  for (let i = 0; i < 2; i++) {
    expect(await save(moved, key)).toEqual({ status: 200, id: account.id, revision: 2 })
  }
  expect(await save({ ...moved, expected_revision: 2, holder_name: "Renamed" })).toMatchObject({
    status: 200,
  })
  const history = await list(`id=${account.id}&history=true`)
  expect(history.data.map((row) => row.holder_name_kana)).toEqual([
    null,
    "アレックス",
    "アレックス",
  ])
})

test("記録の無い取引先と、参照の権限の無い取引先の口座を登録せず、取引先は後から変えない", async () => {
  const { db, role, save, accountOf } = await setup()
  const unknown = accountOf({ counterparty_id: crypto.randomUUID() })
  expect(await save(unknown)).toMatchObject({
    status: 409,
    error: "bank_account_counterparty_unavailable",
  })
  const account = accountOf()
  expect(await save(account)).toMatchObject({ status: 200 })
  expect(
    await save({ ...account, expected_revision: 1, counterparty_id: crypto.randomUUID() }),
  ).toMatchObject({ status: 409, error: "bank_account_counterparty_fixed" })

  await db
    .prepare(
      "DELETE FROM system_iam_role_permissions WHERE role_id=? AND permission_key='counterparty:read'",
    )
    .bind(role)
    .run()
  expect(await save(accountOf({ number: "9" }))).toMatchObject({
    status: 403,
    error: "counterparty_reference_forbidden",
  })
  // 取引先を読めなくても、登録した口座は直せる。
  expect(await save({ ...account, expected_revision: 1, number: "9" })).toMatchObject({
    status: 200,
    revision: 2,
  })
})

test("同じ取引先に同じ使用中の口座を二つ置かず、国外の口座と二つ目の口座は受ける", async () => {
  const { save, list, party, accountOf } = await setup()
  const account = accountOf()
  expect(await save(account)).toMatchObject({ status: 200 })
  expect(await save(accountOf({ number: "001-2345", bank_name: "Example" }))).toMatchObject({
    status: 409,
    error: "bank_account_duplicate",
  })
  const foreign = accountOf({
    bank_code: "EXAMXX00",
    branch_code: null,
    branch_name: null,
    type: "other",
    number: "XX00 1234 5678 9012",
  })
  expect(await save(foreign)).toMatchObject({ status: 200 })
  expect((await list(`counterparty_id=${party.id}`)).data.map((row) => row.number)).toEqual(
    expect.arrayContaining(["0012345", "XX00123456789012"]),
  )

  // 使わなくなった口座と同じ口座は、新しく登録できる。使用中に戻すと重なるので断る。
  expect(await save({ ...account, expected_revision: 1, status: "closed" })).toMatchObject({
    status: 200,
  })
  expect(await save(accountOf())).toMatchObject({ status: 200 })
  expect(await save({ ...account, expected_revision: 2 })).toMatchObject({
    status: 409,
    error: "bank_account_duplicate",
  })
  expect((await list(`counterparty_id=${party.id}&status=closed`)).data).toHaveLength(1)
})

test("口座のある取引先は消さず、理由は口座と言わない。口座を消すと前の番号も消え、取引先も消せる", async () => {
  const { db, call, save, list, remove, party, accountOf } = await setup()
  const account = accountOf()
  expect(await save(account)).toMatchObject({ status: 200 })
  expect(await save({ ...account, expected_revision: 1, number: "7654321" })).toMatchObject({
    status: 200,
  })
  const refused = await deleteRecord(call, `external/counterparties/${party.id}`, 1)
  expect(refused).toMatchObject({ status: 409, error: "counterparty_referenced" })
  expect(JSON.stringify(refused.body)).not.toMatch(/bank|口座/)

  expect(await remove(account.id, 1)).toMatchObject({
    status: 409,
    error: "bank_account_revision_conflict",
  })
  expect(await remove(account.id, 2)).toMatchObject({
    status: 200,
    body: { id: account.id, deleted_revisions: 2 },
  })
  expect(await remove(account.id, 2)).toMatchObject({
    status: 404,
    error: "bank_account_not_found",
  })
  expect(await countAuditEvents(db, "bank_account.record.deleted", account.id)).toBe(1)
  expect((await list()).data).toEqual([])
  expect(await deleteRecord(call, `external/counterparties/${party.id}`, 1)).toMatchObject({
    status: 200,
  })
})

import { runCreditLimitReviewNotice } from "@/api/scheduled/run-credit-limit-review-notice"
import { expect, test } from "vitest"
import { creditLimitOf } from "@open-base/core/external/credit-limit/test/credit-limit.test-support"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { prepareReview } from "@tests/prepare-review"

const root = "external/credit-limits"
const features = "counterparty,organization,credit-limit"
const procedure = "credit_limit_review@1"

type Json = Record<string, unknown>
type Row = Json & { id: string; revision: number; approval_payload: Json | null }
type Effective = { on: string; data: Json[] }
type Options = Readonly<{
  as?: "requester" | "manager" | "reader"
  key?: string
  procedure?: string | null
  now?: string
}>

/**
 * 取引先を一つ登録し、申請だけの人（requester）、限度額を決める人（manager）、取引先だけを読めて変えられる人（reader）を
 * 用意する。申請は、限度額を決める人ともう一人が承認する。
 */
async function setup() {
  const api = await employedApiFixture(
    "/",
    features,
    ["counterparty:read", "counterparty:write", "organization:read", "credit_limit:request"],
    0,
  )
  const { db, fixture } = api
  const people = {
    requester: api.person,
    manager: fixture.people[2]!,
    reader: fixture.people[3]!,
  }
  for (const [name, permissions] of [
    [
      "manager",
      ["counterparty:read", "credit_limit:read", "credit_limit:request", "credit_limit:write"],
    ],
    ["reader", ["counterparty:read", "counterparty:write"]],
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
  const party = await api.subjectOf({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Holdings",
    status: "active",
  })
  expect((await api.call("external/counterparties", party)).status).toBe(200)
  const call = (path: string, body?: Json, options: Options = {}) =>
    api.call(
      path,
      body,
      options.key,
      features,
      options.procedure === null ? undefined : (options.procedure ?? procedure),
      people[options.as ?? "requester"],
      options.now,
    )
  const save = async (body: Json, options?: Options) => {
    const response = await call(root, body, options)
    return { status: response.status, ...((await response.json()) as Json) }
  }
  const list = async (query = "", options?: Options) => {
    const response = await call(`${root}?${query}`, undefined, options)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: Row[] }).data
  }
  const effective = async (query = "", options: Options = { as: "manager" }) => {
    const response = await call(
      `${root}/effective?counterparty_id=${party.id}${query}`,
      undefined,
      options,
    )
    expect(response.status).toBe(200)
    return (await response.json()) as Effective
  }
  const review = await prepareReview(fixture, api.call, "credit_limit_review")
  /** 申請の最新の版を、申請した本人が承認に回す。 */
  const submit = async (id: string) => review.submit((await list(`id=${id}`))[0]!.approval_payload!)
  const approve = async (application: Awaited<ReturnType<typeof submit>>) => {
    await review.approve(application, 1)
    await review.approve(application, 2)
    return application.id
  }
  const limitOf = (extra: Parameters<typeof creditLimitOf>[0] = {}) =>
    creditLimitOf({ counterparty_id: party.id, limit_minor: 7654321, ...extra })
  const removeParty = () =>
    deleteRecord(api.call, `external/counterparties/${party.id}`, 1, people.reader)
  return {
    db,
    people,
    party,
    call,
    save,
    list,
    effective,
    review,
    submit,
    approve,
    limitOf,
    removeParty,
  }
}

test("取引先を読めて変えられる人にも、限度額と申請の有無も中身も見せない", async () => {
  const { call, save, submit, limitOf, party } = await setup()
  const request = limitOf()
  expect(await save(request)).toEqual({ status: 200, id: request.id, revision: 1 })
  const application = await submit(request.id)

  const as = "reader" as const
  expect((await call(root, undefined, { as })).status).toBe(403)
  expect(
    (await call(`${root}/effective?counterparty_id=${party.id}`, undefined, { as })).status,
  ).toBe(403)
  expect((await save(limitOf(), { as })).status).toBe(403)
  expect((await save(limitOf({ status: "approved" }), { as })).status).toBe(403)
  // 承認に回した本文も、申請した人と判断する人のほかには見せない。
  expect(
    (await call(`company/application-requests/${application.id}`, undefined, { as })).status,
  ).toBe(403)
  for (const path of [
    "external/counterparties",
    `external/counterparties?id=${party.id}&history=true`,
  ]) {
    const text = await (await call(path, undefined, { as })).text()
    expect(text).toContain("Example Holdings")
    expect(text).not.toMatch(/7654321|credit|limit_minor|requested/i)
  }
  expect(
    await (await call("external/counterparties?search=7654321", undefined, { as })).json(),
  ).toEqual({ data: [], next_offset: null })
})

test("機能を無効にするか、前提の取引先を無効にすると、限度額は使えない", async () => {
  const { call } = await employedApiFixture("/", features, ["credit_limit:read"])
  for (const enabled of ["counterparty,organization", "credit-limit,organization"]) {
    expect((await call(root, undefined, undefined, enabled)).status).toBe(404)
    expect((await call(`${root}/effective`, undefined, undefined, enabled)).status).toBe(404)
  }
})

test("申請だけの人は自分の申請だけを読め、効いている額と、ほかの人の申請は見えない", async () => {
  const { call, save, list, limitOf, party } = await setup()
  const own = limitOf()
  const other = limitOf({ currency: "USD" })
  expect(await save(own)).toMatchObject({ status: 200 })
  expect(await save(other, { as: "manager" })).toMatchObject({ status: 200 })

  expect((await list()).map((row) => row.id)).toEqual([own.id])
  expect(await list(`id=${other.id}&history=true`)).toEqual([])
  expect(await list(`counterparty_id=${party.id}&status=requested&search=Example`)).toHaveLength(1)
  expect((await list("", { as: "manager" })).map((row) => row.id).toSorted()).toEqual(
    [own.id, other.id].toSorted(),
  )
  expect((await call(`${root}/effective?counterparty_id=${party.id}`)).status).toBe(403)

  const withdrawn = { ...other, expected_revision: 1, status: "withdrawn" }
  expect(await save(withdrawn)).toMatchObject({ status: 404, error: "credit_limit_not_found" })
  expect(
    await save({ ...own, expected_revision: 1, status: "approved", application_number: 1 }),
  ).toMatchObject({ status: 403 })
  // 決める人は、ほかの人の申請を取り下げられるが、額を直すことはできない。
  expect(
    await save({ ...own, expected_revision: 1, limit_minor: 1 }, { as: "manager" }),
  ).toMatchObject({ status: 409, error: "credit_limit_requester_only" })
  expect(
    await save({ ...own, expected_revision: 1, status: "withdrawn" }, { as: "manager" }),
  ).toMatchObject({ status: 200, revision: 2 })
  expect(await list()).toMatchObject([{ id: own.id, status: "withdrawn", approval_payload: null }])
})

test("現決定の見直し前日に担当者へ一度だけ通知し、見直し後も次の決定の発効まで元の限度額を保つ", async () => {
  const { db, save, submit, approve, list, effective, call, limitOf, people } = await setup()
  const first = limitOf({ review_on: "2027-04-03" })
  const next = limitOf({ effective_on: "2027-04-10", review_on: null, limit_minor: 0 })
  for (const request of [first, next]) {
    expect(await save(request)).toMatchObject({ status: 200 })
    expect(
      await save(
        {
          ...request,
          expected_revision: 1,
          status: "approved",
          application_number: await approve(await submit(request.id)),
        },
        { as: "manager" },
      ),
    ).toMatchObject({ status: 200 })
  }
  const run = (date: string, enabled = features) =>
    runCreditLimitReviewNotice({
      env: { DB: db, COMPANY_TIME_ZONE: "Asia/Tokyo", ENABLED_OPT_IN_APPS: enabled },
      clock: () => new Date(date),
    })
  const rows = async () =>
    (
      await db
        .prepare(
          "SELECT m.title,m.body,m.source_id,d.recipient_account_id FROM system_notification_messages m JOIN system_notification_deliveries d ON d.message_id=m.id WHERE m.kind='credit_limit:review'",
        )
        .all()
    ).results
  await run("2027-04-01T14:59:59Z")
  await run("2027-04-01T15:00:00Z", "counterparty,organization")
  expect(await rows()).toEqual([])
  const now = "2027-04-01T15:00:00Z"
  await run(now)
  expect(await rows()).toMatchObject([
    { recipient_account_id: people.manager.accountId, source_id: null },
  ])
  expect(JSON.stringify(await rows())).not.toContain(first.counterparty_name)
  expect(JSON.stringify(await rows())).not.toContain(String(first.limit_minor))
  await run(now)
  await run("2027-04-04T00:00:00Z")
  expect(await rows()).toHaveLength(1)
  expect((await call(root + "?review_by=2027-04-03")).status).toBe(403)
  expect(await list("review_by=2027-04-03", { as: "manager", now })).toMatchObject([
    { id: first.id },
  ])
  expect(
    await list("review_by=2027-04-03", { as: "manager", now: "2027-04-10T00:00:00Z" }),
  ).toEqual([])
  expect((await effective("&on=2027-04-04")).data).toMatchObject([
    { id: first.id, limit_minor: first.limit_minor },
  ])
})

test("申請した人以外が承認した申請だけを限度額にし、日を渡すとその日の額を返す", async () => {
  const { save, list, effective, review, submit, approve, limitOf } = await setup()
  const request = limitOf()
  expect(await save(request)).toMatchObject({ status: 200 })
  const application = await submit(request.id)
  const approved = {
    ...request,
    expected_revision: 1,
    status: "approved" as const,
    application_number: application.id,
    reason: "Approved",
  }
  const as = "manager" as const
  // 本人は承認できず、ほかの二人の判断が揃うまで限度額にならない。
  await expect(review.approve(application, 0)).rejects.toThrow(/decision failed/)
  await review.approve(application, 1)
  expect(await save(approved, { as })).toMatchObject({
    status: 409,
    error: "credit_limit_approval_invalid",
  })
  await review.approve(application, 2)
  expect(await save(approved, { as, procedure: null })).toMatchObject({
    status: 503,
    error: "credit_limit_approval_unavailable",
  })
  expect(await save({ ...approved, limit_minor: 1 }, { as })).toMatchObject({
    status: 409,
    error: "invalid_credit_limit_transition",
  })
  expect(await save({ ...approved, application_number: null }, { as })).toMatchObject({
    status: 409,
    error: "credit_limit_approval_invalid",
  })
  expect((await effective("&on=2027-04-01")).data).toEqual([])
  const key = crypto.randomUUID()
  for (let count = 0; count < 2; count++) {
    expect(await save(approved, { as, key })).toEqual({ status: 200, id: request.id, revision: 2 })
  }
  expect(await list(`id=${request.id}`)).toMatchObject([
    { status: "approved", application_number: application.id, approval_payload: null },
  ])

  const next = limitOf({ effective_on: "2027-10-01", review_on: null, limit_minor: 0 })
  expect(await save(next)).toMatchObject({ status: 200 })
  expect(
    await save(
      {
        ...next,
        expected_revision: 1,
        status: "approved",
        application_number: await approve(await submit(next.id)),
      },
      { as },
    ),
  ).toMatchObject({ status: 200 })
  expect(await effective("&on=2027-03-31")).toEqual({ on: "2027-03-31", data: [] })
  expect(await effective("&on=2027-09-30")).toEqual({
    on: "2027-09-30",
    data: [
      {
        id: request.id,
        revision: 2,
        currency: "JPY",
        limit_minor: 7654321,
        effective_on: "2027-04-01",
        review_on: "2028-03-31",
      },
    ],
  })
  expect((await effective("&on=2027-10-01")).data).toMatchObject([{ id: next.id, limit_minor: 0 }])
  // 日を省くと、会社の営業日で今日の額を返す。
  expect(await effective("", { as, now: "2027-09-30T14:59:59Z" })).toMatchObject({
    on: "2027-09-30",
    data: [{ id: request.id }],
  })
  expect(await effective("", { as, now: "2027-09-30T15:00:00Z" })).toMatchObject({
    on: "2027-10-01",
    data: [{ id: next.id }],
  })
  // 決まった記録には版を足さない。
  expect(await save({ ...request, expected_revision: 2 })).toMatchObject({
    status: 409,
    error: "credit_limit_final",
  })
})

test("承認に回した後に額を直すと、前の承認では限度額にできない", async () => {
  const { save, submit, approve, limitOf } = await setup()
  const request = limitOf()
  expect(await save(request)).toMatchObject({ status: 200 })
  const former = await approve(await submit(request.id))
  const corrected = { ...request, expected_revision: 1, limit_minor: 9000000, reason: "Raise" }
  expect(await save(corrected)).toMatchObject({ status: 200, revision: 2 })
  const approved = { ...corrected, status: "approved", application_number: former }
  const as = "manager" as const
  expect(await save(approved, { as })).toMatchObject({
    status: 409,
    error: "credit_limit_revision_conflict",
  })
  expect(await save({ ...approved, expected_revision: 2 }, { as })).toMatchObject({
    status: 409,
    error: "credit_limit_approval_invalid",
  })
  expect(
    await save(
      {
        ...approved,
        expected_revision: 2,
        application_number: await approve(await submit(request.id)),
      },
      { as },
    ),
  ).toMatchObject({ status: 200, revision: 3 })
})

test("承認の番号の無い決定と、古い名前の取引先、二つ目の申請、重なった訂正を断る", async () => {
  const { call, save, list, limitOf, party } = await setup()
  expect(await save(limitOf({ status: "approved" }), { as: "manager" })).toMatchObject({
    status: 409,
    error: "credit_limit_approval_required",
  })
  for (const extra of [{ counterparty_name: "Other" }, { counterparty_revision: 2 }]) {
    expect(await save(limitOf(extra))).toMatchObject({
      status: 409,
      error: "credit_limit_counterparty_outdated",
    })
  }
  expect(await save(limitOf({ counterparty_id: crypto.randomUUID() }))).toMatchObject({
    status: 409,
    error: "credit_limit_counterparty_outdated",
  })

  const request = limitOf()
  const key = crypto.randomUUID()
  expect(await save(request, { key })).toMatchObject({ status: 200 })
  expect(await save(request, { key })).toEqual({ status: 200, id: request.id, revision: 1 })
  expect(await save({ ...request, limit_minor: 1 }, { key })).toMatchObject({
    status: 409,
    error: "idempotency_key_reused",
  })
  // 断る文は、ほかの申請の額を言わない。
  const pending = await save(limitOf({ limit_minor: 1 }), { as: "manager" })
  expect(pending).toMatchObject({ status: 409, error: "credit_limit_request_pending" })
  expect(JSON.stringify(pending)).not.toContain("7654321")
  expect(await save(limitOf({ currency: "USD" }))).toMatchObject({ status: 200 })

  const edits = await Promise.all(
    [1, 2].map((limit_minor) => save({ ...request, expected_revision: 1, limit_minor })),
  )
  expect(edits.map((edit) => edit.status).toSorted((a, b) => a - b)).toEqual([200, 409])
  expect(edits.find((edit) => edit.status === 409)).toMatchObject({
    error: "credit_limit_revision_conflict",
  })
  expect(await list(`id=${request.id}&history=true`)).toHaveLength(2)

  for (const body of [
    { ...limitOf(), review_on: "2027-03-31" },
    { ...limitOf(), reason: " " },
    { ...limitOf(), score: 80 },
    { ...limitOf(), application_number: 1 },
  ]) {
    expect((await call(root, body)).status).toBe(400)
  }
  expect((await call(root, limitOf(), { key: "not-a-uuid" })).status).toBe(400)
  expect((await call(`${root}/effective?counterparty_id=${party.id}&on=2027`)).status).toBe(400)
})

test("監査には識別子と版だけを残し、残せなければ額を返さない", async () => {
  const { db, call, save, list, effective, submit, approve, limitOf, party } = await setup()
  const request = limitOf({ effective_on: "2020-01-01", basis: "Secret grounds" })
  expect(await save(request)).toMatchObject({ status: 200 })
  const as = "manager" as const
  expect(
    await save(
      {
        ...request,
        expected_revision: 1,
        status: "approved",
        application_number: await approve(await submit(request.id)),
      },
      { as },
    ),
  ).toMatchObject({ status: 200 })
  expect(await list("search=example", { as })).toHaveLength(1)
  expect((await effective()).data).toHaveLength(1)

  const events = (
    await db
      .prepare(
        "SELECT action, action || coalesce(target_id,'') || coalesce(metadata_json,'') || coalesce(before_json,'') || coalesce(after_json,'') AS detail FROM system_audit_events WHERE action LIKE 'credit_limit.%' ORDER BY rowid",
      )
      .all<{ action: string; detail: string }>()
  ).results
  expect(events.map((event) => event.action)).toEqual([
    "credit_limit.record.saved",
    "credit_limit.records.read",
    "credit_limit.record.saved",
    "credit_limit.records.read",
    "credit_limit.records.read",
  ])
  expect(events.at(-1)!.detail).toContain(request.id)
  expect(events.map((event) => event.detail).join()).not.toMatch(/7654321|example|secret|JPY/i)

  await db
    .prepare(
      "CREATE TRIGGER block_credit_limit_audit BEFORE INSERT ON system_audit_events WHEN NEW.action LIKE 'credit_limit.%' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
    )
    .run()
  for (const path of [root, `${root}/effective?counterparty_id=${party.id}`]) {
    const response = await call(path, undefined, { as })
    expect(response.status).toBe(503)
    expect(await response.text()).not.toMatch(/7654321|example/i)
  }
  expect((await save(limitOf())).status).not.toBe(200)
  expect(
    await db.prepare("SELECT count(*) AS count FROM credit_limit_revisions").first("count"),
  ).toBe(2)
})

test("限度額か申請のある取引先は消さず、理由は限度額と言わない", async () => {
  const { save, limitOf, removeParty } = await setup()
  const request = limitOf()
  expect(await save(request)).toMatchObject({ status: 200 })
  expect(await save({ ...request, expected_revision: 1, status: "withdrawn" })).toMatchObject({
    status: 200,
  })
  const refused = await removeParty()
  expect(refused).toMatchObject({ status: 409, error: "counterparty_referenced" })
  expect(JSON.stringify(refused.body)).not.toMatch(/credit|限度|与信/)
})

import { endEmployment } from "@tests/company/end-employment.test-support"
import { grantPermissions } from "@tests/grant-permissions"
import { expect, test } from "vitest"
import { countAuditEvents } from "@tests/count-audit-events"
import { employedApiFixture } from "@tests/employed-api"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { suspend } from "@open-base/core/messaging/notification/test/notification.test-support"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"

const root = "knowledge/announcements"
const manage = ["announcement:read", "announcement:acknowledge", "announcement:write"]

type Json = Record<string, unknown>
type Person = Readonly<{ employeeId: string; accountId: string }>

async function setup() {
  const api = await employedApiFixture("/", "announcement", manage, 0)
  const { db, fixture, call } = api
  const role = crypto.randomUUID()
  const readers = fixture.people.slice(1)
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:reader','custom','Reader',0,0)",
      )
      .bind(role),
    ...["announcement:read", "announcement:acknowledge"].map((key) =>
      db
        .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
        .bind(role, key),
    ),
    ...readers.map((reader) =>
      db
        .prepare(
          "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)",
        )
        .bind(crypto.randomUUID(), reader.accountId, role),
    ),
  ])
  const today = new ResolveCompanyBusinessDateService().resolve({
    now: fixture.context.env.NOW!,
    timeZone: "Asia/Tokyo",
  }) as string
  const as = (who: Person, path: string, record?: unknown, key?: string, now?: string) =>
    call(path, record, key, undefined, undefined, who as never, now)
  const list = async (who: Person, query = "", now?: string) => {
    const response = await as(who, `${root}${query}`, undefined, undefined, now)
    expect(response.status).toBe(200)
    return ((await response.json()) as { data: Json[] }).data
  }
  const notified = async (kind: string) =>
    (
      await db
        .prepare(
          `SELECT delivery.recipient_account_id AS account FROM system_notification_deliveries delivery
          JOIN system_notification_messages message ON message.id = delivery.message_id
          WHERE message.kind = ? ORDER BY delivery.recipient_account_id`,
        )
        .bind(kind)
        .all<{ account: string }>()
    ).results.map((row) => row.account)
  return { ...api, readers, today, as, list, notified }
}

const announcement = (today: string, extra: Json = {}) => ({
  id: crypto.randomUUID(),
  expected_revision: 0,
  title: "Office closure",
  body: "The office is closed on the last Friday.",
  audience: { type: "all" } as Json,
  ends_on: today,
  requires_acknowledgment: true,
  change: { type: "drafted" } as Json,
  reason: "Draft",
  ...extra,
})

test("掲載した日の対象者を固定して知らせ、対象者だけが読んで確認し、未確認の人にだけ知らせる", async () => {
  const { call, person, readers, today, as, list, notified, fixture } = await setup()
  const [first, second, outsider] = [readers[0]!, readers[1]!, readers[2]!]
  const draft = announcement(today, {
    audience: { type: "employees", employee_ids: [first.employeeId, second.employeeId] },
  })
  const key = crypto.randomUUID()
  for (let attempt = 0; attempt < 2; attempt++) {
    expect(await (await call(root, draft, key)).json()).toEqual({ id: draft.id, revision: 1 })
  }
  expect((await call(root, { ...draft, body: "Other" }, key)).status).toBe(409)
  // 下書きは対象者にも見せない。
  expect(await list(first)).toEqual([])
  const publish = { ...draft, expected_revision: 1, change: { type: "published" }, reason: "Go" }
  const publishKey = crypto.randomUUID()
  expect((await call(root, publish, publishKey)).status).toBe(200)
  expect((await call(root, publish, publishKey)).status).toBe(200)
  expect(await notified("announcement:published")).toEqual(
    [first.accountId, second.accountId].sort(),
  )

  const [visible] = await list(first)
  expect(visible).toMatchObject({
    id: draft.id,
    revision: 2,
    title: draft.title,
    published_on: today,
    content_revision: 2,
    acknowledged_at: null,
  })
  expect(visible).not.toHaveProperty("recipients")
  expect(visible).not.toHaveProperty("audience")
  expect(await list(outsider)).toEqual([])
  expect(await list(first, "?pending=true")).toHaveLength(1)
  const [managed] = await list(person, `?id=${draft.id}&history=true`)
  expect(managed).toMatchObject({ recipient_count: 2, audience: publish.audience })
  expect(await list(person, `?id=${draft.id}&history=true`)).toHaveLength(2)
  expect(await list(first, `?id=${draft.id}&history=true`)).toHaveLength(1)

  const acknowledgments = `${root}/${draft.id}/acknowledgments`
  expect((await as(outsider, acknowledgments, { revision: 2 })).status).toBe(404)
  expect((await as(first, acknowledgments, { revision: 1 })).status).toBe(409)
  const acknowledged = await as(first, acknowledgments, { revision: 2 })
  expect(acknowledged.status).toBe(200)
  const record = await acknowledged.json()
  expect(await (await as(first, acknowledgments, { revision: 2 })).json()).toEqual(record)
  expect(await list(first, "?pending=true")).toEqual([])
  expect((await as(first, acknowledgments)).status).toBe(403)
  const status = await (await call(acknowledgments)).json()
  expect(status).toMatchObject({ acknowledged_count: 1, pending_count: 1, content_revision: 2 })

  const reminders = `${root}/${draft.id}/reminders`
  const remindKey = crypto.randomUUID()
  const reminder = { revision: 2, reason: "Due today" }
  const sent = (await (await call(reminders, reminder, remindKey)).json()) as { id: string }
  expect(sent).toMatchObject({
    recipients: [{ employee_id: second.employeeId, account_id: second.accountId }],
    revision: 2,
  })
  expect(await (await call(reminders, reminder, remindKey)).json()).toEqual(sent)
  expect(await notified("announcement:reminded")).toEqual([second.accountId])
  expect((await as(first, reminders, reminder)).status).toBe(403)
  expect((await as(second, acknowledgments, { revision: 2 })).status).toBe(200)
  expect((await call(reminders, reminder)).status).toBe(409)

  // 題名か本文の訂正は確認した人に知らせ、新しい本文の版の確認を求める。
  const amend = {
    ...publish,
    expected_revision: 2,
    body: "The office is closed on the last Thursday.",
    change: { type: "amended" },
    reason: "Wrong day",
  }
  expect((await call(root, { ...amend, audience: { type: "all" } })).status).toBe(409)
  expect((await call(root, amend)).status).toBe(200)
  expect(await notified("announcement:amended")).toEqual([first.accountId, second.accountId].sort())
  expect(await list(first, "?pending=true")).toMatchObject([{ content_revision: 3 }])
  // 前の版を確認した記録はそのまま返し、新しい確認としては数えない。
  expect(await (await as(first, acknowledgments, { revision: 2 })).json()).toEqual(record)
  expect((await as(second, acknowledgments, { revision: 1 })).status).toBe(409)
  expect((await as(first, acknowledgments, { revision: 3 })).status).toBe(200)
  expect(await (await call(acknowledgments)).json()).toMatchObject({
    acknowledged_count: 1,
    pending_count: 1,
    reminders: [{ id: sent.id }],
  })

  // 終了日の翌日には対象者にも見せず、確認も記録しない。
  const now = new Date(fixture.context.env.NOW!)
  const tomorrow = new Date(`${today}T15:00:00.000Z`)
  if (tomorrow <= now) {
    tomorrow.setUTCDate(tomorrow.getUTCDate() + 1)
  }
  const later = new Date(tomorrow.getTime() + 60_000).toISOString()
  expect(await list(second, "", later)).toEqual([])
  expect((await as(second, acknowledgments, { revision: 3 }, undefined, later)).status).toBe(409)

  const withdraw = {
    ...amend,
    expected_revision: 3,
    change: { type: "withdrawn" },
    reason: "Cancel",
  }
  expect((await call(root, withdraw)).status).toBe(200)
  expect(await list(second)).toEqual([])
  expect((await as(second, acknowledgments, { revision: 3 })).status).toBe(404)
  expect((await call(root, { ...amend, expected_revision: 4, body: "Again" })).status).toBe(409)
})

test("対象の指定を在籍者で解決できなければ掲載しない", async () => {
  const { call, today } = await setup()
  for (const [audience, reason] of [
    [{ type: "organization_units", organization_unit_ids: [crypto.randomUUID()] }, "empty"],
    [{ type: "employees", employee_ids: [crypto.randomUUID()] }, "unavailable"],
  ] as const) {
    const draft = announcement(today, { audience })
    expect((await call(root, draft)).status).toBe(200)
    const response = await call(root, {
      ...draft,
      expected_revision: 1,
      change: { type: "published" },
    })
    expect(response.status).toBe(409)
    expect(await response.text()).toContain(`announcement_audience_${reason}`)
  }
  const ended = announcement("2000-01-01")
  expect((await call(root, ended)).status).toBe(200)
  expect(
    (await call(root, { ...ended, expected_revision: 1, change: { type: "published" } })).status,
  ).toBe(409)
})

test("全員を対象にした告知は在籍者の全員に届き、確認の要らない告知は確認を記録しない", async () => {
  const { call, readers, fixture, today, as, list, notified } = await setup()
  const draft = announcement(today, { requires_acknowledgment: false })
  expect((await call(root, draft)).status).toBe(200)
  expect(
    (await call(root, { ...draft, expected_revision: 1, change: { type: "published" } })).status,
  ).toBe(200)
  expect(await notified("announcement:published")).toEqual(
    fixture.people.map((person) => person.accountId).sort(),
  )
  for (const reader of readers) {
    expect(await list(reader)).toHaveLength(1)
  }
  expect(await list(readers[0]!, "?pending=true")).toEqual([])
  expect(
    (await as(readers[0]!, `${root}/${draft.id}/acknowledgments`, { revision: 2 })).status,
  ).toBe(409)
  expect(
    (await call(`${root}/${draft.id}/reminders`, { revision: 2, reason: "Reminder" })).status,
  ).toBe(409)
})

test("権限と機能の有効化を確かめ、版と確認の記録はデータベースでも上書きしない", async () => {
  const { call, db, readers, today, as } = await setup()
  const draft = announcement(today, {
    audience: { type: "employees", employee_ids: [readers[0]!.employeeId] },
  })
  expect((await call(root, draft, undefined, "none")).status).toBe(404)
  expect((await as(readers[0]!, root, draft)).status).toBe(403)
  expect((await call(root, draft)).status).toBe(200)
  expect(
    (await call(root, { ...draft, expected_revision: 1, change: { type: "published" } })).status,
  ).toBe(200)
  expect(
    (await as(readers[0]!, `${root}/${draft.id}/acknowledgments`, { revision: 2 })).status,
  ).toBe(200)
  for (const statement of [
    "UPDATE announcement_revisions SET recorded_at = 'x'",
    "UPDATE announcement_acknowledgments SET acknowledged_at = 'x'",
  ]) {
    await expect(db.prepare(statement).run()).rejects.toThrow()
  }
  // 対象者でない人の確認と、古い本文の版の確認はtriggerでも拒否する。
  await expect(
    db
      .prepare(
        `INSERT INTO announcement_acknowledgments
        (announcement_id, content_revision, employee_id, actor_account_id, request_id, idempotency_key, acknowledged_at)
        VALUES (?, 2, ?, ?, 'test', ?, 'now')`,
      )
      .bind(draft.id, readers[1]!.employeeId, readers[1]!.accountId, crypto.randomUUID())
      .run(),
  ).rejects.toThrow(/announcement_acknowledgment_rejected/)
  // 掲載した版の対象者を後の版で変える書き込みはtriggerが拒否する。
  const latest = await db
    .prepare(
      "SELECT snapshot_json FROM announcement_revisions WHERE record_id = ? AND revision = 2",
    )
    .bind(draft.id)
    .first<{ snapshot_json: string }>()
  const snapshot = JSON.parse(latest!.snapshot_json) as Json
  await expect(
    db
      .prepare(
        `INSERT INTO announcement_revisions
        (record_id, revision, actor_account_id, request_id, idempotency_key, recorded_at, snapshot_json)
        VALUES (?, 3, (SELECT actor_account_id FROM announcement_revisions WHERE record_id = ? LIMIT 1), 'test', ?, 'now', ?)`,
      )
      .bind(
        draft.id,
        draft.id,
        crypto.randomUUID(),
        JSON.stringify({
          ...snapshot,
          expected_revision: 2,
          change: { type: "amended" },
          title: "Changed",
          recipients: [{ employee_id: readers[1]!.employeeId, account_id: null }],
        }),
      )
      .run(),
  ).rejects.toThrow(/announcement_published_fixed/)
})

test("告知は確認と通知の記録ごと読んだ版で消せ、理由は省ける", async () => {
  const { call, db, readers, today, as } = await setup()
  const reader = readers[0]!
  const { reason: _reason, ...draft } = announcement(today, {
    audience: { type: "employees", employee_ids: [reader.employeeId, readers[1]!.employeeId] },
  })
  expect((await call(root, draft)).status).toBe(200)
  const publish = { ...draft, expected_revision: 1, change: { type: "published" } }
  expect((await call(root, publish)).status).toBe(200)
  expect((await as(reader, `${root}/${draft.id}/acknowledgments`, { revision: 2 })).status).toBe(
    200,
  )
  // 理由を省いた通知も記録する。
  const reminded = await call(`${root}/${draft.id}/reminders`, { revision: 2 })
  expect(reminded.status).toBe(200)
  expect(await reminded.json()).toMatchObject({ reason: null })
  const remove = (revision: number, who?: Readonly<{ employeeId: string; accountId: string }>) =>
    call(
      `${root}/${draft.id}?expected_revision=${revision}`,
      undefined,
      undefined,
      undefined,
      undefined,
      who as never,
      undefined,
      {},
      "DELETE",
    )
  expect((await remove(2, reader)).status).toBe(403)
  expect((await remove(1)).status).toBe(409)
  const removed = await remove(2)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: draft.id, deleted_revisions: 2 })
  expect((await remove(2)).status).toBe(404)
  for (const table of [
    "announcement_revisions",
    "announcement_acknowledgments",
    "announcement_reminders",
  ]) {
    expect(await db.prepare(`SELECT count(*) AS n FROM ${table}`).first("n")).toBe(0)
  }
  expect(await countAuditEvents(db, "announcement.record.deleted", draft.id)).toBe(0)
  // 断った削除は記録を残さない。
  const kept = announcement(today, { id: crypto.randomUUID() })
  expect((await call(root, kept)).status).toBe(200)
  expect(
    (
      await call(
        `${root}/${kept.id}?expected_revision=2`,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        {},
        "DELETE",
      )
    ).status,
  ).toBe(409)
  expect(await countAuditEvents(db, "announcement.record.deleted", kept.id)).toBe(0)
})

test("消した告知と同じ識別子で掲載し直しても、新しい対象者に知らせる", async () => {
  const { call, readers, today, notified } = await setup()
  const [first, second] = [readers[0]!, readers[1]!]
  for (const [index, reader] of [first, second].entries()) {
    const draft = announcement(today, {
      id: "2c0b1f5e-6f0a-4d53-9f1b-7a3f0c9d2e11",
      title: `Office closure ${index}`,
      audience: { type: "employees", employee_ids: [reader.employeeId] },
    })
    expect((await call(root, draft)).status).toBe(200)
    const publish = { ...draft, expected_revision: 1, change: { type: "published" } }
    expect((await call(root, publish)).status).toBe(200)
    const removed = await call(
      `${root}/${draft.id}?expected_revision=2`,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      {},
      "DELETE",
    )
    expect(removed.status).toBe(200)
  }
  expect(await notified("announcement:published")).toEqual(
    [first.accountId, second.accountId].sort(),
  )
})

test("保存する直前に対象者のアカウントが停止されたら、掲載も督促も取り消して理由を返す", async () => {
  const { call, db, readers, today, notified, fixture } = await setup()
  const [first, second, third] = [readers[0]!, readers[1]!, readers[2]!]
  const refused = async (accountId: string, path: string, body: Json) => {
    fixture.context.env.DB = interruptLocalD1(
      db,
      /insert into "system_notification_messages"/i,
      () => suspend(db, accountId),
    )
    const response = await call(path, body)
    fixture.context.env.DB = db
    expect(response.status).toBe(409)
    expect(await response.text()).toContain("announcement_audience_unavailable")
  }
  const [reminded, unpublished] = [
    [first, second],
    [first, third],
  ].map((audience) =>
    announcement(today, {
      audience: { type: "employees", employee_ids: audience.map((person) => person.employeeId) },
    }),
  )
  const publishOf = (draft: Json) => ({
    ...draft,
    expected_revision: 1,
    change: { type: "published" },
  })
  for (const draft of [reminded!, unpublished!]) {
    expect((await call(root, draft)).status).toBe(200)
  }
  expect((await call(root, publishOf(reminded!))).status).toBe(200)
  await refused(second.accountId, `${root}/${reminded!.id}/reminders`, { revision: 2 })
  await refused(third.accountId, root, publishOf(unpublished!))
  expect(await notified("announcement:reminded")).toEqual([])
  expect(await notified("announcement:published")).toHaveLength(2)
  expect(await db.prepare("SELECT count(*) AS n FROM announcement_reminders").first("n")).toBe(0)
  expect(await db.prepare("SELECT count(*) AS n FROM announcement_revisions").first("n")).toBe(3)
})

test("督促は同じ本文の版で設定した上限と間隔を守り、再送と期限の訂正では回数を変えない", async () => {
  const { call, person, readers, today, as, list, notified, fixture } = await setup()
  const reader = readers[0]!
  const draft = announcement(today, {
    ends_on: "2099-12-31",
    audience: { type: "employees", employee_ids: [reader.employeeId] },
    reminder_policy: { max_count: 2, min_interval_minutes: 60 },
  })
  for (const policy of [{}, { max_count: -1 }, { min_interval_minutes: 0 }]) {
    expect((await call(root, { ...draft, reminder_policy: policy })).status).toBe(400)
  }
  expect((await call(root, { ...draft, requires_acknowledgment: false })).status).toBe(400)
  expect((await call(root, draft)).status).toBe(200)
  expect(
    (await call(root, { ...draft, expected_revision: 1, change: { type: "published" } })).status,
  ).toBe(200)
  expect((await list(person))[0]).toMatchObject({
    reminder_policy: { max_count: 2, min_interval_minutes: 60 },
  })
  expect((await list(reader))[0]).not.toHaveProperty("reminder_policy")
  const url = `${root}/${draft.id}/reminders`
  const notify = (minutes: number, key = crypto.randomUUID(), revision = 2) =>
    as(
      person,
      url,
      { revision },
      key,
      new Date(Date.parse(fixture.context.env.NOW!) + minutes * 60000).toISOString(),
    )
  const key = crypto.randomUUID()
  const first = await notify(0, key)
  expect(first.status).toBe(200)
  expect(await (await notify(1, key)).json()).toEqual(await first.json())
  const early = await notify(59)
  expect(early.status).toBe(429)
  expect(await early.text()).toContain("announcement_reminder_too_soon")
  expect((await notify(60)).status).toBe(200)
  const amendment = {
    ...draft,
    expected_revision: 2,
    ends_on: "2099-12-30",
    change: { type: "amended" },
  }
  expect((await call(root, { ...amendment, reminder_policy: { max_count: 3 } })).status).toBe(409)
  expect((await call(root, amendment)).status).toBe(200)
  const capped = await notify(120)
  expect(capped.status).toBe(429)
  expect(await capped.text()).toContain("announcement_reminder_limit")
  expect(
    (await call(root, { ...amendment, expected_revision: 3, body: "Updated notice" })).status,
  ).toBe(200)
  expect((await notify(121, undefined, 4)).status).toBe(200)
  expect(await notified("announcement:reminded")).toHaveLength(3)
})

test("同時に送られた督促は一回分だけを確定し、無設定なら次の依頼で再び知らせられる", async () => {
  const { db, call, readers, today, fixture, notified } = await setup()
  const draft = announcement(today, {
    audience: { type: "employees", employee_ids: [readers[0]!.employeeId] },
  })
  const publish = async (record: Json & { id: string }) => {
    expect((await call(root, record)).status).toBe(200)
    expect(
      (await call(root, { ...record, expected_revision: 1, change: { type: "published" } })).status,
    ).toBe(200)
    return `${root}/${record.id}/reminders`
  }
  const blocked = await publish({
    ...draft,
    id: crypto.randomUUID(),
    reminder_policy: { max_count: 0 },
  })
  expect((await call(blocked, { revision: 2 })).status).toBe(429)
  const url = await publish(draft)
  fixture.context.env.DB = interruptLocalD1(
    db,
    /insert into "announcement_reminders"/i,
    async () => {
      expect((await call(url, { revision: 2 })).status).toBe(200)
    },
  )
  const simultaneous = await call(url, { revision: 2 })
  fixture.context.env.DB = db
  expect(simultaneous.status).toBe(429)
  expect(await notified("announcement:reminded")).toHaveLength(1)
  expect((await call(url, { revision: 2 })).status).toBe(200)
  expect(await notified("announcement:reminded")).toHaveLength(2)
})

test("掲載後に加わった従業員を別の告知に指定し、元の対象者と確認数は変えない", async () => {
  const { db, call, readers, today, as } = await setup()
  const newcomer = readers[0]!
  await endEmployment(db, newcomer.employeeId)
  const publish = async (draft: ReturnType<typeof announcement>) => {
    expect((await call(root, draft)).status).toBe(200)
    expect(
      (await call(root, { ...draft, expected_revision: 1, change: { type: "published" } })).status,
    ).toBe(200)
    return `${root}/${draft.id}/acknowledgments`
  }
  const original = await publish(announcement(today))
  const before = await (await call(original)).json()
  await endEmployment(db, newcomer.employeeId, "2099-01-01")
  const compare = original + "?include_newcomers=true"
  const manager = readers[1]!
  await db
    .prepare("DELETE FROM system_iam_role_permissions WHERE permission_key='employee:read'")
    .run()
  await grantPermissions(db, manager.accountId, ["announcement:write"])
  expect((await as(manager, original)).status).toBe(200)
  expect((await as(manager, compare)).status).toBe(403)
  await grantPermissions(db, manager.accountId, ["employee:read"])
  expect(await (await as(manager, compare)).json()).toMatchObject({
    newcomer_employee_ids: [newcomer.employeeId],
    as_of: today,
  })
  expect((await as(newcomer, original, { revision: 2 })).status).toBe(404)
  const followUp = await publish(
    announcement(today, { audience: { type: "employees", employee_ids: [newcomer.employeeId] } }),
  )
  expect((await as(newcomer, followUp, { revision: 2 })).status).toBe(200)
  expect(await (await call(followUp)).json()).toMatchObject({
    acknowledged_count: 1,
    pending_count: 0,
  })
  expect(await (await call(original)).json()).toEqual(before)
})

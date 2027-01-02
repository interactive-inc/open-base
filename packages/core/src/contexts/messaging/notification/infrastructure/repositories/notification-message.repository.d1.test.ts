import { NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { createContext } from "@open-base/core/lib/database/create-context"
import { NotificationInbox } from "@open-base/core/messaging/notification/interface/queries/notification-inbox"
import { PrepareSystemNotification } from "@open-base/core/messaging/notification/interface/operations/prepare-system-notification"
import {
  deliver,
  deliveredAt,
  first,
  loseResponse,
  notificationDatabase,
  publish,
  second,
  suspend,
  suspended,
} from "@open-base/core/messaging/notification/test/notification.test-support"
import { testAccountId } from "@tests/system/system-test-id.test-support"
import { expect, test } from "vitest"

const TABLES = [
  "system_notification_messages",
  "system_notification_resource_scopes",
  "system_notification_deliveries",
]

const counts = async (db: D1Database) =>
  Promise.all(
    TABLES.map((table) => db.prepare(`SELECT count(*) AS total FROM ${table}`).first("total")),
  )

const refusal = (db: D1Database) =>
  db.prepare("SELECT CASE WHEN 0 THEN 1 ELSE json_extract('{}', 'example_refused') END AS ok")

test("全ての項目を保存して読み戻し、宛先の順に届け先の識別子を返す", async () => {
  const db = await notificationDatabase()
  const input = {
    recipientAccountIds: [second, first],
    title: "絵文字 🙂",
    body: `${"x".repeat(19_999)}🙂`,
    source: { type: "example:event", id: "source" },
    action: { type: "example:form", id: "action" },
    resourceScope: { type: "example:place", id: "scope" },
    priority: "high" as const,
    sender: { accountId: second, label: "Example" },
  }
  const published = await publish(db, input)
  if (published instanceof Error) {
    throw published
  }
  expect(published.createdAt).toEqual(deliveredAt)
  expect(published.recipients.map((recipient) => recipient.accountId)).toEqual([second, first])
  expect(
    await new NotificationInbox(createContext(db)).find({
      deliveryId: published.recipients[1]!.id,
      recipientAccountId: first,
    }),
  ).toEqual({
    id: published.recipients[1]!.id,
    messageId: published.id,
    kind: "system:test",
    title: input.title,
    body: input.body,
    source: input.source,
    action: input.action,
    resourceScope: input.resourceScope,
    priority: "high",
    sender: input.sender,
    deliveredAt,
    readAt: null,
  })
})

test("有効でない宛先が一人でもいれば、理由を付けて全て取り消す", async () => {
  const db = await notificationDatabase()
  for (const recipient of [suspended, testAccountId("unknown"), "not-an-account"]) {
    const refused = await publish(db, {
      recipientAccountIds: [first, recipient],
      resourceScope: { type: "example:place", id: "scope" },
    })
    expect(refused).toBeInstanceOf(NotFoundError)
    expect(refused).toMatchObject({ code: "recipient_not_found" })
  }
  expect(await counts(db)).toEqual([0, 0, 0])
})

test("同じ公開の鍵の再送は、中身や宛先が違っても何も足さず、最初の通知を返す", async () => {
  const db = await notificationDatabase()
  const publicationKey = "example:once"
  const original = await publish(db, { publicationKey, recipientAccountIds: [first, second] })
  if (original instanceof Error) {
    throw original
  }
  // 届けた後に停止した人がいても、再送は最初の通知を返す。
  await suspend(db, second)
  expect(
    await publish(db, {
      publicationKey,
      recipientAccountIds: [second],
      title: "Changed",
      resourceScope: { type: "example:place", id: "scope" },
      createdAt: new Date("2026-02-01T00:00:00.000Z"),
    }),
  ).toEqual(original)
  expect(await counts(db)).toEqual([1, 0, 2])
})

test("保存の条件が外れたら何も書かず、先に届けた通知があっても成功にせず、理由を cause に残す", async () => {
  const db = await notificationDatabase()
  const publicationKey = "example:guarded"
  await deliver(db, { publicationKey })
  for (const key of [publicationKey, "example:other"]) {
    const refused = await publish(db, { publicationKey: key }, [refusal(db)])
    expect(refused).toBeInstanceOf(UnavailableError)
    expect(isAbortedByGuard((refused as Error).cause, "example_refused")).toBe(true)
    expect(isAbortedByGuard((refused as Error).cause, "recipient_not_found")).toBe(false)
  }
  expect(await counts(db)).toEqual([1, 0, 1])
})

test("応答が途切れても、書けていれば保存した通知を返し、書けていなければ元の失敗を返す", async () => {
  const db = await notificationDatabase()
  const published = await publish(loseResponse(db, /insert into "system_notification_messages"/i), {
    recipientAccountIds: [first, second],
  })
  if (published instanceof Error) {
    throw published
  }
  expect(published.recipients.map((recipient) => recipient.accountId)).toEqual([first, second])
  expect(await counts(db)).toEqual([1, 0, 2])

  const lost = new Error("Network connection lost.")
  const failed = await publish({
    prepare: (query) => db.prepare(query),
    batch: () => Promise.reject(lost),
  })
  expect(failed).toBeInstanceOf(UnavailableError)
  expect((failed as Error).cause).toBe(lost)
  expect(await counts(db)).toEqual([1, 0, 2])
})

test("本文を書けなければ、届け先も残さず成功にしない", async () => {
  const db = await notificationDatabase()
  await db
    .prepare(
      "CREATE TRIGGER drop_message BEFORE INSERT ON system_notification_messages BEGIN SELECT RAISE(IGNORE); END",
    )
    .run()
  expect(await publish(db)).toBeInstanceOf(UnavailableError)
  expect(await counts(db)).toEqual([0, 0, 0])
})

test("業務の書き込みと同じバッチで、両方を確定するか両方を取り消し、やり直しても一度だけ届く", async () => {
  const db = await notificationDatabase()
  await db.prepare("CREATE TABLE business_effects (id TEXT PRIMARY KEY)").run()
  const run = (effect: string, recipientAccountId: string, publicationKey: string) => {
    const statements = new PrepareSystemNotification(createContext(db)).execute({
      recipientAccountIds: [recipientAccountId],
      kind: "example:reminder",
      title: "Title",
      publicationKey,
      createdAt: deliveredAt,
    })
    if (statements instanceof Error) {
      throw statements
    }
    return db.batch([
      db.prepare("INSERT INTO business_effects (id) VALUES (?)").bind(effect),
      ...statements.map((statement) => toD1Statement(db, statement)),
    ])
  }
  await run("first", first, "example:batch")
  await run("again", first, "example:batch")
  const stopped = await run("stopped", suspended, "example:stopped").catch((error) => error)
  expect(isAbortedByGuard(stopped, "recipient_not_found")).toBe(true)
  const effects = await db.prepare("SELECT id FROM business_effects ORDER BY rowid").raw()
  expect(effects).toEqual([["first"], ["again"]])
  expect(await counts(db)).toEqual([1, 0, 1])
  expect(
    new PrepareSystemNotification(createContext(db)).execute({
      recipientAccountIds: [],
      kind: "example:reminder",
      title: "Title",
      publicationKey: "example:empty",
      createdAt: deliveredAt,
    }),
  ).toMatchObject({ code: "invalid_notification" })
})

test("文は Drizzle のバッチにもそのまま並べられる", async () => {
  const db = await notificationDatabase()
  const context = createContext(db)
  const statements = new PrepareSystemNotification(context).execute({
    recipientAccountIds: [first, second],
    kind: "example:reminder",
    title: "Title",
    resourceScope: { type: "example:place", id: "scope" },
    publicationKey: "example:drizzle",
    createdAt: deliveredAt,
  })
  if (statements instanceof Error) {
    throw statements
  }
  await context.var.database.batch([statements[0]!, ...statements.slice(1)])
  expect(await counts(db)).toEqual([1, 1, 2])
})

test("公開の鍵が異なる50通でも本文をまとめ、入力順と宛先ごとの範囲を保つ", async () => {
  const db = await notificationDatabase()
  const context = createContext(db)
  const notifications = Array.from({ length: 50 }, (_, index) => ({
    recipientAccountIds: [index % 2 === 0 ? first : second],
    kind: "example:reminder",
    title: `Title ${index}`,
    body: `Body ${index}`,
    action: { type: "example:action", id: `action:${index}` },
    source: { type: "example:event", id: `event:${index}` },
    resourceScope: { type: "example:place", id: `scope:${index}` },
    sender: { accountId: first, label: "Sender" },
    publicationKey: `example:batch:${index}`,
    createdAt: new Date(deliveredAt.getTime() + index),
  }))
  const statements = new PrepareSystemNotification(context).execute({ notifications })
  if (statements instanceof Error) {
    throw statements
  }
  expect(statements.length).toBeLessThanOrEqual(11)
  for (const statement of statements) {
    expect(statement.toSQL().params.length).toBeLessThanOrEqual(100)
  }
  await context.var.database.batch([statements[0]!, ...statements.slice(1)])
  expect(await counts(db)).toEqual([50, 50, 50])
  const rows = await db
    .prepare(`
    SELECT m.title, m.body, m.action_id, m.source_id, m.sender_label, s.resource_id,
           d.recipient_account_id, d.id = m.id, d.delivered_at, d.read_at, d.dismissed_at
    FROM system_notification_deliveries d
    JOIN system_notification_messages m ON m.id = d.message_id
    JOIN system_notification_resource_scopes s ON s.message_id = m.id
    ORDER BY d.rowid`)
    .raw()
  expect(rows).toEqual(
    notifications.map((notice) => [
      notice.title,
      notice.body,
      notice.action.id,
      notice.source.id,
      notice.sender.label,
      notice.resourceScope.id,
      notice.recipientAccountIds[0],
      1,
      notice.createdAt.getTime(),
      null,
      null,
    ]),
  )
})

test("まとめた中での重複も再送も最初の一通だけを残し、後から宛先や範囲を足さない", async () => {
  const db = await notificationDatabase()
  const context = createContext(db)
  const notice = {
    recipientAccountIds: [second],
    kind: "example:reminder",
    title: "Title",
    publicationKey: "example:one",
    createdAt: deliveredAt,
  }
  const changed = {
    ...notice,
    recipientAccountIds: [suspended],
    title: "Changed",
    resourceScope: { type: "example:place", id: "changed" },
  }
  const run = async (retry: boolean) => {
    const statements = new PrepareSystemNotification(context).execute({
      notifications: [
        notice,
        changed,
        {
          ...notice,
          recipientAccountIds: retry ? [first] : [second, first],
          resourceScope: { type: "example:place", id: "original" },
          publicationKey: "example:two",
        },
        ...(retry
          ? [{ ...notice, recipientAccountIds: [first], publicationKey: "example:three" }]
          : []),
      ],
    })
    if (statements instanceof Error) {
      throw statements
    }
    await db.batch(statements.map((statement) => toD1Statement(db, statement)))
  }
  await run(false)
  expect(await counts(db)).toEqual([2, 1, 3])
  await suspend(db, second)
  await run(true)
  expect(await counts(db)).toEqual([3, 1, 4])
  expect(
    await db
      .prepare(`
    SELECT m.dedupe_key, m.title, s.resource_id, d.recipient_account_id
    FROM system_notification_deliveries d
    JOIN system_notification_messages m ON m.id = d.message_id
    LEFT JOIN system_notification_resource_scopes s ON s.message_id = m.id
    ORDER BY d.rowid`)
      .raw(),
  ).toEqual([
    ["example:one", "Title", null, second],
    ["example:two", "Title", "original", second],
    ["example:two", "Title", "original", first],
    ["example:three", "Title", null, first],
  ])
})

test("複数の通知のうち一通でも宛先が停止していれば業務ごと取り消し、後続の失敗でも一通も残らない", async () => {
  const db = await notificationDatabase()
  const prepare = new PrepareSystemNotification(createContext(db))
  expect(prepare.execute({ notifications: [] })).toEqual([])
  const notice = {
    recipientAccountIds: [first],
    kind: "example:reminder",
    title: "Title",
    publicationKey: "example:batch",
    createdAt: deliveredAt,
  }
  expect(prepare.execute({ notifications: [notice, { ...notice, title: "" }] })).toMatchObject({
    code: "invalid_notification",
  })

  await db.prepare("CREATE TABLE business_effects (id TEXT PRIMARY KEY)").run()
  const batch = (recipientAccountIds: string[]) => {
    const statements = prepare.execute({
      notifications: [
        ...Array.from({ length: 8 }, (_, i) => ({
          ...notice,
          publicationKey: `example:batch:${i}`,
        })),
        { ...notice, recipientAccountIds },
      ],
    })
    if (statements instanceof Error) {
      throw statements
    }
    return [
      db.prepare("INSERT INTO business_effects (id) VALUES ('written')"),
      ...statements.map((statement) => toD1Statement(db, statement)),
    ]
  }
  const staged = batch([first, second])
  await suspend(db, second)
  const failure = await db.batch(staged).catch((error) => error)
  expect(isAbortedByGuard(failure, "recipient_not_found")).toBe(true)
  await expect(db.batch([...batch([first]), refusal(db)])).rejects.toThrow()
  expect(await db.prepare("SELECT id FROM business_effects").raw()).toEqual([])
  expect(await counts(db)).toEqual([0, 0, 0])
})

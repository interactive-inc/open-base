import { ConflictError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"
import { createContext } from "@open-base/core/lib/database/create-context"
import { DismissSystemNotification } from "@open-base/core/messaging/notification/application/dismiss-system-notification"
import { MarkAllSystemNotificationsRead } from "@open-base/core/messaging/notification/application/mark-all-system-notifications-read"
import { MarkSystemNotificationRead } from "@open-base/core/messaging/notification/application/mark-system-notification-read"
import { NotificationDeliveryRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-delivery.repository"
import {
  deliver,
  deliveredAt,
  first,
  loseResponse,
  notificationDatabase,
  second,
  suspend,
} from "@open-base/core/messaging/notification/test/notification.test-support"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"
import { expect, test } from "vitest"

const at = (minute: number) => new Date(deliveredAt.getTime() + minute * 60_000)
const UPDATE = /update "system_notification_deliveries"/i

const deps = (db: D1Connection) => ({
  deliveryRepository: new NotificationDeliveryRepository(createContext(db)),
})
const read = (db: D1Connection, deliveryId: string, readAt: Date, recipientAccountId = first) =>
  new MarkSystemNotificationRead(createContext(db), deps(db)).execute({
    deliveryId,
    recipientAccountId,
    readAt,
  })
const dismiss = (
  db: D1Connection,
  deliveryId: string,
  dismissedAt: Date,
  recipientAccountId = first,
) =>
  new DismissSystemNotification(createContext(db), deps(db)).execute({
    deliveryId,
    recipientAccountId,
    dismissedAt,
  })
const readAll = (
  db: D1Connection,
  readAt: Date,
  visibleScopes?: ReadonlyArray<{ type: string; id: string }>,
) =>
  new MarkAllSystemNotificationsRead(createContext(db), deps(db)).execute({
    recipientAccountId: first,
    readAt,
    visibleScopes,
  })
const stored = (db: D1Database, id: string) =>
  db
    .prepare("SELECT read_at, dismissed_at FROM system_notification_deliveries WHERE id = ?")
    .bind(id)
    .first()
const ignoreUpdates = (db: D1Database) =>
  db
    .prepare(
      "CREATE TRIGGER drop_update BEFORE UPDATE ON system_notification_deliveries BEGIN SELECT RAISE(IGNORE); END",
    )
    .run()

test("既読は最初の時刻のまま返し、他人の通知と、届く前の時刻を断る", async () => {
  const db = await notificationDatabase()
  const id = await deliver(db)
  expect(await read(db, id, at(2), second)).toBeInstanceOf(NotFoundError)
  expect(await read(db, id, at(-1))).toBeInstanceOf(ConflictError)
  expect(await read(db, id, at(2))).toMatchObject({ id, readAt: at(2) })
  expect(await read(db, id, at(3))).toMatchObject({ id, readAt: at(2) })
  expect(await read(db, id, at(1))).toMatchObject({ id, readAt: at(2) })
})

test("非表示にした通知は、既読にも、もう一度非表示にもできない", async () => {
  const db = await notificationDatabase()
  const id = await deliver(db)
  expect(await dismiss(db, id, at(2), second)).toBeInstanceOf(NotFoundError)
  expect(await dismiss(db, id, at(2))).toMatchObject({ readAt: null, dismissedAt: at(2) })
  expect(await dismiss(db, id, at(3))).toBeInstanceOf(NotFoundError)
  expect(await read(db, id, at(3))).toBeInstanceOf(NotFoundError)
  expect(await stored(db, id)).toEqual({ read_at: null, dismissed_at: at(2).getTime() })
})

test("停止した本人の通知は、既読にも非表示にもせず、一括でも扱わない", async () => {
  const db = await notificationDatabase()
  const id = await deliver(db)
  await suspend(db, first)
  expect(await read(db, id, at(2))).toBeInstanceOf(NotFoundError)
  expect(await dismiss(db, id, at(2))).toBeInstanceOf(NotFoundError)
  expect(await readAll(db, at(2))).toBe(0)
  expect(await stored(db, id)).toEqual({ read_at: null, dismissed_at: null })
})

test("同時の要求には、先に付いた既読を残して成功を返し、先に消された通知は無いと返す", async () => {
  const db = await notificationDatabase()
  const id = await deliver(db)
  const raced = interruptLocalD1(db, UPDATE, () => read(db, id, at(1)))
  expect(await read(raced, id, at(2))).toMatchObject({ readAt: at(1) })
  const gone = interruptLocalD1(db, UPDATE, () => dismiss(db, id, at(3)))
  expect(await dismiss(gone, id, at(4))).toBeInstanceOf(NotFoundError)
  const other = await deliver(db)
  const hidden = interruptLocalD1(db, UPDATE, () => dismiss(db, other, at(3)))
  expect(await read(hidden, other, at(4))).toBeInstanceOf(NotFoundError)
  const last = await deliver(db)
  const stopped = interruptLocalD1(db, UPDATE, () => suspend(db, first))
  expect(await read(stopped, last, at(4))).toBeInstanceOf(NotFoundError)
})

test("書けていなければ成功にも無いとも返さず、失敗を返す", async () => {
  const db = await notificationDatabase()
  const id = await deliver(db)
  await ignoreUpdates(db)
  expect(await read(db, id, at(2))).toBeInstanceOf(UnavailableError)
  expect(await dismiss(db, id, at(2))).toBeInstanceOf(UnavailableError)
  expect(await readAll(db, at(2))).toBeInstanceOf(UnavailableError)
})

test("応答が途切れても、書けていれば成功を返す", async () => {
  const db = await notificationDatabase()
  const id = await deliver(db)
  expect(await read(loseResponse(db, UPDATE), id, at(2))).toMatchObject({ readAt: at(2) })
  expect(await dismiss(loseResponse(db, UPDATE), id, at(3))).toMatchObject({ dismissedAt: at(3) })
  const other = await deliver(db)
  await ignoreUpdates(db)
  expect(await read(loseResponse(db, UPDATE), other, at(2))).toMatchObject({
    code: "notification_unavailable",
    cause: new Error("Network connection lost."),
  })
})

test("一括の既読は、本人の未読だけに付け、見せていない範囲と、始めた後に届いた通知を未読のまま残す", async () => {
  const db = await notificationDatabase()
  const current = { type: "example:place", id: "current" }
  const kept = await deliver(db, { resourceScope: { ...current, id: "previous" } })
  const inside = await deliver(db, { resourceScope: current })
  const open = await deliver(db)
  const later = await deliver(db, { createdAt: at(10) })
  const others = await deliver(db, { recipientAccountIds: [second] })
  expect(await readAll(db, at(5), [current])).toBe(2)
  expect(await stored(db, inside)).toMatchObject({ read_at: at(5).getTime() })
  expect(await stored(db, open)).toMatchObject({ read_at: at(5).getTime() })
  for (const id of [kept, later, others]) {
    expect(await stored(db, id)).toMatchObject({ read_at: null })
  }

  const arrived: string[] = []
  const racing = interruptLocalD1(db, UPDATE, async () => {
    arrived.push(await deliver(db), await deliver(db, { createdAt: at(-5) }))
  })
  expect(await readAll(racing, at(5))).toBe(1)
  expect(await stored(db, kept)).toMatchObject({ read_at: at(5).getTime() })
  expect(arrived).toHaveLength(2)
  for (const id of arrived) {
    expect(await stored(db, id)).toMatchObject({ read_at: null })
  }
})

test("一括の既読は、一件でも書けなければ全て取り消し、未読が無ければ書き込みを流さない", async () => {
  const db = await notificationDatabase()
  const kept = await deliver(db)
  const stuck = await deliver(db)
  await db
    .prepare(
      `CREATE TRIGGER drop_one BEFORE UPDATE ON system_notification_deliveries WHEN OLD.id = '${stuck}' BEGIN SELECT RAISE(IGNORE); END`,
    )
    .run()
  expect(await readAll(db, at(2))).toBeInstanceOf(UnavailableError)
  expect(await stored(db, kept)).toMatchObject({ read_at: null })

  await db.prepare("DROP TRIGGER drop_one").run()
  expect(await readAll(db, at(2))).toBe(2)
  const queries: string[] = []
  const watched: D1Connection = {
    prepare: (query) => {
      queries.push(query)
      return db.prepare(query)
    },
    batch: (statements) => db.batch(statements),
  }
  expect(await readAll(watched, at(3))).toBe(0)
  expect(queries.filter((query) => UPDATE.test(query))).toEqual([])
})

test("一括の既読の件数に、表に付けた trigger がほかの表に書いた行を含めない", async () => {
  const db = await notificationDatabase()
  await deliver(db)
  await deliver(db)
  await db.batch([
    db.prepare("CREATE TABLE copied_reads (id TEXT)"),
    db.prepare(
      `CREATE TRIGGER copy_read AFTER UPDATE ON system_notification_deliveries
       BEGIN INSERT INTO copied_reads VALUES (NEW.id); END`,
    ),
  ])
  expect(await readAll(db, at(2))).toBe(2)
  expect((await db.prepare("SELECT id FROM copied_reads").all()).results).toHaveLength(2)
})

test("一括の既読は、未読の索引で対象を探す", async () => {
  const db = await notificationDatabase()
  await deliver(db)
  const plans: string[] = []
  const planned: D1Connection = {
    prepare: (query) => {
      const statement = db.prepare(query)
      return UPDATE.test(query)
        ? new Proxy(statement, {
            get: (target, property) =>
              property === "bind"
                ? (...values: unknown[]) => {
                    plans.push(JSON.stringify([query, values]))
                    return target.bind(...values)
                  }
                : Reflect.get(target, property),
          })
        : statement
    },
    batch: (statements) => db.batch(statements),
  }
  await readAll(planned, at(2))
  const [query, values] = JSON.parse(plans[0]!) as [string, unknown[]]
  const plan = await db
    .prepare(`EXPLAIN QUERY PLAN ${query}`)
    .bind(...values)
    .all<{ detail: string }>()
  expect(plan.results.map((row) => row.detail).join("\n")).toContain(
    "system_notification_deliveries_unread_idx",
  )
})

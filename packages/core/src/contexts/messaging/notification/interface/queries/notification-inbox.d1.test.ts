import { UnavailableError } from "@open-base/core/lib/errors"
import { createContext } from "@open-base/core/lib/database/create-context"
import { NotificationInbox } from "@open-base/core/messaging/notification/interface/queries/notification-inbox"
import {
  deliver,
  deliveredAt,
  first,
  notificationDatabase,
  publish,
  second,
  suspend,
} from "@open-base/core/messaging/notification/test/notification.test-support"
import { expect, test } from "vitest"

const at = (minute: number) => new Date(deliveredAt.getTime() + minute * 60_000)

function open(db: D1Database, visibleScopes?: ReadonlyArray<{ type: string; id: string }>) {
  const inbox = new NotificationInbox(createContext(db))
  const list = async (read: boolean | null = null, limit = 10, offset = 0) => {
    const page = await inbox.list({ recipientAccountId: first, read, limit, offset, visibleScopes })
    if (page instanceof Error) {
      throw page
    }
    return { titles: page.items.map((item) => item.title), total: page.total }
  }
  const unread = () => inbox.countUnread({ recipientAccountId: first, visibleScopes })
  return { inbox, list, unread }
}

test("新しく届いた順に並べ、同じ時刻は識別子の降順にし、空のページでも全体の件数を返す", async () => {
  const db = await notificationDatabase()
  const old = await deliver(db, { title: "old", createdAt: at(-1) })
  const same = [await deliver(db, { title: "a" }), await deliver(db, { title: "b" })]
  await deliver(db, { title: "other", recipientAccountIds: [second] })
  const newest = await deliver(db, { title: "new", createdAt: at(1) })
  const { inbox, list } = open(db)
  const page = await inbox.list({ recipientAccountId: first, read: null, limit: 10, offset: 0 })
  if (page instanceof Error) {
    throw page
  }
  expect(page.items.map((item) => item.id)).toEqual([newest, ...same.toSorted().toReversed(), old])
  expect(await list(null, 1, 3)).toEqual({ titles: ["old"], total: 4 })
  expect(await list(null, 10, 10)).toEqual({ titles: [], total: 4 })
})

test("既読と未読で絞り、非表示の通知と、停止した本人の通知を返さない", async () => {
  const db = await notificationDatabase()
  const read = await deliver(db, { title: "read" })
  const hidden = await deliver(db, { title: "hidden" })
  const unreadId = await deliver(db, { title: "unread" })
  await db.batch([
    db
      .prepare("UPDATE system_notification_deliveries SET read_at = ? WHERE id = ?")
      .bind(at(1).getTime(), read),
    db
      .prepare("UPDATE system_notification_deliveries SET dismissed_at = ? WHERE id = ?")
      .bind(at(1).getTime(), hidden),
  ])
  const { inbox, list, unread } = open(db)
  expect(await list(true)).toEqual({ titles: ["read"], total: 1 })
  expect(await list(false)).toEqual({ titles: ["unread"], total: 1 })
  expect(await unread()).toBe(1)
  const find = (deliveryId: string, recipientAccountId = first) =>
    inbox.find({ deliveryId, recipientAccountId })
  expect(await find(read)).toMatchObject({ id: read, readAt: at(1), sender: null, source: null })
  expect(await find(hidden)).toBeNull()
  expect(await find(read, second)).toBeNull()

  await suspend(db, first)
  expect(await list()).toEqual({ titles: [], total: 0 })
  expect(await unread()).toBe(0)
  expect(await find(unreadId)).toBeNull()
})

test("見せてよい範囲を渡すと、一覧、件数、未読数が、範囲の内と範囲の無い通知だけを扱う", async () => {
  const db = await notificationDatabase()
  const current = { type: "example:place", id: "current" }
  for (const [title, resourceScope] of [
    ["今の所属", current],
    ["前の所属", { type: "example:place", id: "previous" }],
    ["種類の違う同じ番号", { type: "example:room", id: "current" }],
    ["範囲の無い通知", null],
  ] as const) {
    expect(await publish(db, { title, resourceScope })).not.toBeInstanceOf(Error)
  }
  expect((await open(db).list()).total).toBe(4)
  const within = open(db, [
    ...Array.from({ length: 300 }, (_, index) => ({ type: "example:place", id: `o-${index}` })),
    current,
  ])
  const page = await within.list()
  expect(page.titles.toSorted()).toEqual(["今の所属", "範囲の無い通知"])
  expect(page.total).toBe(2)
  expect((await within.list(null, 1)).total).toBe(2)
  expect(await within.unread()).toBe(2)
  // 範囲を一つも持たない人にも、範囲の無い通知は見せる。
  expect(await open(db, []).list()).toEqual({ titles: ["範囲の無い通知"], total: 1 })
  expect(await open(db, []).unread()).toBe(1)
})

test("読めないときは、無いとも空とも返さず失敗を返す", async () => {
  const db = await notificationDatabase()
  await db.prepare("DROP TABLE system_notification_resource_scopes").run()
  await db.prepare("DROP TABLE system_notification_deliveries").run()
  const { inbox, unread } = open(db)
  expect(await unread()).toBeInstanceOf(UnavailableError)
  expect(await inbox.find({ deliveryId: "a", recipientAccountId: first })).toBeInstanceOf(
    UnavailableError,
  )
  expect(
    await inbox.list({ recipientAccountId: first, read: null, limit: 1, offset: 0 }),
  ).toBeInstanceOf(UnavailableError)
})

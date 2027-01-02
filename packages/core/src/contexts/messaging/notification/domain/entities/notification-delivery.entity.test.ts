import { ConflictError } from "@open-base/core/lib/errors"
import { NotificationDeliveryEntity } from "@open-base/core/messaging/notification/domain/entities/notification-delivery.entity"
import { expect, test } from "vitest"

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 9, minute))

const delivery = new NotificationDeliveryEntity({
  id: "delivery",
  recipientAccountId: "first",
  deliveredAt: at(1),
  readAt: null,
  dismissedAt: null,
})

test("既読にしても元の配信を変えず、既読なら時計によらず最初の時刻のまま返す", () => {
  const read = delivery.read(at(2))
  expect(read).toMatchObject({ id: "delivery", readAt: at(2), dismissedAt: null })
  expect(delivery.readAt).toBeNull()
  expect(Object.isFrozen(read)).toBe(true)
  if (read instanceof Error) {
    throw read
  }
  expect(read.read(at(3))).toBe(read)
  expect(read.read(at(0))).toBe(read)
  expect(read.dismiss(at(3))).toMatchObject({ readAt: at(2), dismissedAt: at(3) })
})

test("届いた時刻より前の時計では、既読にも非表示にもできない", () => {
  for (const refused of [delivery.read(at(0)), delivery.dismiss(at(0))]) {
    expect(refused).toBeInstanceOf(ConflictError)
    expect(refused).toMatchObject({ code: "notification_not_delivered" })
  }
})

test("既読は先に付いた時刻でも残ったとみなし、非表示は自分の時刻だけを残ったとみなす", () => {
  const read = delivery.read(at(2))
  const dismissed = delivery.dismiss(at(2))
  if (read instanceof Error || dismissed instanceof Error) {
    throw new Error("transition refused")
  }
  expect(read.isSavedAs({ readAt: at(1), dismissedAt: null })).toBe(true)
  expect(read.isSavedAs({ readAt: null, dismissedAt: null })).toBe(false)
  expect(read.isSavedAs({ readAt: at(2), dismissedAt: at(3) })).toBe(false)
  expect(dismissed.isSavedAs({ readAt: null, dismissedAt: at(2) })).toBe(true)
  expect(dismissed.isSavedAs({ readAt: null, dismissedAt: at(1) })).toBe(false)
  expect(dismissed.isSavedAs({ readAt: null, dismissedAt: null })).toBe(false)
})

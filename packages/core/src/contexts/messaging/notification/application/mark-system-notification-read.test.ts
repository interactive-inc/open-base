import { ConflictError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { MarkSystemNotificationRead } from "@open-base/core/messaging/notification/application/mark-system-notification-read"
import { NotificationDeliveryEntity } from "@open-base/core/messaging/notification/domain/entities/notification-delivery.entity"
import { NotificationDeliveryRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-delivery.repository"
import { expect, test } from "vitest"

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 9, minute))

const deliveryOf = (readAt: Date | null) =>
  new NotificationDeliveryEntity({
    id: "delivery",
    recipientAccountId: "first",
    deliveredAt: at(1),
    readAt,
    dismissedAt: null,
  })

function prepare(found: NotificationDeliveryEntity | null | UnavailableError) {
  const saved: NotificationDeliveryEntity[] = []
  const useCase = new MarkSystemNotificationRead(unitContext, {
    deliveryRepository: repositoryFake(NotificationDeliveryRepository, {
      find: async () => found,
      save: async (delivery) => {
        saved.push(delivery)
        return delivery
      },
    }),
  })
  const execute = (readAt: Date) =>
    useCase.execute({ deliveryId: "delivery", recipientAccountId: "first", readAt })
  return { saved, execute }
}

test("未読は渡した時刻で保存し、既読は保存せずに最初の時刻で返す", async () => {
  const unread = prepare(deliveryOf(null))
  expect(await unread.execute(at(2))).toMatchObject({ readAt: at(2) })
  expect(unread.saved).toHaveLength(1)
  const read = prepare(deliveryOf(at(5)))
  expect(await read.execute(at(2))).toMatchObject({ readAt: at(5) })
  expect(read.saved).toEqual([])
})

test("無い通知、届く前の時刻、読めない失敗では保存しない", async () => {
  const missing = prepare(null)
  expect(await missing.execute(at(2))).toBeInstanceOf(NotFoundError)
  const early = prepare(deliveryOf(null))
  expect(await early.execute(at(0))).toBeInstanceOf(ConflictError)
  const failure = new UnavailableError("notification_unavailable")
  const unavailable = prepare(failure)
  expect(await unavailable.execute(at(2))).toBe(failure)
  expect([...missing.saved, ...early.saved, ...unavailable.saved]).toEqual([])
})

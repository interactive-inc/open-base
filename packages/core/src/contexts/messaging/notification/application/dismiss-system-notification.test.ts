import { ConflictError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { DismissSystemNotification } from "@open-base/core/messaging/notification/application/dismiss-system-notification"
import { NotificationDeliveryEntity } from "@open-base/core/messaging/notification/domain/entities/notification-delivery.entity"
import { NotificationDeliveryRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-delivery.repository"
import { expect, test } from "vitest"

const at = (minute: number) => new Date(Date.UTC(2026, 0, 1, 9, minute))

const delivery = new NotificationDeliveryEntity({
  id: "delivery",
  recipientAccountId: "first",
  deliveredAt: at(1),
  readAt: null,
  dismissedAt: null,
})

function prepare(found: NotificationDeliveryEntity | null | UnavailableError) {
  const saved: NotificationDeliveryEntity[] = []
  const useCase = new DismissSystemNotification(unitContext, {
    deliveryRepository: repositoryFake(NotificationDeliveryRepository, {
      find: async () => found,
      save: async (dismissed) => {
        saved.push(dismissed)
        return dismissed
      },
    }),
  })
  const execute = (dismissedAt: Date) =>
    useCase.execute({ deliveryId: "delivery", recipientAccountId: "first", dismissedAt })
  return { saved, execute }
}

test("未読のまま、渡した時刻で非表示にして保存する", async () => {
  const { saved, execute } = prepare(delivery)
  expect(await execute(at(2))).toMatchObject({ readAt: null, dismissedAt: at(2) })
  expect(saved).toHaveLength(1)
})

test("無い通知、届く前の時刻、読めない失敗では保存しない", async () => {
  const missing = prepare(null)
  expect(await missing.execute(at(2))).toBeInstanceOf(NotFoundError)
  const early = prepare(delivery)
  expect(await early.execute(at(0))).toBeInstanceOf(ConflictError)
  const failure = new UnavailableError("notification_unavailable")
  const unavailable = prepare(failure)
  expect(await unavailable.execute(at(2))).toBe(failure)
  expect([...missing.saved, ...early.saved, ...unavailable.saved]).toEqual([])
})

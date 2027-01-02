import { NotFoundError, ValidationError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { PublishSystemNotification } from "@open-base/core/messaging/notification/application/publish-system-notification"
import { NotificationMessageRepository } from "@open-base/core/messaging/notification/infrastructure/repositories/notification-message.repository"
import { expect, test } from "vitest"

const createdAt = new Date("2026-01-01T09:00:00.000Z")
const input = {
  recipientAccountIds: ["first"],
  kind: "system:test",
  title: "Title",
  sender: { accountId: "second", label: "Example" },
  createdAt,
}

function prepare(save?: NotificationMessageRepository["save"]) {
  const saved: Parameters<NotificationMessageRepository["save"]>[0][] = []
  return {
    saved,
    useCase: new PublishSystemNotification(unitContext, {
      messageRepository: repositoryFake(NotificationMessageRepository, {
        save:
          save ??
          (async (message) => {
            saved.push(message)
            return message
          }),
      }),
    }),
  }
}

test("通知を一通作って保存し、保存されている通知を返す", async () => {
  const { useCase, saved } = prepare()
  const published = await useCase.execute(input)
  expect(saved).toHaveLength(1)
  expect(published).toBe(saved[0])
  expect(published).toMatchObject({
    sender: { accountId: "second", label: "Example" },
    recipients: [{ accountId: "first" }],
  })
})

test("保存できない通知は、保存の前に断る", async () => {
  const { useCase, saved } = prepare()
  expect(await useCase.execute({ ...input, title: " " })).toBeInstanceOf(ValidationError)
  expect(saved).toEqual([])
})

test("保存の失敗をそのまま返す", async () => {
  const failure = new NotFoundError("recipient_not_found")
  const { useCase } = prepare(async () => failure)
  expect(await useCase.execute(input)).toBe(failure)
})

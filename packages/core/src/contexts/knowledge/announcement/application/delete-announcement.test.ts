import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import { AnnouncementReminderRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-reminder.repository"
import { expect, test } from "vitest"
import { DeleteAnnouncement } from "@open-base/core/knowledge/announcement/application/delete-announcement"

const id = crypto.randomUUID()
const acknowledgments = fakeWriteEffect({ name: "acknowledgments" })
const reminders = fakeWriteEffect({ name: "reminders" })

function fake(result: { id: string; deleted_revisions: number } | NotFoundError | ConflictError) {
  const calls: Array<{ command: unknown; dependents: readonly unknown[] }> = []
  const store = {
    announcementsRepository: repositoryFake(AnnouncementRepository, {
      delete: async (command: unknown, dependents: readonly object[]) => {
        calls.push({ command, dependents })
        return result
      },
    }),
    acknowledgmentsRepository: repositoryFake(AnnouncementAcknowledgmentRepository, {
      prepareDelete: () => acknowledgments,
    }),
    remindersRepository: repositoryFake(AnnouncementReminderRepository, {
      prepareDelete: () => reminders,
    }),
  }
  return { store, calls }
}

test("確認と通知の記録を同じバッチで消してから告知を全ての版ごと消す", async () => {
  const { store, calls } = fake({ id, deleted_revisions: 3 })
  expect(
    await new DeleteAnnouncement(unitContext, store).execute({ id, expected_revision: 3 }),
  ).toEqual({
    id,
    deleted_revisions: 3,
  })
  expect(calls).toEqual([
    { command: { id, expected_revision: 3 }, dependents: [acknowledgments, reminders] },
  ])
})

test("無い告知と再送は404、読んだ後に版が足されていれば競合にする", async () => {
  const announcementNotFound = await new DeleteAnnouncement(
    unitContext,
    fake(new NotFoundError("catalog_record_unavailable")).store,
  ).execute({
    id,
    expected_revision: 1,
  })
  expect(announcementNotFound).toBeInstanceOf(NotFoundError)
  expect(announcementNotFound).toMatchObject({ code: "announcement_not_found" })
  const announcementRevisionConflict = await new DeleteAnnouncement(
    unitContext,
    fake(new ConflictError("catalog_revision_conflict")).store,
  ).execute({
    id,
    expected_revision: 1,
  })
  expect(announcementRevisionConflict).toBeInstanceOf(ConflictError)
  expect(announcementRevisionConflict).toMatchObject({ code: "announcement_revision_conflict" })
})

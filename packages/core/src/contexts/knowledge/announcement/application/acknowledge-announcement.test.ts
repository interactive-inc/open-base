import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import { AnnouncementReminderRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-reminder.repository"
import { expect, test } from "vitest"
import { AcknowledgeAnnouncement } from "@open-base/core/knowledge/announcement/application/acknowledge-announcement"
import { RemindAnnouncement } from "@open-base/core/knowledge/announcement/application/remind-announcement"
import { AnnouncementEntity } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import { versionOf } from "@open-base/core/knowledge/announcement/test/announcement.test-support"

type AnnouncementAcknowledgment = Readonly<{
  announcement_id: string
  revision: number
  employee_id: string
  acknowledged_at: string
}>

type AnnouncementReminder = Readonly<{
  id: string
  announcement_id: string
  revision: number
  reason: string | null
  sent_at: string
  recipients: NonNullable<AnnouncementEntity["recipients"]>
}>

const reader = { employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() }
const other = { employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() }
const announcement = new AnnouncementEntity({
  version: versionOf({ expected_revision: 1, change: { type: "published" } }),
  publishedOn: "2027-04-01",
  contentRevision: 2,
  recipients: [reader, other],
})
const viewer = { employeeId: reader.employee_id, today: "2027-04-10" }
const acknowledged: AnnouncementAcknowledgment = {
  announcement_id: announcement.id,
  revision: 2,
  employee_id: reader.employee_id,
  acknowledged_at: "2027-04-10T00:00:00.000Z",
}

function acknowledgmentStore(state: {
  replay?: AnnouncementAcknowledgment
  existing?: AnnouncementAcknowledgment
  latest?: AnnouncementEntity | null
  list?: AnnouncementAcknowledgment[]
}) {
  const saved: unknown[] = []
  return {
    saved,
    announcementsRepository: repositoryFake(AnnouncementRepository, {
      latest: async () => (state.latest === null ? null : (state.latest ?? announcement)),
    }),
    acknowledgmentsRepository: repositoryFake(AnnouncementAcknowledgmentRepository, {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      list: async () => state.list ?? [],
      save: async (input: { id: string; revision: number; employeeId: string }) => {
        saved.push(input)
        return { ...acknowledged, revision: input.revision }
      },
    }),
  }
}

test("対象者の確認を記録し、同じ版の二度目の確認と再送は記録済みの確認を返す", async () => {
  const fresh = acknowledgmentStore({})
  expect(
    await new AcknowledgeAnnouncement(unitContext, fresh).execute({
      id: announcement.id,
      revision: 2,
      key: "key",
      viewer,
    }),
  ).toEqual(acknowledged)
  expect(fresh.saved).toHaveLength(1)
  const again = acknowledgmentStore({ existing: acknowledged })
  expect(
    await new AcknowledgeAnnouncement(unitContext, again).execute({
      id: announcement.id,
      revision: 2,
      key: "other",
      viewer,
    }),
  ).toEqual(acknowledged)
  const replay = acknowledgmentStore({ replay: acknowledged })
  const idempotencyKeyReused = await new AcknowledgeAnnouncement(unitContext, replay).execute({
    id: crypto.randomUUID(),
    revision: 2,
    key: "key",
    viewer,
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect([...again.saved, ...replay.saved]).toEqual([])
})

test("対象者でない人と古い本文の版の確認は記録しない", async () => {
  const store = acknowledgmentStore({})
  const announcementNotFound = await new AcknowledgeAnnouncement(unitContext, store).execute({
    id: announcement.id,
    revision: 2,
    key: "key",
    viewer: {
      ...viewer,
      employeeId: crypto.randomUUID(),
    },
  })
  expect(announcementNotFound).toBeInstanceOf(NotFoundError)
  expect(announcementNotFound).toMatchObject({ code: "announcement_not_found" })
  const announcementRevisionConflict = await new AcknowledgeAnnouncement(
    unitContext,
    store,
  ).execute({
    id: announcement.id,
    revision: 1,
    key: "key",
    viewer,
  })
  expect(announcementRevisionConflict).toBeInstanceOf(ConflictError)
  expect(announcementRevisionConflict).toMatchObject({ code: "announcement_revision_conflict" })
  expect(store.saved).toEqual([])
})

test("記録の無い告知の確認は、見つからないとして拒む", async () => {
  const store = acknowledgmentStore({ latest: null })
  const announcementNotFound = await new AcknowledgeAnnouncement(unitContext, store).execute({
    id: announcement.id,
    revision: 2,
    key: "key",
    viewer,
  })
  expect(announcementNotFound).toBeInstanceOf(NotFoundError)
  expect(announcementNotFound).toMatchObject({ code: "announcement_not_found" })
  expect(store.saved).toEqual([])
})

test("未確認の人だけに知らせ、同じ冪等キーの再送では二度送らない", async () => {
  const base = acknowledgmentStore({ list: [acknowledged, { ...acknowledged, revision: 1 }] })
  const saved: Array<Omit<AnnouncementReminder, "sent_at">> = []
  let replay: AnnouncementReminder | null = null
  const store = {
    ...base,
    remindersRepository: repositoryFake(AnnouncementReminderRepository, {
      load: async () => ({ prior: replay, count: 0, lastSentAt: null }),
      save: async (reminder: Omit<AnnouncementReminder, "sent_at">) => {
        saved.push(reminder)
        return { ...reminder, sent_at: "2027-04-10T00:00:00.000Z" }
      },
    }),
  }
  const input = { revision: 2, reason: "Due this week" }
  const result = await new RemindAnnouncement(unitContext, store).execute({
    id: announcement.id,
    ...input,
    key: "key",
    today: "2027-04-10",
  })
  expect(result).toMatchObject({ announcement_id: announcement.id, recipients: [other] })
  expect(saved).toMatchObject([{ recipients: [other] }])
  replay = result as AnnouncementReminder
  expect(
    await new RemindAnnouncement(unitContext, store).execute({
      id: announcement.id,
      ...input,
      key: "key",
      today: "2027-04-10",
    }),
  ).toEqual(result)
  const idempotencyKeyReused = await new RemindAnnouncement(unitContext, {
    ...store,
  }).execute({
    id: announcement.id,
    ...input,
    reason: "Other",
    key: "key",
    today: "2027-04-10",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toHaveLength(1)
  replay = null
  const announcementNotFound = await new RemindAnnouncement(unitContext, {
    ...store,
    announcementsRepository: repositoryFake(AnnouncementRepository, { latest: async () => null }),
  }).execute({ id: announcement.id, ...input, key: "next", today: "2027-04-10" })
  expect(announcementNotFound).toBeInstanceOf(NotFoundError)
  expect(announcementNotFound).toMatchObject({ code: "announcement_not_found" })
})

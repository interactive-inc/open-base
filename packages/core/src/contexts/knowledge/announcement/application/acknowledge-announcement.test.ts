import { expect, test } from "vitest"
import { acknowledgeAnnouncement } from "@open-base/core/knowledge/announcement/application/acknowledge-announcement"
import { remindAnnouncement } from "@open-base/core/knowledge/announcement/application/remind-announcement"
import type { AnnouncementSnapshot } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import type { AnnouncementAcknowledgment } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import type { AnnouncementReminder } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-reminder.repository"

const reader = { employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() }
const other = { employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() }
const announcement: AnnouncementSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  title: "Office closure",
  body: "Closed",
  audience: { type: "all" },
  ends_on: "2027-04-30",
  requires_acknowledgment: true,
  change: { type: "published" },
  reason: "Publish",
  status: "published",
  published_on: "2027-04-01",
  content_revision: 2,
  recipients: [reader, other],
}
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
  latest?: AnnouncementSnapshot | null
  list?: AnnouncementAcknowledgment[]
}) {
  const saved: unknown[] = []
  return {
    saved,
    announcements: {
      latest: async () =>
        state.latest === null ? null : { snapshot: state.latest ?? announcement, revision: 2 },
    },
    acknowledgments: {
      load: async () => ({ replay: state.replay ?? null, existing: state.existing ?? null }),
      list: async () => state.list ?? [],
      save: async (input: { id: string; revision: number; employeeId: string }) => {
        saved.push(input)
        return { ...acknowledged, revision: input.revision }
      },
    },
  }
}

test("対象者の確認を記録し、同じ版の二度目の確認と再送は記録済みの確認を返す", async () => {
  const fresh = acknowledgmentStore({})
  expect(
    await acknowledgeAnnouncement(fresh, announcement.id, { revision: 2 }, "key", viewer),
  ).toEqual(acknowledged)
  expect(fresh.saved).toHaveLength(1)
  const again = acknowledgmentStore({ existing: acknowledged })
  expect(
    await acknowledgeAnnouncement(again, announcement.id, { revision: 2 }, "other", viewer),
  ).toEqual(acknowledged)
  const replay = acknowledgmentStore({ replay: acknowledged })
  expect(
    await acknowledgeAnnouncement(replay, crypto.randomUUID(), { revision: 2 }, "key", viewer),
  ).toBe("idempotency_key_reused")
  expect([...again.saved, ...replay.saved]).toEqual([])
})

test("対象者でない人と古い本文の版の確認は記録しない", async () => {
  const store = acknowledgmentStore({})
  expect(
    await acknowledgeAnnouncement(store, announcement.id, { revision: 2 }, "key", {
      ...viewer,
      employeeId: crypto.randomUUID(),
    }),
  ).toBe("announcement_not_found")
  expect(
    await acknowledgeAnnouncement(store, announcement.id, { revision: 1 }, "key", viewer),
  ).toBe("announcement_revision_conflict")
  expect(store.saved).toEqual([])
})

test("未確認の人だけに知らせ、同じ冪等キーの再送では二度送らない", async () => {
  const base = acknowledgmentStore({ list: [acknowledged, { ...acknowledged, revision: 1 }] })
  const saved: Array<Omit<AnnouncementReminder, "sent_at">> = []
  const notified: unknown[] = []
  let replay: AnnouncementReminder | null = null
  const store = {
    ...base,
    reminders: {
      replay: async () => replay,
      save: async (reminder: Omit<AnnouncementReminder, "sent_at">) => {
        saved.push(reminder)
        return { ...reminder, sent_at: "2027-04-10T00:00:00.000Z" }
      },
    },
  }
  const preparation = {
    today: "2027-04-10",
    notify: (_: AnnouncementSnapshot, __: string, recipients: readonly unknown[]) => {
      notified.push(recipients)
      return []
    },
  }
  const input = { revision: 2, reason: "Due this week" }
  const result = await remindAnnouncement(store, announcement.id, input, "key", preparation)
  expect(result).toMatchObject({ announcement_id: announcement.id, recipients: [other] })
  expect(notified).toEqual([[other]])
  replay = result as AnnouncementReminder
  expect(await remindAnnouncement(store, announcement.id, input, "key", preparation)).toEqual(
    result,
  )
  expect(
    await remindAnnouncement(
      store,
      announcement.id,
      { ...input, reason: "Other" },
      "key",
      preparation,
    ),
  ).toBe("idempotency_key_reused")
  expect(saved).toHaveLength(1)
  replay = null
  expect(
    await remindAnnouncement(
      { ...store, announcements: { latest: async () => null } },
      announcement.id,
      input,
      "next",
      preparation,
    ),
  ).toBe("announcement_not_found")
})

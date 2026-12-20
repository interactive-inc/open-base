import { expect, test } from "vitest"
import {
  saveAnnouncement,
  type AnnouncementPreparation,
} from "@open-base/core/knowledge/announcement/application/save-announcement"
import {
  AnnouncementEntity,
  type AnnouncementSnapshot,
} from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import type { AnnouncementCommand } from "@open-base/core/knowledge/announcement/domain/announcement-command"

const recipients = [{ employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() }]
const command: AnnouncementCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  title: "Office closure",
  body: "Closed",
  audience: { type: "all" },
  ends_on: "2027-04-30",
  requires_acknowledgment: true,
  change: { type: "drafted" },
  reason: "Draft",
}
const draft = {
  ...command,
  status: "draft",
  published_on: null,
  content_revision: null,
  recipients: null,
} satisfies AnnouncementSnapshot
const notification = {} as D1PreparedStatement

function fake(state: {
  replay?: { snapshot: AnnouncementSnapshot; revision: number }
  latest?: AnnouncementSnapshot
}) {
  const saved: Array<{ announcement: AnnouncementEntity; references: readonly unknown[] }> = []
  const resolved: unknown[] = []
  const store = {
    load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
    save: async (
      announcement: AnnouncementEntity,
      _key: string,
      references: readonly D1PreparedStatement[],
    ) => {
      saved.push({ announcement, references })
      return { id: announcement.snapshot.id, revision: announcement.snapshot.expected_revision + 1 }
    },
  }
  const preparation: AnnouncementPreparation = {
    today: "2027-04-01",
    resolveRecipients: async (audience) => {
      resolved.push(audience)
      return recipients
    },
    notify: async (announcement) => (announcement.notification ? [notification] : []),
  }
  return { store, preparation, saved, resolved }
}

test("掲載するときだけ対象者を解決し、通知を版の追記と同じバッチに渡す", async () => {
  const drafting = fake({})
  expect(await saveAnnouncement(drafting.store, command, "key", drafting.preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(drafting.resolved).toEqual([])
  expect(drafting.saved[0]?.references).toEqual([])

  const publishing = fake({ latest: draft })
  const publish = { ...command, expected_revision: 1, change: { type: "published" } } as const
  expect(await saveAnnouncement(publishing.store, publish, "key", publishing.preparation)).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(publishing.resolved).toEqual([command.audience])
  expect(publishing.saved[0]?.announcement.snapshot.recipients).toEqual(recipients)
  expect(publishing.saved[0]?.references).toEqual([notification])
})

test("対象者を解決できなければ保存しない", async () => {
  const { store, preparation, saved } = fake({ latest: draft })
  const result = await saveAnnouncement(
    store,
    { ...command, expected_revision: 1, change: { type: "published" } },
    "key",
    { ...preparation, resolveRecipients: async () => "announcement_audience_empty" },
  )
  expect(result).toBe("announcement_audience_empty")
  expect(saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  const { store, preparation, saved, resolved } = fake({ replay: { snapshot: draft, revision: 1 } })
  expect(await saveAnnouncement(store, command, "key", preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(await saveAnnouncement(store, { ...command, body: "Other" }, "key", preparation)).toBe(
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
  expect(resolved).toEqual([])
})

test("古い版を前提にした変更は対象者を解決する前に競合として返す", async () => {
  const { store, preparation, resolved } = fake({ latest: { ...draft, expected_revision: 1 } })
  const result = await saveAnnouncement(
    store,
    { ...command, expected_revision: 1, change: { type: "published" } },
    "key",
    preparation,
  )
  expect(result).toBe("announcement_revision_conflict")
  expect(resolved).toEqual([])
})

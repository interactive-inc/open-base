import { ConflictError } from "@open-base/core/lib/errors"
import { AnnouncementNotificationAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-notification.adapter"
import { AnnouncementAudienceAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-audience.adapter"
import { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import type { AnnouncementAudience } from "@open-base/core/knowledge/announcement/domain/values/announcement-change.value"
import { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import { expect, test } from "vitest"
import { RecordAnnouncement } from "@open-base/core/knowledge/announcement/application/record-announcement"
import {
  AnnouncementEntity,
  type AnnouncementSnapshot,
} from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import type { AnnouncementChangeValue } from "@open-base/core/knowledge/announcement/domain/values/announcement-change.value"

const recipients = [{ employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() }]
const command: Readonly<AnnouncementChangeValue> = {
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
const notification = fakeWriteEffect({ name: "notification" })

function fake(state: {
  replay?: { snapshot: AnnouncementSnapshot; revision: number }
  latest?: AnnouncementSnapshot
}) {
  const saved: Array<{ announcement: AnnouncementEntity; references: readonly unknown[] }> = []
  const resolved: unknown[] = []
  const store = {
    load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
    save: async (announcement: AnnouncementEntity, _key: string, references: readonly object[]) => {
      saved.push({ announcement, references })
      return { id: announcement.id, revision: announcement.baseRevision + 1 }
    },
  }
  const deps = {
    acknowledgmentsRepository: repositoryFake(AnnouncementAcknowledgmentRepository, {}),
    today: "2027-04-01",
    audienceAdapter: repositoryFake(AnnouncementAudienceAdapter, {
      resolve: async (audience: AnnouncementAudience) => {
        resolved.push(audience)
        return recipients
      },
    }),
    at: new Date("2027-04-01"),
    notificationAdapter: repositoryFake(AnnouncementNotificationAdapter, {
      notify: () => [notification],
    }),
  }
  return { store, deps, saved, resolved }
}

test("掲載するときだけ対象者を解決し、通知を版の追記と同じバッチに渡す", async () => {
  const drafting = fake({})
  expect(
    await new RecordAnnouncement(unitContext, {
      announcementRepository: repositoryFake(AnnouncementRepository, drafting.store),
      ...drafting.deps,
    }).execute({ ...command, key: "key" }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(drafting.resolved).toEqual([])
  expect(drafting.saved[0]?.references).toEqual([])

  const publishing = fake({ latest: draft })
  const publish = { ...command, expected_revision: 1, change: { type: "published" } } as const
  expect(
    await new RecordAnnouncement(unitContext, {
      announcementRepository: repositoryFake(AnnouncementRepository, publishing.store),
      ...publishing.deps,
    }).execute({ ...publish, key: "key" }),
  ).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(publishing.resolved).toEqual([command.audience])
  expect(publishing.saved[0]?.announcement.recipients).toEqual(recipients)
  expect(publishing.saved[0]?.references).toEqual([notification])
})

test("対象者を解決できなければ保存しない", async () => {
  const { store, deps, saved } = fake({ latest: draft })
  const result = await new RecordAnnouncement(unitContext, {
    announcementRepository: repositoryFake(AnnouncementRepository, store),
    ...deps,
    audienceAdapter: repositoryFake(AnnouncementAudienceAdapter, {
      resolve: async () => new ConflictError("announcement_audience_empty"),
    }),
  }).execute({
    ...command,
    expected_revision: 1,
    change: { type: "published" },
    key: "key",
  })
  expect(result).toBeInstanceOf(ConflictError)
  expect(result).toMatchObject({ code: "announcement_audience_empty" })
  expect(saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  const { store, deps, saved, resolved } = fake({ replay: { snapshot: draft, revision: 1 } })
  expect(
    await new RecordAnnouncement(unitContext, {
      announcementRepository: repositoryFake(AnnouncementRepository, store),
      ...deps,
    }).execute({
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordAnnouncement(unitContext, {
    announcementRepository: repositoryFake(AnnouncementRepository, store),
    ...deps,
  }).execute({
    ...command,
    body: "Other",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
  expect(resolved).toEqual([])
})

test("古い版を前提にした変更は対象者を解決する前に競合として返す", async () => {
  const { store, deps, resolved } = fake({ latest: { ...draft, expected_revision: 1 } })
  const result = await new RecordAnnouncement(unitContext, {
    announcementRepository: repositoryFake(AnnouncementRepository, store),
    ...deps,
  }).execute({
    ...command,
    expected_revision: 1,
    change: { type: "published" },
    key: "key",
  })
  expect(result).toBeInstanceOf(ConflictError)
  expect(result).toMatchObject({ code: "announcement_revision_conflict" })
  expect(resolved).toEqual([])
})

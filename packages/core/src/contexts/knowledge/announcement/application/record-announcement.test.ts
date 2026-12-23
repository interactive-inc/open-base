import { ConflictError } from "@open-base/core/lib/errors"
import { AnnouncementAudienceAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-audience.adapter"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import { expect, test } from "vitest"
import { RecordAnnouncement } from "@open-base/core/knowledge/announcement/application/record-announcement"
import { AnnouncementEntity } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import { versionOf } from "@open-base/core/knowledge/announcement/test/announcement.test-support"

const recipients = [{ employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() }]
const command = versionOf()
const draft = new AnnouncementEntity({
  version: command,
  publishedOn: null,
  contentRevision: null,
  recipients: null,
})

function fake(state: { replay?: AnnouncementEntity; latest?: AnnouncementEntity }) {
  const saved: AnnouncementEntity[] = []
  const resolved: unknown[] = []
  const store = {
    load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
    save: async (announcement: AnnouncementEntity) => {
      saved.push(announcement)
      return { id: announcement.id, revision: announcement.revision }
    },
  }
  const deps = {
    audienceAdapter: repositoryFake(AnnouncementAudienceAdapter, {
      resolve: async (audience: unknown) => {
        resolved.push(audience)
        return recipients
      },
    }),
  }
  return { store, deps, saved, resolved }
}

test("掲載するときだけ対象者を解決し、知らせる版として保存する", async () => {
  const drafting = fake({})
  expect(
    await new RecordAnnouncement(unitContext, {
      announcementRepository: repositoryFake(AnnouncementRepository, drafting.store),
      ...drafting.deps,
    }).execute({ ...command, key: "key", today: "2027-04-01" }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(drafting.resolved).toEqual([])
  expect(drafting.saved[0]?.notification).toBeNull()

  const publishing = fake({ latest: draft })
  const publish = { ...command, expected_revision: 1, change: { type: "published" } } as const
  expect(
    await new RecordAnnouncement(unitContext, {
      announcementRepository: repositoryFake(AnnouncementRepository, publishing.store),
      ...publishing.deps,
    }).execute({ ...publish, key: "key", today: "2027-04-01" }),
  ).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(publishing.resolved).toEqual([command.audience])
  expect(publishing.saved[0]?.recipients).toEqual(recipients)
  expect(publishing.saved[0]?.notification).toBe("published")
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
    today: "2027-04-01",
  })
  expect(result).toBeInstanceOf(ConflictError)
  expect(result).toMatchObject({ code: "announcement_audience_empty" })
  expect(saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  const { store, deps, saved, resolved } = fake({ replay: draft })
  expect(
    await new RecordAnnouncement(unitContext, {
      announcementRepository: repositoryFake(AnnouncementRepository, store),
      ...deps,
    }).execute({
      ...command,
      key: "key",
      today: "2027-04-01",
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
    today: "2027-04-01",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
  expect(resolved).toEqual([])
})

test("古い版を前提にした変更は対象者を解決する前に競合として返す", async () => {
  const { store, deps, resolved } = fake({
    latest: new AnnouncementEntity({
      ...draft,
      version: versionOf({ expected_revision: 1, change: { type: "revised" } }),
    }),
  })
  const result = await new RecordAnnouncement(unitContext, {
    announcementRepository: repositoryFake(AnnouncementRepository, store),
    ...deps,
  }).execute({
    ...command,
    expected_revision: 1,
    change: { type: "published" },
    key: "key",
    today: "2027-04-01",
  })
  expect(result).toBeInstanceOf(ConflictError)
  expect(result).toMatchObject({ code: "announcement_revision_conflict" })
  expect(resolved).toEqual([])
})

import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { AnnouncementNotificationAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-notification.adapter"
import type { AnnouncementAudienceAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-audience.adapter"
import type { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import type { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { AnnouncementEntity } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"

type Deps = Readonly<{
  announcementRepository: AnnouncementRepository
  acknowledgmentsRepository: AnnouncementAcknowledgmentRepository
  today: string
  audienceAdapter: AnnouncementAudienceAdapter
  notificationAdapter: AnnouncementNotificationAdapter
  at: Date
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  body: string
  audience:
    | { type: "all" }
    | { type: "organization_units"; organization_unit_ids: string[] }
    | { type: "employees"; employee_ids: string[] }
  ends_on: string
  requires_acknowledgment: boolean
  change: { type: "revised" | "amended" | "drafted" | "withdrawn" | "published" }
  reason?: string | undefined
  key: string
}>

/**
 * 告知の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。古い版を前提にした変更は
 * 対象者を解決する前に競合として返す。掲載するときだけ対象者を解決し、通知を同じバッチで送る。
 */
export class RecordAnnouncement {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.announcementRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay) {
      const stored = omitKeys(replay.snapshot, [
        "status",
        "published_on",
        "content_revision",
        "recipients",
      ])
      return sameJson(stored, omitKeys(props, ["key"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }
    if ((latest?.expected_revision ?? -1) + 1 !== props.expected_revision)
      return new ConflictError("announcement_revision_conflict")
    const publishes = latest?.status === "draft" && props.change.type === "published"
    const recipients = publishes
      ? await this.deps.audienceAdapter.resolve(props.audience, this.deps.today)
      : null
    if (recipients instanceof ApplicationError) return recipients
    const announcement = AnnouncementEntity.change(latest, omitKeys(props, ["key"]), {
      today: this.deps.today,
      recipients,
    })
    if (announcement instanceof ApplicationError) return announcement
    const acknowledged =
      announcement.notification === "amended"
        ? await this.deps.acknowledgmentsRepository.list(announcement.id)
        : []
    const publication = announcement.publication(acknowledged)
    const notifications =
      publication === null ? [] : this.deps.notificationAdapter.notify(this.deps.at, publication)
    if (notifications instanceof ApplicationError) return notifications
    return this.deps.announcementRepository.save(announcement, props.key, notifications)
  }
}

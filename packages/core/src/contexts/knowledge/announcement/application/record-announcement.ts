import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { AnnouncementAudienceAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-audience.adapter"
import type { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { AnnouncementEntity } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"

type Deps = Readonly<{
  announcementRepository: AnnouncementRepository
  audienceAdapter: AnnouncementAudienceAdapter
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
  today: string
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
    const change = omitKeys(props, ["key", "today"])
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

      return sameJson(stored, change)
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest?.expected_revision ?? -1) + 1 !== props.expected_revision) {
      return new ConflictError("announcement_revision_conflict")
    }

    const publishes = latest?.status === "draft" && props.change.type === "published"

    const recipients = publishes
      ? await this.deps.audienceAdapter.resolve(props.audience, props.today)
      : null

    if (recipients instanceof ApplicationError) {
      return recipients
    }

    const announcement = AnnouncementEntity.change(latest, change, {
      today: props.today,
      recipients,
    })

    if (announcement instanceof ApplicationError) {
      return announcement
    }

    return this.deps.announcementRepository.save(announcement, props.key)
  }
}

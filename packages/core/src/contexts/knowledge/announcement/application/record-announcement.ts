import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { AnnouncementAudienceAdapter } from "@open-base/core/knowledge/announcement/infrastructure/adapters/announcement-audience.adapter"
import type { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sameJson } from "@open-base/core/lib/utils"
import { AnnouncementEntity } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import { AnnouncementChangeValue } from "@open-base/core/knowledge/announcement/domain/values/announcement-change.value"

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
    | {
        type: "organization_units"
        organization_unit_ids: string[]
        position_titles?: string[] | undefined
      }
    | { type: "employees"; employee_ids: string[] }
  ends_on: string
  requires_acknowledgment: boolean
  reminder_policy?:
    | { max_count?: number | undefined; min_interval_minutes?: number | undefined }
    | undefined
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
    const command = new AnnouncementChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      title: props.title,
      body: props.body,
      audience: props.audience,
      ends_on: props.ends_on,
      requires_acknowledgment: props.requires_acknowledgment,
      reminder_policy: props.reminder_policy,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.announcementRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("announcement_revision_conflict")
    }

    const publishes = loaded.latest?.status === "draft" && props.change.type === "published"

    const recipients = publishes
      ? await this.deps.audienceAdapter.resolve(command.audience, props.today)
      : null

    if (recipients instanceof ApplicationError) {
      return recipients
    }

    const announcement = loaded.latest
      ? loaded.latest.change(command, { today: props.today, recipients })
      : AnnouncementEntity.open(command)

    if (announcement instanceof ApplicationError) {
      return announcement
    }

    return this.deps.announcementRepository.save(announcement, props.key)
  }
}

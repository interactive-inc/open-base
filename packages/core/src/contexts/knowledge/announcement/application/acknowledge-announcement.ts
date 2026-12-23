import { ConflictError } from "@open-base/core/lib/errors"
import type { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import type { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AnnouncementAcknowledgmentService } from "@open-base/core/knowledge/announcement/domain/services/announcement-acknowledgment.service"

const announcementAcknowledgmentService = new AnnouncementAcknowledgmentService()

type Deps = Readonly<{
  announcementsRepository: AnnouncementRepository
  acknowledgmentsRepository: AnnouncementAcknowledgmentRepository
}>

type Props = Readonly<{
  revision: number
  id: string
  key: string
  viewer: Readonly<{ employeeId: string; today: string }>
}>

/**
 * 対象者が掲載中の告知の本文の版を確認したことを記録する。同じ冪等キーの再送と、同じ版の二度目の確認は
 * 記録済みの確認を返す。
 */
export class AcknowledgeAnnouncement {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const target = { id: props.id, revision: props.revision, employeeId: props.viewer.employeeId }
    const loaded = await this.deps.acknowledgmentsRepository.load({ ...target, key: props.key })

    if (loaded.replay) {
      return loaded.replay.announcement_id === props.id &&
        loaded.replay.revision === props.revision &&
        loaded.replay.employee_id === props.viewer.employeeId
        ? loaded.replay
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.existing) {
      return loaded.existing
    }

    const latest = await this.deps.announcementsRepository.latest(props.id)

    const failure = announcementAcknowledgmentService.acknowledgmentFailure(
      latest?.snapshot ?? null,
      {
        ...target,
        today: props.viewer.today,
      },
    )

    if (failure) {
      return failure
    }

    return this.deps.acknowledgmentsRepository.save(
      { ...target, today: props.viewer.today },
      props.key,
    )
  }
}

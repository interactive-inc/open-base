import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import type { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import type { AnnouncementReminderRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-reminder.repository"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Deps = Readonly<{
  announcementsRepository: AnnouncementRepository
  acknowledgmentsRepository: AnnouncementAcknowledgmentRepository
  remindersRepository: AnnouncementReminderRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 告知を全ての版ごと消す。告知は危険度の低い記録なので、下書きも掲載中も取り下げた告知も消せる。対象者の確認と未確認の
 * 人に知らせた記録も同じバッチで消す。読んだ最新の版を前提にし、間に版が足されていれば消さない。
 * 再送は無い告知として返す。
 */
export class DeleteAnnouncement {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete(props)

    const result = await this.deps.announcementsRepository.delete(command, [
      this.deps.acknowledgmentsRepository.prepareDelete(command.id),
      this.deps.remindersRepository.prepareDelete(command.id),
    ])

    if (result instanceof ApplicationError && result.code === "catalog_record_unavailable") {
      return new NotFoundError("announcement_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("announcement_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}

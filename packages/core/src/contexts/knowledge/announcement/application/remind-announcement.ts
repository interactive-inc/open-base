import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import type { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import type { AnnouncementReminderRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-reminder.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AnnouncementAcknowledgmentService } from "@open-base/core/knowledge/announcement/domain/services/announcement-acknowledgment.service"

const announcementAcknowledgmentService = new AnnouncementAcknowledgmentService()

type Deps = Readonly<{
  announcementsRepository: AnnouncementRepository
  acknowledgmentsRepository: AnnouncementAcknowledgmentRepository
  remindersRepository: AnnouncementReminderRepository
}>

type Props = Readonly<{
  revision: number
  reason?: string | undefined
  id: string
  key: string
  today: string
}>

/**
 * 最新の本文の版をまだ確認していない対象者に知らせ、知らせた相手を記録する。同じ冪等キーの再送は記録済みの
 * 通知を返し、二度は送らない。
 */
export class RemindAnnouncement {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const prior = await this.deps.remindersRepository.replay(props.key)

    if (prior) {
      return prior.announcement_id === props.id &&
        prior.revision === props.revision &&
        prior.reason === (props.reason ?? null)
        ? prior
        : new ConflictError("idempotency_key_reused")
    }

    const latest = await this.deps.announcementsRepository.latest(props.id)

    if (!latest) {
      return new NotFoundError("announcement_not_found")
    }

    const acknowledged = new Set(
      (await this.deps.acknowledgmentsRepository.list(props.id))
        .filter((item) => item.revision === props.revision)
        .map((item) => item.employee_id),
    )

    const recipients = announcementAcknowledgmentService.pendingRecipients(latest.snapshot, {
      revision: props.revision,
      today: props.today,
      acknowledged,
    })

    if (recipients instanceof ApplicationError) {
      return recipients
    }

    return this.deps.remindersRepository.save(
      {
        id: this.c.var.uuid(),
        announcement_id: props.id,
        revision: props.revision,
        reason: props.reason ?? null,
        recipients,
      },
      {
        key: props.key,
        today: props.today,
        title: latest.snapshot.title,
      },
    )
  }
}

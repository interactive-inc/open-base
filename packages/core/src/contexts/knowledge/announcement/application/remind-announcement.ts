import {
  reminderCommandSchema,
  type ReminderCommand,
} from "@open-base/core/knowledge/announcement/domain/announcement-command"
import { pendingRecipients } from "@open-base/core/knowledge/announcement/domain/announcement-acknowledgment"
import type { AnnouncementSnapshot } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"
import type { AnnouncementRecipient } from "@open-base/core/knowledge/announcement/domain/policies/select-announcement-recipients.policy"
import type { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import type { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import type { AnnouncementReminderRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-reminder.repository"

type Store = Readonly<{
  announcements: Pick<AnnouncementRepository, "latest">
  acknowledgments: Pick<AnnouncementAcknowledgmentRepository, "list">
  reminders: Pick<AnnouncementReminderRepository, "replay" | "save">
}>

export type ReminderPreparation = Readonly<{
  today: string
  /** 版の追記と同じバッチに並べる通知の文。 */
  notify: (
    announcement: AnnouncementSnapshot,
    reminderId: string,
    recipients: readonly AnnouncementRecipient[],
  ) => readonly D1PreparedStatement[]
}>

/**
 * 最新の本文の版をまだ確認していない対象者に知らせ、知らせた相手を記録する。同じ冪等キーの再送は記録済みの
 * 通知を返し、二度は送らない。
 */
export async function remindAnnouncement(
  store: Store,
  id: string,
  input: ReminderCommand,
  key: string,
  preparation: ReminderPreparation,
) {
  const command = reminderCommandSchema.parse(input)
  const prior = await store.reminders.replay(key)
  if (prior)
    return prior.announcement_id === id &&
      prior.revision === command.revision &&
      prior.reason === (command.reason ?? null)
      ? prior
      : "idempotency_key_reused"
  const latest = await store.announcements.latest(id)
  if (!latest) return "announcement_not_found"
  const acknowledged = new Set(
    (await store.acknowledgments.list(id))
      .filter((item) => item.revision === command.revision)
      .map((item) => item.employee_id),
  )
  const recipients = pendingRecipients(latest.snapshot, {
    revision: command.revision,
    today: preparation.today,
    acknowledged,
  })
  if (typeof recipients === "string") return recipients
  const reminderId = crypto.randomUUID()
  return store.reminders.save(
    {
      id: reminderId,
      announcement_id: id,
      revision: command.revision,
      reason: command.reason ?? null,
      recipients,
    },
    {
      key,
      today: preparation.today,
      notifications: preparation.notify(latest.snapshot, reminderId, recipients),
    },
  )
}

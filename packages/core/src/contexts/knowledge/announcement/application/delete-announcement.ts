import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import type { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"
import type { AnnouncementReminderRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-reminder.repository"

type Store = Readonly<{
  announcements: Pick<AnnouncementRepository, "delete">
  acknowledgments: Pick<AnnouncementAcknowledgmentRepository, "prepareDelete">
  reminders: Pick<AnnouncementReminderRepository, "prepareDelete">
}>

/**
 * 告知を全ての版ごと消す。告知は危険度の低い記録なので、下書きも掲載中も取り下げた告知も消せる。対象者の確認と未確認の
 * 人に知らせた記録も同じバッチで消す。読んだ最新の版を前提にし、間に版が足されていれば消さない。消したことは監査に残す。
 * 再送は無い告知として返す。
 */
export async function deleteAnnouncement(store: Store, input: CatalogDeletionCommand) {
  const command = catalogDeletionCommandSchema.parse(input)
  const result = await store.announcements.delete(command, [
    store.acknowledgments.prepareDelete(command.id),
    store.reminders.prepareDelete(command.id),
  ])
  if (result === "catalog_record_unavailable") return "announcement_not_found"
  if (typeof result === "string") return "announcement_revision_conflict"
  return result
}

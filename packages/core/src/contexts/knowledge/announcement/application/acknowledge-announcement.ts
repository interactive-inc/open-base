import {
  acknowledgmentCommandSchema,
  type AcknowledgmentCommand,
} from "@open-base/core/knowledge/announcement/domain/announcement-command"
import { acknowledgmentFailure } from "@open-base/core/knowledge/announcement/domain/announcement-acknowledgment"
import type { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"
import type { AnnouncementAcknowledgmentRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement-acknowledgment.repository"

type Store = Readonly<{
  announcements: Pick<AnnouncementRepository, "latest">
  acknowledgments: Pick<AnnouncementAcknowledgmentRepository, "load" | "save">
}>

/**
 * 対象者が掲載中の告知の本文の版を確認したことを記録する。同じ冪等キーの再送と、同じ版の二度目の確認は
 * 記録済みの確認を返す。
 */
export async function acknowledgeAnnouncement(
  store: Store,
  id: string,
  input: AcknowledgmentCommand,
  key: string,
  viewer: Readonly<{ employeeId: string; today: string }>,
) {
  const { revision } = acknowledgmentCommandSchema.parse(input)
  const target = { id, revision, employeeId: viewer.employeeId }
  const { replay, existing } = await store.acknowledgments.load({ ...target, key })
  if (replay)
    return replay.announcement_id === id &&
      replay.revision === revision &&
      replay.employee_id === viewer.employeeId
      ? replay
      : "idempotency_key_reused"
  if (existing) return existing
  const latest = await store.announcements.latest(id)
  const failure = acknowledgmentFailure(latest?.snapshot ?? null, {
    ...target,
    today: viewer.today,
  })
  if (failure) return failure
  return store.acknowledgments.save({ ...target, today: viewer.today }, key)
}

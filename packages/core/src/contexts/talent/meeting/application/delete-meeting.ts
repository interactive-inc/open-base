import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { MeetingRepository } from "@open-base/core/talent/meeting/infrastructure/repositories/meeting.repository"

/**
 * 面談を全ての版ごと消す。面談は危険度の低い記録なので、取り消した面談も、誤って作った面談も消せる。消せるのは作成した
 * 人だけで、相手と他の人には無い面談として扱う。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い面談として返す。
 */
export async function deleteMeeting(
  repository: Pick<MeetingRepository, "delete">,
  input: CatalogDeletionCommand,
) {
  const result = await repository.delete(catalogDeletionCommandSchema.parse(input))
  if (result === "catalog_record_unavailable") return "meeting_unavailable"
  if (typeof result === "string") return "stale_meeting_revision"
  return result
}

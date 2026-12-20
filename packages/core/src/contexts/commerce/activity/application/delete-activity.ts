import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"

/**
 * 営業活動を全ての版ごと消す。活動は危険度の低い記録なので、取り消した活動も誤って記録した活動も消せる。他の記録から
 * 指されることは無い。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い活動として返す。
 */
export async function deleteActivity(
  repository: Pick<ActivityRepository, "delete">,
  input: CatalogDeletionCommand,
) {
  const result = await repository.delete(catalogDeletionCommandSchema.parse(input))
  if (result === "catalog_record_unavailable") return "activity_not_found"
  if (typeof result === "string") return "activity_revision_conflict"
  return result
}

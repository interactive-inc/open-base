import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { TargetSnapshotRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-snapshot.repository"

/**
 * 見込みの写しを消す。写しは一度だけ記録するので版は一つで、`expected_revision` は 1 になる。消せるのは写した目標の
 * 最新の版の登録した人か今の責任者で、他の人の写しは無い写しとして扱う。消したことは監査に残す。再送は無い写しとして
 * 返す。
 */
export async function deleteTargetSnapshot(
  repository: Pick<TargetSnapshotRepository, "delete">,
  input: CatalogDeletionCommand,
  employeeId: string,
) {
  const result = await repository.delete(catalogDeletionCommandSchema.parse(input), employeeId)
  if (result === "catalog_record_unavailable") return "target_snapshot_unavailable"
  if (typeof result === "string") return "target_snapshot_revision_conflict"
  return result
}

import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { TargetProbabilityRepository } from "@open-base/core/commerce/target/infrastructure/repositories/target-probability.repository"

/**
 * 期間の確度を全ての版ごと消す。消した期間には確度を定義し直せる。見込みの写しが計算に使った確度は消さず、写しを先に
 * 消すまで断る。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い確度として返す。
 */
export async function deleteTargetProbability(
  repository: Pick<TargetProbabilityRepository, "delete">,
  input: CatalogDeletionCommand,
) {
  const result = await repository.delete(catalogDeletionCommandSchema.parse(input))
  if (result === "catalog_record_unavailable") return "target_probability_unavailable"
  if (result === "catalog_revision_conflict") return "target_probability_revision_conflict"
  if (typeof result === "string") return "target_probability_referenced"
  return result
}

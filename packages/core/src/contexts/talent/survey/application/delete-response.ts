import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { ResponseRepository } from "@open-base/core/talent/survey/infrastructure/repositories/response.repository"

/**
 * 回答を全ての版ごと消す。回答は危険度の低い記録なので、撤回した回答も、締切の後の回答も消せる。消せるのは回答した本人
 * だけで、調査を作成した人と他の人には無い回答として扱う。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い
 * 回答として返す。
 */
export async function deleteResponse(
  repository: Pick<ResponseRepository, "delete">,
  input: CatalogDeletionCommand,
) {
  const result = await repository.delete(catalogDeletionCommandSchema.parse(input))
  if (result === "catalog_record_unavailable") return "response_unavailable"
  if (typeof result === "string") return "stale_response_revision"
  return result
}

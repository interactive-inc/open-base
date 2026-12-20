import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { DevelopmentRepository } from "@open-base/core/talent/development/infrastructure/repositories/development.repository"

/**
 * 本人の技能、資格、研修の記録を全ての版ごと消す。育成の記録は危険度の低い記録なので、取り下げた記録も誤った記録も
 * 消せる。他の人の記録は無いものとして扱う。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い記録として返す。
 */
export async function deleteDevelopment(
  repository: Pick<DevelopmentRepository, "delete">,
  input: CatalogDeletionCommand,
) {
  const result = await repository.delete(catalogDeletionCommandSchema.parse(input))
  if (result === "catalog_record_unavailable") return "development_unavailable"
  if (typeof result === "string") return "stale_development_revision"
  return result
}

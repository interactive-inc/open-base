import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"

/**
 * 割当を回収の版も含めて全ての版ごと消す。割当は危険度の低い記録なので、誤った割当も回収した割当も消せる。回収して
 * いない割当を消すと、その席は空く。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い割当として返す。
 */
export async function deleteLicenseAssignment(
  repository: Pick<LicenseAssignmentRepository, "delete">,
  input: CatalogDeletionCommand,
) {
  const result = await repository.delete(catalogDeletionCommandSchema.parse(input))
  if (result === "catalog_record_unavailable") return "license_assignment_unavailable"
  if (typeof result === "string") return "license_assignment_revision_conflict"
  return result
}

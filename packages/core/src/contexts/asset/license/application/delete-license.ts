import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"

/**
 * ソフトウェアの契約を全ての版ごと消す。契約の記録は危険度の低い記録なので、終了した契約も誤って登録した契約も消せる。
 * 割当のどれかの版が契約を指している間は消さず、割当を先に消す。読んだ最新の版を前提にし、消したことは監査に残す。
 * 再送は無い契約として返す。
 */
export async function deleteLicense(
  repository: Pick<LicenseRepository, "delete">,
  input: CatalogDeletionCommand,
) {
  const result = await repository.delete(catalogDeletionCommandSchema.parse(input))
  if (result === "catalog_record_unavailable") return "license_unavailable"
  if (result === "catalog_revision_conflict") return "license_revision_conflict"
  if (typeof result === "string") return "license_referenced"
  return result
}

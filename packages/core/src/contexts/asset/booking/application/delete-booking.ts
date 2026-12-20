import {
  catalogDeletionCommandSchema,
  type CatalogDeletionCommand,
} from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"

/**
 * 本人の予約を全ての版ごと消す。予約は危険度の低い記録なので、取り消した予約も、始まった予約や終わった予約も消せる。
 * 他の人の予約は無いものとして扱う。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い予約として返す。
 */
export async function deleteBooking(
  repository: Pick<BookingRepository, "delete">,
  input: CatalogDeletionCommand,
  employeeId: string,
) {
  const result = await repository.delete(catalogDeletionCommandSchema.parse(input), employeeId)
  if (result === "catalog_record_unavailable") return "booking_unavailable"
  if (typeof result === "string") return "booking_revision_conflict"
  return result
}

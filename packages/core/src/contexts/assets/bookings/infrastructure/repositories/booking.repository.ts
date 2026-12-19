import {
  bookingSnapshotSchema,
  type BookingEntity,
  type BookingSnapshot,
} from "@/contexts/assets/bookings/domain/entities/booking.entity"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "booking_catalog_revisions", target: "booking" }
export class BookingRepository {
  constructor(private readonly context: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<BookingSnapshot>(
      this.context,
      { ...storage, predicate: "json_extract(snapshot_json,'$.facility_id')=?2" },
      query,
    )
  }
  async load(id: string, key: string) {
    const { db, guards, accountId } = this.context
    const [replay, current] = await db.batch<{ snapshot_json: string; revision: number }>([
      db
        .prepare(
          "SELECT revision,snapshot_json FROM booking_catalog_revisions WHERE actor_account_id=? AND idempotency_key=?",
        )
        .bind(accountId, key),
      db
        .prepare(
          "SELECT revision,snapshot_json FROM booking_catalog_revisions WHERE record_id=? ORDER BY revision DESC LIMIT 1",
        )
        .bind(id),
      ...guards,
    ])
    const saved = replay?.results[0],
      original = current?.results[0]
    const parse = (row: { snapshot_json: string }) =>
      bookingSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: saved ? { snapshot: parse(saved), revision: saved.revision } : null,
      original: original ? parse(original) : null,
    }
  }
  save(booking: BookingEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.context, storage, {
      command: booking.snapshot,
      key,
      references,
    })
  }
}

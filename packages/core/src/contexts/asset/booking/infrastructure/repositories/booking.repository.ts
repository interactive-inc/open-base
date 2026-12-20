import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { sql } from "drizzle-orm"
import { bookingCatalogRevisions } from "@open-base/core/database/schema/asset/booking/bookings"
import {
  bookingSnapshotSchema,
  type BookingEntity,
  type BookingSnapshot,
} from "@open-base/core/asset/booking/domain/entities/booking.entity"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: bookingCatalogRevisions, target: "booking" }
export class BookingRepository {
  constructor(private readonly context: CatalogStorageContext) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<BookingSnapshot>(
      this.context,
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.facility_id')=${search}`,
      },
      query,
    )
  }
  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.context, bookingCatalogRevisions, {
      id: id,
      key,
      compare: "latest",
    })
    const parse = (row: { snapshot_json: string }) =>
      bookingSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      original: current ? parse(current) : null,
    }
  }
  save(booking: BookingEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.context, storage, {
      command: booking.snapshot,
      key,
      references,
    })
  }
  /** 本人の予約を全ての版ごと消し、消したことを同じバッチで監査に残す。他の人の予約は無いものとして扱う。 */
  delete(command: CatalogDeletionCommand, employeeId: string) {
    return deleteCatalogRecord(this.context, storage, {
      ...command,
      owner: sql`json_extract(${bookingCatalogRevisions.snapshotJson},'$.reserved_by')=${employeeId}`,
    })
  }
}

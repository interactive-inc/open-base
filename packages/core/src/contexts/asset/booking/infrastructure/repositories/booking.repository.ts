import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { bookingCatalogRevisions } from "@open-base/core/database/schema/asset/booking/bookings"
import {
  bookingSnapshotSchema,
  type BookingEntity,
  type BookingSnapshot,
} from "@open-base/core/asset/booking/domain/entities/booking.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: bookingCatalogRevisions, target: "booking" }
export class BookingRepository {
  static revisionOf(entity: BookingEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      facility_id: entity.facilityId,
      starts_at: entity.startsAt,
      ends_at: entity.endsAt,
      status: entity.status,
      reserved_by: entity.reservedBy,
      ...(entity.reason === undefined ? {} : { reason: entity.reason }),
    }
  }

  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<BookingSnapshot>(
      {
        ...storage,
        predicate: (search) => sql`json_extract(snapshot_json,'$.facility_id')=${search}`,
      },
      query,
    )
  }
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(bookingCatalogRevisions, {
      id: id,
      key,
      compare: "latest",
    })
    const replay = loaded.replay
    const current = loaded.current
    const parse = (row: { snapshot_json: string }) =>
      bookingSnapshotSchema.parse(JSON.parse(row.snapshot_json))
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      original: current ? parse(current) : null,
    }
  }
  save(booking: BookingEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: BookingRepository.revisionOf(booking),
      key,
      references,
    })
  }
  /** 本人の予約を全ての版ごと消し、消したことを同じバッチで監査に残す。他の人の予約は無いものとして扱う。 */
  delete(command: RevisionToDelete, employeeId: string) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${bookingCatalogRevisions.snapshotJson},'$.reserved_by')=${employeeId}`,
    })
  }
}

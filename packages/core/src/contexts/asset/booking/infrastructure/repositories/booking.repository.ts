import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { bookingCatalogRevisions } from "@open-base/core/database/schema/asset/booking"
import { z } from "zod"
import { BookingEntity } from "@open-base/core/asset/booking/domain/entities/booking.entity"
import { BookingChangeValue } from "@open-base/core/asset/booking/domain/values/booking-change.value"
import { omitKeys } from "@open-base/core/lib/utils"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: bookingCatalogRevisions, target: null }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  facility_id: z.string(),
  starts_at: z.string(),
  ends_at: z.string(),
  status: z.enum(["reserved", "cancelled"]),
  reserved_by: z.string().regex(/^\S{1,128}$/),
  reason: z.string().optional(),
})

export class BookingRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  save(booking: BookingEntity, key: string, guard?: D1PreparedStatement) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(booking),
      key,
      references: guard ? [guard] : [],
    })
  }

  /** 予約を全ての版ごと消す。誰の予約でも消せる。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }

  private toRow(booking: BookingEntity): z.infer<typeof rowSchema> {
    return {
      id: booking.id,
      expected_revision: booking.version.expected_revision,
      facility_id: booking.version.facility_id,
      starts_at: booking.version.starts_at,
      ends_at: booking.version.ends_at,
      status: booking.version.status,
      reserved_by: booking.reservedBy,
      reason: booking.version.reason,
    }
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))

    return new BookingEntity({
      version: new BookingChangeValue(omitKeys(row, ["reserved_by"])),
      reservedBy: row.reserved_by,
    })
  }
}

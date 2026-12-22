import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { shiftCatalogRevisions } from "@open-base/core/database/schema/attendance/shift/shifts"
import {
  shiftSnapshotSchema,
  type ShiftSnapshot,
  type ShiftEntity,
} from "@open-base/core/attendance/shift/domain/entities/shift.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: shiftCatalogRevisions, target: "shift" }
export class ShiftRepository {
  static revisionOf(entity: ShiftEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      employee_id: entity.employeeId,
      business_date: entity.businessDate,
      time_zone: entity.timeZone,
      approval_payload: entity.approvalPayload,
      command: {
        id: entity.id,
        expected_revision: entity.expectedRevision,
        reason: entity.reason,
        action: entity.action,
        ...(entity.applicationNumber === undefined
          ? {}
          : { application_number: entity.applicationNumber }),
        ...(entity.correction === undefined ? {} : { correction: entity.correction }),
      },
      starts_at: entity.startsAt,
      ends_at: entity.endsAt,
      status: entity.status,
      breaks: entity.breaks,
      worked_ms: entity.workedMs,
      pending: entity.pending,
    }
  }

  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<ShiftSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.business_date')=${search}`,
        scope: sql`json_extract(snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId}`,
      },
      query,
    )
  }
  load(id: string, key: string) {
    return this.c.var.revisions.loadEmployee(
      storage.table,
      this.c.var.revisions.employeeId,
      id,
      key,
      (value) => shiftSnapshotSchema.parse(value),
    )
  }
  save(entity: ShiftEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.action === "apply" && references.length !== 1) {
      throw new Error("missing_approval_guard")
    }

    if (entity.employeeId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_employee")
    }

    return this.c.var.revisions.save(storage, {
      command: ShiftRepository.revisionOf(entity),
      key,
      references,
    })
  }
}

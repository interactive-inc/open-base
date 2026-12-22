import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { leaveCatalogRevisions } from "@open-base/core/database/schema/attendance/leave/leave"
import {
  leaveSnapshotSchema,
  type LeaveSnapshot,
  type LeaveEntity,
} from "@open-base/core/attendance/leave/domain/entities/leave.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: leaveCatalogRevisions, target: "leave" }
export class LeaveRepository {
  static revisionOf(entity: LeaveEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      employee_id: entity.employeeId,
      business_date: entity.businessDate,
      time_zone: entity.timeZone,
      command: {
        id: entity.id,
        expected_revision: entity.expectedRevision,
        reason: entity.reason,
        action: entity.action,
        starts_at: entity.startsAt,
        ends_at: entity.endsAt,
        category: entity.category,
        ...(entity.reference === undefined ? {} : { reference: entity.reference }),
      },
      starts_at: entity.startsAt,
      ends_at: entity.endsAt,
      status: entity.status,
    }
  }

  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<LeaveSnapshot>(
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
      (value) => leaveSnapshotSchema.parse(value),
    )
  }
  save(entity: LeaveEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.employeeId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_employee")
    }

    return this.c.var.revisions.save(storage, {
      command: LeaveRepository.revisionOf(entity),
      key,
      references,
    })
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { scheduleCatalogRevisions } from "@open-base/core/database/schema/attendance/schedule/schedules"
import {
  scheduleSnapshotSchema,
  type ScheduleSnapshot,
  type ScheduleEntity,
} from "@open-base/core/attendance/schedule/domain/entities/schedule.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: scheduleCatalogRevisions, target: "schedule" }
export class ScheduleRepository {
  static revisionOf(entity: ScheduleEntity) {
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
        starts_at: entity.startsAt,
        ends_at: entity.endsAt,
        ...(entity.applicationNumber === undefined
          ? {}
          : { application_number: entity.applicationNumber }),
      },
      starts_at: entity.startsAt,
      ends_at: entity.endsAt,
      status: entity.status,
    }
  }

  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<ScheduleSnapshot>(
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
      (value) => scheduleSnapshotSchema.parse(value),
    )
  }
  save(entity: ScheduleEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.action === "apply" && references.length !== 1) {
      throw new Error("missing_approval_guard")
    }

    if (entity.employeeId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_employee")
    }

    return this.c.var.revisions.save(storage, {
      command: ScheduleRepository.revisionOf(entity),
      key,
      references,
    })
  }
}

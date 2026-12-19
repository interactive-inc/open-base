import {
  scheduleSnapshotSchema,
  type ScheduleSnapshot,
  type ScheduleEntity,
} from "@/contexts/attendance/schedules/domain/entities/schedule.entity"
import { loadEmployeeRevision } from "@/lib/d1/load-employee-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "schedule_catalog_revisions", target: "schedule" }
export class ScheduleRepository {
  constructor(
    private readonly context: CatalogStorageContext,
    private readonly employeeId: string,
  ) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<ScheduleSnapshot>(
      this.context,
      {
        ...storage,
        predicate:
          "json_extract(snapshot_json,'$.status')=?2 OR json_extract(snapshot_json,'$.business_date')=?2",
        scope: {
          predicate: "json_extract(snapshot_json,'$.employee_id')=?6",
          values: [this.employeeId],
        },
      },
      query,
    )
  }
  load(id: string, key: string) {
    return loadEmployeeRevision(this.context, storage.table, this.employeeId, id, key, (value) =>
      scheduleSnapshotSchema.parse(value),
    )
  }
  save(entity: ScheduleEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.snapshot.command.action === "apply" && references.length !== 1)
      throw new Error("missing_approval_guard")
    if (entity.snapshot.employee_id !== this.employeeId) throw new Error("invalid_employee")
    return saveCatalogRevision(this.context, storage, { command: entity.snapshot, key, references })
  }
}

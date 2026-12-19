import {
  leaveSnapshotSchema,
  type LeaveSnapshot,
  type LeaveEntity,
} from "@/contexts/attendance/leave/domain/entities/leave.entity"
import { loadEmployeeRevision } from "@/lib/d1/load-employee-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "leave_catalog_revisions", target: "leave" }
export class LeaveRepository {
  constructor(
    private readonly context: CatalogStorageContext,
    private readonly employeeId: string,
  ) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<LeaveSnapshot>(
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
      leaveSnapshotSchema.parse(value),
    )
  }
  save(entity: LeaveEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.snapshot.employee_id !== this.employeeId) throw new Error("invalid_employee")
    return saveCatalogRevision(this.context, storage, { command: entity.snapshot, key, references })
  }
}

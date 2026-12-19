import { sql } from "drizzle-orm"
import { shiftCatalogRevisions } from "@open-base/core/database/schema/attendance/shift/shifts"
import {
  shiftSnapshotSchema,
  type ShiftSnapshot,
  type ShiftEntity,
} from "@open-base/core/attendance/shift/domain/entities/shift.entity"
import { loadEmployeeRevision } from "@open-base/core/lib/d1/load-employee-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: shiftCatalogRevisions, target: "shift" }
export class ShiftRepository {
  constructor(
    private readonly context: CatalogStorageContext,
    private readonly employeeId: string,
  ) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<ShiftSnapshot>(
      this.context,
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.business_date')=${search}`,
        scope: sql`json_extract(snapshot_json,'$.employee_id')=${this.employeeId}`,
      },
      query,
    )
  }
  load(id: string, key: string) {
    return loadEmployeeRevision(this.context, storage.table, this.employeeId, id, key, (value) =>
      shiftSnapshotSchema.parse(value),
    )
  }
  save(entity: ShiftEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.snapshot.command.action === "apply" && references.length !== 1)
      throw new Error("missing_approval_guard")
    if (entity.snapshot.employee_id !== this.employeeId) throw new Error("invalid_employee")
    return saveCatalogRevision(this.context, storage, { command: entity.snapshot, key, references })
  }
}

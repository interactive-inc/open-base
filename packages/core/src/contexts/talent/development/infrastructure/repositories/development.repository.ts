import { sql } from "drizzle-orm"
import { developmentCatalogRevisions } from "@open-base/core/database/schema/talent/development/development"
import {
  developmentSnapshotSchema,
  type DevelopmentSnapshot,
  type DevelopmentEntity,
} from "@open-base/core/talent/development/domain/entities/development.entity"
import { loadEmployeeRevision } from "@open-base/core/lib/d1/load-employee-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: developmentCatalogRevisions, target: "development" }
export class DevelopmentRepository {
  constructor(
    private readonly context: CatalogStorageContext,
    private readonly employeeId: string,
  ) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<DevelopmentSnapshot>(
      this.context,
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.kind')=${search}`,
        scope: sql`json_extract(snapshot_json,'$.employee_id')=${this.employeeId}`,
      },
      query,
    )
  }
  load(id: string, key: string) {
    return loadEmployeeRevision(this.context, storage.table, this.employeeId, id, key, (value) =>
      developmentSnapshotSchema.parse(value),
    )
  }
  save(entity: DevelopmentEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.snapshot.employee_id !== this.employeeId) throw new Error("invalid_employee")
    return saveCatalogRevision(this.context, storage, { command: entity.snapshot, key, references })
  }
  /** 本人の育成の記録を全ての版ごと消し、消したことを同じバッチで監査に残す。他の人の記録は無いものとして扱う。 */
  delete(command: CatalogDeletionCommand) {
    return deleteCatalogRecord(this.context, storage, {
      ...command,
      owner: sql`json_extract(${storage.table.snapshotJson},'$.employee_id')=${this.employeeId}`,
    })
  }
}

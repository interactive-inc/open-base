import {
  developmentSnapshotSchema,
  type DevelopmentSnapshot,
  type DevelopmentEntity,
} from "@/contexts/people/development/domain/entities/development.entity"
import { loadEmployeeRevision } from "@/lib/d1/load-employee-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "development_catalog_revisions", target: "development" }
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
        predicate:
          "json_extract(snapshot_json,'$.status')=?2 OR json_extract(snapshot_json,'$.kind')=?2",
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
      developmentSnapshotSchema.parse(value),
    )
  }
  save(entity: DevelopmentEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.snapshot.employee_id !== this.employeeId) throw new Error("invalid_employee")
    return saveCatalogRevision(this.context, storage, { command: entity.snapshot, key, references })
  }
}

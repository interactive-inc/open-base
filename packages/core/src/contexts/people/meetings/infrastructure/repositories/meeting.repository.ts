import {
  meetingSnapshotSchema,
  type MeetingSnapshot,
  type MeetingEntity,
} from "@/contexts/people/meetings/domain/entities/meeting.entity"
import { loadEmployeeRevision } from "@/lib/d1/load-employee-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "meeting_catalog_revisions", target: "meeting" }
export class MeetingRepository {
  constructor(
    private readonly context: CatalogStorageContext,
    private readonly employeeId: string,
  ) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<MeetingSnapshot>(
      this.context,
      {
        ...storage,
        predicate:
          "json_extract(snapshot_json,'$.status')=?2 OR json_extract(snapshot_json,'$.survey_id')=?2",
        scope: {
          predicate:
            "(json_extract(snapshot_json,'$.employee_id')=?6 OR json_extract(snapshot_json,'$.partner_id')=?6)",
          values: [this.employeeId],
        },
      },
      query,
    )
  }
  load(id: string, key: string) {
    return loadEmployeeRevision(this.context, storage.table, this.employeeId, id, key, (value) =>
      meetingSnapshotSchema.parse(value),
    )
  }
  save(entity: MeetingEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.snapshot.employee_id !== this.employeeId) throw new Error("invalid_employee")
    return saveCatalogRevision(this.context, storage, { command: entity.snapshot, key, references })
  }
}

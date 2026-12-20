import { sql } from "drizzle-orm"
import { meetingCatalogRevisions } from "@open-base/core/database/schema/talent/meeting/meetings"
import {
  meetingSnapshotSchema,
  type MeetingSnapshot,
  type MeetingEntity,
} from "@open-base/core/talent/meeting/domain/entities/meeting.entity"
import { loadEmployeeRevision } from "@open-base/core/lib/d1/load-employee-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: meetingCatalogRevisions, target: "meeting" }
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
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.survey_id')=${search}`,
        scope: sql`(json_extract(snapshot_json,'$.employee_id')=${this.employeeId} OR json_extract(snapshot_json,'$.partner_id')=${this.employeeId})`,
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
  /** 作成した人の面談を全ての版ごと消し、消したことを同じバッチで監査に残す。相手と他の人の面談は無いものとして扱う。 */
  delete(command: CatalogDeletionCommand) {
    return deleteCatalogRecord(this.context, storage, {
      ...command,
      owner: sql`json_extract(${meetingCatalogRevisions.snapshotJson},'$.employee_id')=${this.employeeId}`,
    })
  }
}

import { sql } from "drizzle-orm"
import { surveyCatalogRevisions } from "@open-base/core/database/schema/talent/survey/surveys"
import { surveyResponseCatalogRevisions } from "@open-base/core/database/schema/talent/survey/responses"
import {
  surveySnapshotSchema,
  type SurveySnapshot,
  type SurveyEntity,
} from "@open-base/core/talent/survey/domain/entities/survey.entity"
import { loadEmployeeRevision } from "@open-base/core/lib/d1/load-employee-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: surveyCatalogRevisions, target: "survey" }
export class SurveyRepository {
  constructor(
    private readonly context: CatalogStorageContext,
    private readonly employeeId: string,
  ) {}
  async list(query: CatalogQuery) {
    const rows = await readCatalogRevisions<SurveySnapshot>(
      this.context,
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.survey_id')=${search}`,
        scope: sql`(json_extract(snapshot_json,'$.employee_id')=${this.employeeId} OR (json_extract(snapshot_json,'$.status') IN ('open','closed') AND EXISTS(SELECT 1 FROM json_each(snapshot_json,'$.command.participants') p WHERE p.value=${this.employeeId}) AND NOT EXISTS(SELECT 1 FROM ${surveyCatalogRevisions} cancelled WHERE cancelled.record_id=current.record_id AND json_extract(cancelled.snapshot_json,'$.status')='cancelled')))`,
      },
      query,
    )
    return rows.map((row) => {
      if (row.employee_id === this.employeeId) return row
      const { participants: _participants, ...command } = row.command
      return { ...row, command }
    })
  }
  load(id: string, key: string) {
    return loadEmployeeRevision(this.context, storage.table, this.employeeId, id, key, (value) =>
      surveySnapshotSchema.parse(value),
    )
  }
  save(entity: SurveyEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.snapshot.employee_id !== this.employeeId) throw new Error("invalid_employee")
    return saveCatalogRevision(this.context, storage, { command: entity.snapshot, key, references })
  }
  /**
   * 作成した人の調査を全ての版ごと消し、消したことを同じバッチで監査に残す。調査に寄せられた回答は、その調査にしか意味を
   * 持たないので同じバッチで一緒に消す。他の人の調査は無いものとして扱う。
   */
  delete(command: CatalogDeletionCommand) {
    const responses = surveyResponseCatalogRevisions
    return deleteCatalogRecord(this.context, storage, {
      ...command,
      owner: sql`json_extract(${surveyCatalogRevisions.snapshotJson},'$.employee_id')=${this.employeeId}`,
      dependents: [
        toD1Statement(
          this.context.db,
          sql`DELETE FROM ${responses} WHERE json_extract(${responses.snapshotJson},'$.survey_id')=${command.id}`,
        ),
      ],
    })
  }
}

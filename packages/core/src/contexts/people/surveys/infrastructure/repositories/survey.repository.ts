import {
  surveySnapshotSchema,
  type SurveySnapshot,
  type SurveyEntity,
} from "@/contexts/people/surveys/domain/entities/survey.entity"
import { loadEmployeeRevision } from "@/lib/d1/load-employee-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "survey_catalog_revisions", target: "survey" }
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
        predicate:
          "json_extract(snapshot_json,'$.status')=?2 OR json_extract(snapshot_json,'$.survey_id')=?2",
        scope: {
          predicate:
            "(json_extract(snapshot_json,'$.employee_id')=?6 OR (json_extract(snapshot_json,'$.status') IN ('open','closed') AND EXISTS(SELECT 1 FROM json_each(snapshot_json,'$.command.participants') p WHERE p.value=?6) AND NOT EXISTS(SELECT 1 FROM survey_catalog_revisions cancelled WHERE cancelled.record_id=current.record_id AND json_extract(cancelled.snapshot_json,'$.status')='cancelled')))",
          values: [this.employeeId],
        },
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
}

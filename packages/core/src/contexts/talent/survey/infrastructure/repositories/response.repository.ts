import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { surveyCatalogRevisions } from "@open-base/core/database/schema/talent/survey/surveys"
import { surveyResponseCatalogRevisions } from "@open-base/core/database/schema/talent/survey/responses"
import {
  responseSnapshotSchema,
  type ResponseSnapshot,
  type ResponseEntity,
} from "@open-base/core/talent/survey/domain/entities/response.entity"
import { loadEmployeeRevision } from "@open-base/core/lib/d1/load-employee-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import { deleteCatalogRecord } from "@open-base/core/lib/d1/delete-catalog-record"
import type { CatalogDeletionCommand } from "@open-base/core/lib/validation/catalog-deletion.schema"
import type { CatalogStorageContext, CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: surveyResponseCatalogRevisions, target: "response" }
export class ResponseRepository {
  constructor(
    private readonly context: CatalogStorageContext,
    private readonly employeeId: string,
  ) {}
  list(query: CatalogQuery) {
    return readCatalogRevisions<ResponseSnapshot>(
      this.context,
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.survey_id')=${search}`,
        scope: sql`(json_extract(snapshot_json,'$.employee_id')=${this.employeeId} OR (json_extract(snapshot_json,'$.status')='submitted' AND current.revision=(SELECT max(revision) FROM ${surveyResponseCatalogRevisions} r WHERE r.record_id=current.record_id) AND EXISTS(SELECT 1 FROM ${surveyCatalogRevisions} form WHERE form.record_id=json_extract(current.snapshot_json,'$.survey_id') AND form.revision=(SELECT max(revision) FROM ${surveyCatalogRevisions} x WHERE x.record_id=form.record_id) AND json_extract(form.snapshot_json,'$.employee_id')=${this.employeeId} AND json_extract(form.snapshot_json,'$.status') IN ('open','closed'))))`,
      },
      query,
    )
  }
  load(id: string, key: string) {
    return loadEmployeeRevision(this.context, storage.table, this.employeeId, id, key, (value) =>
      responseSnapshotSchema.parse(value),
    )
  }
  save(entity: ResponseEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.snapshot.employee_id !== this.employeeId) throw new Error("invalid_employee")
    const { command } = entity.snapshot
    const form = surveyCatalogRevisions
    const guard = toD1Statement(
      this.context.db,
      sql`SELECT CASE WHEN EXISTS(
      SELECT 1 FROM ${form} form WHERE form.record_id=${command.survey_id} AND form.revision=${command.survey_revision}
      AND form.revision=(SELECT max(revision) FROM ${form} x WHERE x.record_id=form.record_id)
      AND json_extract(form.snapshot_json,'$.status')='open' AND json_extract(form.snapshot_json,'$.command.deadline')>${this.context.now.toISOString()}
      AND json_array_length(form.snapshot_json,'$.command.questions')=${command.answers.length}
      AND EXISTS(SELECT 1 FROM json_each(form.snapshot_json,'$.command.participants') p WHERE p.value=${this.employeeId})
    ) THEN 1 ELSE json_extract('', '$') END AS ok`,
    )
    return saveCatalogRevision(this.context, storage, {
      command: entity.snapshot,
      key,
      references: command.action === "withdraw" ? references : [...references, guard],
    })
  }
  /** 回答した本人の回答を全ての版ごと消し、消したことを同じバッチで監査に残す。他の人の回答は無いものとして扱う。 */
  delete(command: CatalogDeletionCommand) {
    return deleteCatalogRecord(this.context, storage, {
      ...command,
      owner: sql`json_extract(${surveyResponseCatalogRevisions.snapshotJson},'$.employee_id')=${this.employeeId}`,
    })
  }
}

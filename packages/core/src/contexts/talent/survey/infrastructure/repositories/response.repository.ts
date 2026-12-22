import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { surveyCatalogRevisions } from "@open-base/core/database/schema/talent/survey/surveys"
import { surveyResponseCatalogRevisions } from "@open-base/core/database/schema/talent/survey/responses"
import {
  responseSnapshotSchema,
  type ResponseSnapshot,
  type ResponseEntity,
} from "@open-base/core/talent/survey/domain/entities/response.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: surveyResponseCatalogRevisions, target: "response" }
export class ResponseRepository {
  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<ResponseSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.survey_id')=${search}`,
        scope: sql`(json_extract(snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId} OR (json_extract(snapshot_json,'$.status')='submitted' AND current.revision=(SELECT max(revision) FROM ${surveyResponseCatalogRevisions} r WHERE r.record_id=current.record_id) AND EXISTS(SELECT 1 FROM ${surveyCatalogRevisions} form WHERE form.record_id=json_extract(current.snapshot_json,'$.survey_id') AND form.revision=(SELECT max(revision) FROM ${surveyCatalogRevisions} x WHERE x.record_id=form.record_id) AND json_extract(form.snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId} AND json_extract(form.snapshot_json,'$.status') IN ('open','closed'))))`,
      },
      query,
    )
  }
  load(id: string, key: string) {
    return this.c.var.revisions.loadEmployee(
      storage.table,
      this.c.var.revisions.employeeId,
      id,
      key,
      (value) => responseSnapshotSchema.parse(value),
    )
  }
  save(entity: ResponseEntity, key: string, references: readonly D1PreparedStatement[]) {
    if (entity.employeeId !== this.c.var.revisions.employeeId) throw new Error("invalid_employee")
    const form = surveyCatalogRevisions
    const guard = toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS(
      SELECT 1 FROM ${form} form WHERE form.record_id=${entity.surveyId} AND form.revision=${entity.surveyRevision}
      AND form.revision=(SELECT max(revision) FROM ${form} x WHERE x.record_id=form.record_id)
      AND json_extract(form.snapshot_json,'$.status')='open' AND json_extract(form.snapshot_json,'$.command.deadline')>${this.c.var.revisions.access.now.toISOString()}
      AND json_array_length(form.snapshot_json,'$.command.questions')=${entity.answers.length}
      AND EXISTS(SELECT 1 FROM json_each(form.snapshot_json,'$.command.participants') p WHERE p.value=${this.c.var.revisions.employeeId})
    ) THEN 1 ELSE json_extract('', '$') END AS ok`,
    )
    const command = {
      id: entity.id,
      expected_revision: entity.baseRevision,
      employee_id: entity.employeeId,
      command: {
        id: entity.id,
        expected_revision: entity.baseRevision,
        survey_id: entity.surveyId,
        survey_revision: entity.surveyRevision,
        action: entity.action,
        answers: entity.answers,
        reason: entity.reason,
      },
      survey_id: entity.surveyId,
      status: entity.status,
    }
    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: entity.action === "withdraw" ? references : [...references, guard],
    })
  }
  /** 回答した本人の回答を全ての版ごと消し、消したことを同じバッチで監査に残す。他の人の回答は無いものとして扱う。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${surveyResponseCatalogRevisions.snapshotJson},'$.employee_id')=${this.c.var.revisions.employeeId}`,
    })
  }
}

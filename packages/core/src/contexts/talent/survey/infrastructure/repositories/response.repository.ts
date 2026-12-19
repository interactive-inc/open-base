import {
  responseSnapshotSchema,
  type ResponseSnapshot,
  type ResponseEntity,
} from "@/contexts/talent/survey/domain/entities/response.entity"
import { loadEmployeeRevision } from "@/lib/d1/load-employee-revision"
import { readCatalogRevisions } from "@/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@/lib/d1/save-catalog-revision"
import type { CatalogStorageContext, CatalogQuery } from "@/lib/d1/catalog-storage"

const storage = { table: "survey_response_catalog_revisions", target: "response" }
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
        predicate:
          "json_extract(snapshot_json,'$.status')=?2 OR json_extract(snapshot_json,'$.survey_id')=?2",
        scope: {
          predicate:
            "(json_extract(snapshot_json,'$.employee_id')=?6 OR (json_extract(snapshot_json,'$.status')='submitted' AND current.revision=(SELECT max(revision) FROM survey_response_catalog_revisions r WHERE r.record_id=current.record_id) AND EXISTS(SELECT 1 FROM survey_catalog_revisions form WHERE form.record_id=json_extract(current.snapshot_json,'$.survey_id') AND form.revision=(SELECT max(revision) FROM survey_catalog_revisions x WHERE x.record_id=form.record_id) AND json_extract(form.snapshot_json,'$.employee_id')=?6 AND json_extract(form.snapshot_json,'$.status') IN ('open','closed'))))",
          values: [this.employeeId],
        },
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
    const guard = this.context.db
      .prepare(`SELECT CASE WHEN EXISTS(
      SELECT 1 FROM survey_catalog_revisions form WHERE form.record_id=? AND form.revision=?
      AND form.revision=(SELECT max(revision) FROM survey_catalog_revisions x WHERE x.record_id=form.record_id)
      AND json_extract(form.snapshot_json,'$.status')='open' AND json_extract(form.snapshot_json,'$.command.deadline')>?
      AND json_array_length(form.snapshot_json,'$.command.questions')=?
      AND EXISTS(SELECT 1 FROM json_each(form.snapshot_json,'$.command.participants') p WHERE p.value=?)
    ) THEN 1 ELSE json_extract('', '$') END AS ok`)
      .bind(
        command.survey_id,
        command.survey_revision,
        this.context.now.toISOString(),
        command.answers.length,
        this.employeeId,
      )
    return saveCatalogRevision(this.context, storage, {
      command: entity.snapshot,
      key,
      references: command.action === "withdraw" ? references : [...references, guard],
    })
  }
}

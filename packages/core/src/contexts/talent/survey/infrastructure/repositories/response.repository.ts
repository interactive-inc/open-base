import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { surveyCatalogRevisions } from "@open-base/core/database/schema/talent/survey/surveys"
import { surveyResponseCatalogRevisions } from "@open-base/core/database/schema/talent/survey/responses"
import { ResponseChangeValue } from "@open-base/core/talent/survey/domain/values/response-change.value"
import { ResponseEntity } from "@open-base/core/talent/survey/domain/entities/response.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: surveyResponseCatalogRevisions, target: null }

/** 保存した版のJSONの形。`command` は受け取った変更で、ほかの項目は検索のために並べて置く。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  employee_id: z.string(),
  command: z.strictObject({
    id: z.string(),
    expected_revision: z.number(),
    reason: z.string().optional(),
    survey_id: z.string(),
    survey_revision: z.number(),
    action: z.enum(["submit", "amend", "withdraw"]),
    answers: z.array(z.string()),
  }),
  survey_id: z.string(),
  status: z.enum(["submitted", "withdrawn"]),
})

/** 調査への回答の版を保存する。 */
export class ResponseRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.survey_id')=${search}`,
        scope: sql`(json_extract(snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId} OR (json_extract(snapshot_json,'$.status')='submitted' AND current.revision=(SELECT max(revision) FROM ${surveyResponseCatalogRevisions} r WHERE r.record_id=current.record_id) AND EXISTS(SELECT 1 FROM ${surveyCatalogRevisions} form WHERE form.record_id=json_extract(current.snapshot_json,'$.survey_id') AND form.revision=(SELECT max(revision) FROM ${surveyCatalogRevisions} x WHERE x.record_id=form.record_id) AND json_extract(form.snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId} AND json_extract(form.snapshot_json,'$.status') IN ('open','closed'))))`,
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。他の人の記録は無いものとして扱う。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(storage.table, {
      id,
      key,
      compare: "latest",
      owner: sql`json_extract(${storage.table.snapshotJson}, '$.employee_id') = ${this.c.var.revisions.employeeId}`,
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  save(entity: ResponseEntity, key: string) {
    if (entity.employeeId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_employee")
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(entity), key })
  }

  /** 回答した本人の回答を全ての版ごと消す。他の人の回答は無いものとして扱う。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${surveyResponseCatalogRevisions.snapshotJson},'$.employee_id')=${this.c.var.revisions.employeeId}`,
    })
  }

  private toRow(entity: ResponseEntity): z.infer<typeof rowSchema> {
    return {
      id: entity.id,
      expected_revision: entity.version.expected_revision,
      employee_id: entity.employeeId,
      command: {
        id: entity.id,
        expected_revision: entity.version.expected_revision,
        survey_id: entity.version.survey_id,
        survey_revision: entity.version.survey_revision,
        action: entity.version.action,
        answers: entity.version.answers,
        reason: entity.version.reason,
      },
      survey_id: entity.version.survey_id,
      status: entity.status,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    const stored = rowSchema.parse(JSON.parse(row.snapshot_json))

    const entity = new ResponseEntity({
      version: new ResponseChangeValue(stored.command),
      employeeId: stored.employee_id,
    })

    if (
      stored.id !== entity.id ||
      stored.expected_revision !== entity.version.expected_revision ||
      stored.survey_id !== entity.version.survey_id ||
      stored.status !== entity.status
    ) {
      throw new Error("inconsistent response")
    }

    return entity
  }
}

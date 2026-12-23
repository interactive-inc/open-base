import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { surveyCatalogRevisions } from "@open-base/core/database/schema/talent/survey/surveys"
import { surveyResponseCatalogRevisions } from "@open-base/core/database/schema/talent/survey/responses"
import type { ResponseEntity } from "@open-base/core/talent/survey/domain/entities/response.entity"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: surveyResponseCatalogRevisions, target: null }

/** 版に残した依頼。 */
const commandSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    reason: z.string().trim().min(1).max(500).optional(),
    survey_id: z.uuid().lowercase(),
    survey_revision: z.number().int().positive(),
    action: z.enum(["submit", "amend", "withdraw"]),
    answers: z.array(z.string().trim().min(1).max(1200)).max(20),
  })
  .refine((c) => (c.action === "withdraw") === (c.answers.length === 0))

/** 保存した一つの版。 */
const recordSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().nonnegative(),
  employee_id: z.uuid(),
  command: commandSchema,
  survey_id: z.uuid(),
  status: z.enum(["submitted", "withdrawn"]),
})

type ResponseRecord = z.infer<typeof recordSchema>

export class ResponseRepository {
  constructor(private readonly c: Context) {}
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<ResponseRecord>(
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
      (value) => recordSchema.parse(value),
    )
  }
  save(entity: ResponseEntity, key: string) {
    if (entity.employeeId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_employee")
    }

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

    return this.c.var.revisions.save(storage, { command, key })
  }
  /** 回答した本人の回答を全ての版ごと消す。他の人の回答は無いものとして扱う。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${surveyResponseCatalogRevisions.snapshotJson},'$.employee_id')=${this.c.var.revisions.employeeId}`,
    })
  }
}

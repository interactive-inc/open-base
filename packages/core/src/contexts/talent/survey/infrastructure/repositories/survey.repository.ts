import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { surveyCatalogRevisions } from "@open-base/core/database/schema/talent/survey/surveys"
import { surveyResponseCatalogRevisions } from "@open-base/core/database/schema/talent/survey/responses"
import {
  surveySnapshotSchema,
  type SurveySnapshot,
  type SurveyEntity,
} from "@open-base/core/talent/survey/domain/entities/survey.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: surveyCatalogRevisions, target: null }
export class SurveyRepository {
  constructor(private readonly c: Context) {}
  async list(query: CatalogQuery) {
    const rows = await this.c.var.revisions.read<SurveySnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(snapshot_json,'$.status')=${search} OR json_extract(snapshot_json,'$.survey_id')=${search}`,
        scope: sql`(json_extract(snapshot_json,'$.employee_id')=${this.c.var.revisions.employeeId} OR (json_extract(snapshot_json,'$.status') IN ('open','closed') AND EXISTS(SELECT 1 FROM json_each(snapshot_json,'$.command.participants') p WHERE p.value=${this.c.var.revisions.employeeId}) AND NOT EXISTS(SELECT 1 FROM ${surveyCatalogRevisions} cancelled WHERE cancelled.record_id=current.record_id AND json_extract(cancelled.snapshot_json,'$.status')='cancelled')))`,
      },
      query,
    )

    return rows.map((row) => {
      if (row.employee_id === this.c.var.revisions.employeeId) {
        return row
      }

      const command = omitKeys(row.command, ["participants"])

      return { ...row, command }
    })
  }
  load(id: string, key: string) {
    return this.c.var.revisions.loadEmployee(
      storage.table,
      this.c.var.revisions.employeeId,
      id,
      key,
      (value) => surveySnapshotSchema.parse(value),
    )
  }
  /** 最新の版。誰の調査でも読むので、呼び出し側が読める人かを確かめる。 */
  async latest(id: string) {
    const table = surveyCatalogRevisions

    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision, snapshot_json FROM ${table} WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row
      ? {
          revision: row.revision,
          snapshot: surveySnapshotSchema.parse(JSON.parse(row.snapshot_json)),
        }
      : null
  }
  save(entity: SurveyEntity, key: string) {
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
        name: entity.name,
        action: entity.action,
        questions: entity.questions,
        participants: entity.participants,
        deadline: entity.deadline,
        reason: entity.reason,
      },
      name: entity.name,
      status: entity.status,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
    })
  }
  /**
   * 作成した人の調査を全ての版ごと消す。調査に寄せられた回答は、その調査にしか意味を
   * 持たないので同じバッチで一緒に消す。他の人の調査は無いものとして扱う。
   */
  delete(command: RevisionToDelete) {
    const responses = surveyResponseCatalogRevisions

    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: sql`json_extract(${surveyCatalogRevisions.snapshotJson},'$.employee_id')=${this.c.var.revisions.employeeId}`,
      dependents: [
        toD1Statement(
          this.c.env.DB,
          sql`DELETE FROM ${responses} WHERE json_extract(${responses.snapshotJson},'$.survey_id')=${command.id}`,
        ),
      ],
    })
  }
}

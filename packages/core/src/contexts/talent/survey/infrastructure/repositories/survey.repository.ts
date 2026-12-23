import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { surveyCatalogRevisions } from "@open-base/core/database/schema/talent/survey/surveys"
import { surveyResponseCatalogRevisions } from "@open-base/core/database/schema/talent/survey/responses"
import { SurveyChangeValue } from "@open-base/core/talent/survey/domain/values/survey-change.value"
import { SurveyEntity } from "@open-base/core/talent/survey/domain/entities/survey.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: surveyCatalogRevisions, target: null }

/** 保存した版のJSONの形。`command` は受け取った変更で、ほかの項目は検索のために並べて置く。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  employee_id: z.string(),
  command: z.strictObject({
    id: z.string(),
    expected_revision: z.number(),
    reason: z.string().optional(),
    name: z.string(),
    action: z.enum(["draft", "open", "close", "cancel"]),
    questions: z.array(z.string()),
    participants: z.array(z.string()),
    deadline: z.string(),
  }),
  name: z.string(),
  status: z.enum(["draft", "open", "closed", "cancelled"]),
})

/** 調査の版を保存する。 */
export class SurveyRepository {
  constructor(private readonly c: Context) {}

  async list(query: CatalogQuery) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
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

  /** 最新の版。誰の調査でも読むので、呼び出し側が読める人かを確かめる。 */
  async latest(id: string) {
    const table = surveyCatalogRevisions

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM ${table} WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  save(entity: SurveyEntity, key: string) {
    if (entity.employeeId !== this.c.var.revisions.employeeId) {
      throw new Error("invalid_employee")
    }

    return this.c.var.revisions.save(storage, { command: this.toRow(entity), key })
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

  private toRow(entity: SurveyEntity): z.infer<typeof rowSchema> {
    return {
      id: entity.id,
      expected_revision: entity.version.expected_revision,
      employee_id: entity.employeeId,
      command: {
        id: entity.id,
        expected_revision: entity.version.expected_revision,
        name: entity.version.name,
        action: entity.version.action,
        questions: entity.version.questions,
        participants: entity.version.participants,
        deadline: entity.version.deadline,
        reason: entity.version.reason,
      },
      name: entity.version.name,
      status: entity.status,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    const stored = rowSchema.parse(JSON.parse(row.snapshot_json))

    const entity = new SurveyEntity({
      version: new SurveyChangeValue(stored.command),
      employeeId: stored.employee_id,
    })

    if (
      stored.id !== entity.id ||
      stored.expected_revision !== entity.version.expected_revision ||
      stored.name !== entity.version.name ||
      stored.status !== entity.status
    ) {
      throw new Error("inconsistent survey")
    }

    return entity
  }
}

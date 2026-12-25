import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql, type SQL } from "drizzle-orm"
import { alias } from "drizzle-orm/sqlite-core"
import { screeningRevisions as screenings } from "@open-base/core/database/schema/external/screening"
import { ScreeningChangeValue } from "@open-base/core/external/screening/domain/values/screening-change.value"
import { ScreeningEntity } from "@open-base/core/external/screening/domain/entities/screening.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  subject: z.strictObject({ type: z.enum(["organization", "person"]), id: z.string() }),
  status: z.enum(["requested", "completed", "cancelled"]),
  result: z.enum(["clear", "concern"]).nullable(),
  checked_on: z.string().nullable(),
  valid_until: z.string().nullable(),
  method: z.string().nullable(),
  note: z.string().nullable(),
  reason: z.string(),
})

type Subject = z.infer<typeof rowSchema>["subject"]

const storage = { table: screenings, target: "screening" }

/** 一覧の文が版の表に付ける別名。 */
const current = alias(screenings, "current")

type ScreeningQuery = Omit<CatalogQuery, "search"> &
  Readonly<{
    organization_id?: string
    person_id?: string
    status?: z.infer<typeof rowSchema>["status"]
  }>

export class ScreeningRepository {
  constructor(private readonly c: Context) {}

  /** 確認の版を識別子の順に一覧する。相手と状態で絞り、読んだ識別子と版だけを監査に残す。 */
  list(query: ScreeningQuery) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: and(
          query.organization_id === undefined
            ? undefined
            : this.isAbout({ type: "organization", id: query.organization_id }),
          query.person_id === undefined
            ? undefined
            : this.isAbout({ type: "person", id: query.person_id }),
          query.status === undefined ? undefined : sql`${this.at("$.status")} = ${query.status}`,
        ),
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(screenings, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 同じ相手の、結果の付いていない別の依頼があるか。 */
  hasPending(screening: ScreeningChangeValue) {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${screenings} current
        WHERE ${this.isAbout(screening.subject)}
          AND current.record_id != ${screening.id}
          AND ${isLatestCatalogRevision(storage, current)}
          AND ${this.at("$.status")} = 'requested')`,
    )
  }

  /** 結果を一度でも付けたか。取り消した後も、前の版の結果を数える。 */
  hasResult(id: string) {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${screenings} current
        WHERE current.record_id = ${id} AND ${this.at("$.status")} = 'completed')`,
    )
  }

  save(screening: ScreeningEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(screening), key })
  }

  /** 記録を全ての版ごと消し、消したことを同じバッチで監査に残す。 */
  delete(target: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: target.id,
      expected_revision: target.expected_revision,
    })
  }

  /** 相手がその組織か人物か。 */
  private isAbout(subject: Subject) {
    return sql`${this.at("$.subject.id")} = ${subject.id} AND ${this.at("$.subject.type")} = ${subject.type}`
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private toRow(screening: ScreeningEntity): z.infer<typeof rowSchema> {
    return {
      id: screening.id,
      expected_revision: screening.version.expected_revision,
      subject: screening.version.subject,
      status: screening.version.status,
      result: screening.version.result,
      checked_on: screening.version.checked_on,
      valid_until: screening.version.valid_until,
      method: screening.version.method,
      note: screening.version.note,
      reason: screening.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new ScreeningEntity({
      version: new ScreeningChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}

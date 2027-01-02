import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql } from "drizzle-orm"
import { laborRateRevisions as rates } from "@open-base/core/database/schema/profitability/profitability"
import { LaborRateChangeValue } from "@open-base/core/profitability/profitability/domain/values/labor-rate-change.value"
import { LaborRateEntity } from "@open-base/core/profitability/profitability/domain/entities/labor-rate.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { HiddenProjectIdsSql } from "@open-base/core/delivery/project/interface/queries/hidden-project-ids-sql"
import { alias } from "drizzle-orm/sqlite-core"

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  project_id: z.string().nullable(),
  hourly_yen: z.number(),
  effective_on: z.string(),
  status: z.enum(["active", "withdrawn"]),
  reason: z.string(),
})

const rateSchema = z.object({
  id: z.string(),
  revision: z.number(),
  project_id: z.string().nullable(),
  hourly_yen: z.number(),
  effective_on: z.string(),
})

const storage = { table: rates, target: "labor_rate" }

/** 一覧の文が版の表に付ける別名。 */
const current = alias(rates, "current")

const project = sql`json_extract(current.snapshot_json, '$.project_id')`

export class LaborRateRepository {
  constructor(private readonly c: Context) {}

  /** 単価の版を識別子の順に一覧する。本人に見せない案件の単価は返さない。読んだ識別子と版だけを監査に残す。 */
  list(query: CatalogQuery & Readonly<{ project_id?: string }>) {
    const hidden = new HiddenProjectIdsSql().execute({
      employeeId: this.c.var.revisions.employeeId,
    })

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.reason')), lower(${search})) > 0`,
        scope: and(
          query.project_id === undefined ? undefined : sql`${project} = ${query.project_id}`,
          sql`(${project} IS NULL OR ${project} NOT IN (${hidden}))`,
        ),
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(rates, { id, key, compare: "latest" })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 会社に共通の単価と、渡した案件の単価のうち、取り消していないもの。 */
  async findActive(projectIds: readonly string[]) {
    const rows = await toD1Statement(
      this.c.env.DB,
      sql`SELECT current.record_id AS id, current.revision, ${project} AS project_id,
          json_extract(current.snapshot_json, '$.hourly_yen') AS hourly_yen,
          json_extract(current.snapshot_json, '$.effective_on') AS effective_on
        FROM ${rates} current
        WHERE (${project} IS NULL OR ${project} IN (SELECT value FROM json_each(${JSON.stringify(projectIds)})))
          AND json_extract(current.snapshot_json, '$.status') = 'active'
          AND ${isLatestCatalogRevision(storage, current)}`,
    ).all()

    return rows.results.map((row) => rateSchema.parse(row))
  }

  /** 同じ案件か、会社に共通の、同じ日から効く別の単価があるか。 */
  isEffectiveDateTaken(rate: LaborRateChangeValue) {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${rates} current
        WHERE current.record_id != ${rate.id}
          AND ${project} IS ${rate.project_id}
          AND json_extract(current.snapshot_json, '$.effective_on') = ${rate.effective_on}
          AND json_extract(current.snapshot_json, '$.status') = 'active'
          AND ${isLatestCatalogRevision(storage, current)})`,
    )
  }

  save(rate: LaborRateEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(rate), key })
  }

  private toRow(rate: LaborRateEntity): z.infer<typeof rowSchema> {
    return {
      id: rate.id,
      expected_revision: rate.version.expected_revision,
      project_id: rate.version.project_id,
      hourly_yen: rate.version.hourly_yen,
      effective_on: rate.version.effective_on,
      status: rate.version.status,
      reason: rate.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new LaborRateEntity({
      version: new LaborRateChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}

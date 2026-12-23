import { TargetOutlookValue } from "@open-base/core/commerce/target/domain/values/target-outlook.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { targetSnapshotRevisions as snapshots } from "@open-base/core/database/schema/commerce/target"
import { TargetSnapshotRequestValue } from "@open-base/core/commerce/target/domain/values/target-snapshot-request.value"
import { TargetSnapshotEntity } from "@open-base/core/commerce/target/domain/entities/target-snapshot.entity"
import { TargetScopeAdapter } from "@open-base/core/commerce/target/infrastructure/adapters/target-scope.adapter"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"
import { z } from "zod"

/** 保存した見込みの写し。 */
const rowSchema = z.strictObject({
  id: z.string(),
  target_id: z.string(),
  target_revision: z.number(),
  reason: z.string().optional(),
  expected_revision: z.literal(0),
  /** 写しを取った人の従業員。 */
  taken_by: z.string(),
  outlook: z.strictObject({
    target: z.strictObject({
      id: z.string(),
      revision: z.number(),
      starts_on: z.string(),
      ends_on: z.string(),
      amount_yen: z.number(),
    }),
    probability: z.strictObject({
      id: z.string(),
      revision: z.number(),
      rates: z.strictObject({ lead: z.number(), qualified: z.number(), negotiating: z.number() }),
    }),
    as_of: z.string(),
    as_of_date: z.string(),
    forecast: z.strictObject({
      total_yen: z.number(),
      unpriced_count: z.number(),
      ordered_count: z.number(),
      lines: z.array(
        z.strictObject({
          opportunity_id: z.string(),
          opportunity_revision: z.number(),
          stage: z.enum(["lead", "qualified", "negotiating"]),
          expected_close_on: z.string(),
          amount_yen: z.number().nullable(),
          rate: z.number(),
          weighted_yen: z.number(),
        }),
      ),
    }),
    actual: z.strictObject({
      total_yen: z.number(),
      other_currency_count: z.number(),
      orders: z.array(
        z.strictObject({
          order_id: z.string(),
          order_revision: z.literal(1),
          opportunity_id: z.string(),
          confirmed_on: z.string(),
          total_yen: z.number(),
        }),
      ),
    }),
    projected_yen: z.number(),
    gap_yen: z.number(),
  }),
})

const storage = { table: snapshots, target: null }

type TargetSnapshotQuery = CatalogQuery & Readonly<{ target_id?: string }>

/** 見通しと比べる写しの上限。新しい順に読む。 */
const MAX_COMPARED_SNAPSHOTS = 20

export class TargetSnapshotRepository {
  constructor(private readonly c: Context) {}

  /** 読む人が閲覧の範囲に入る目標の写しだけを返す。範囲は目標の最新の版で決める。 */
  list(query: TargetSnapshotQuery, employeeId: string) {
    const conditions = [
      new TargetScopeAdapter(this.c).visibleTo(
        sql`json_extract(current.snapshot_json, '$.target_id')`,
        employeeId,
      ),
    ]

    if (query.target_id !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.target_id') = ${query.target_id}`)
    }

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.reason')), lower(${search})) > 0`,
        scope: sql.join(conditions, sql` AND `),
      },
      query,
    )
  }

  /** 同じ冪等キーで記録した写し。写しは一度だけ記録するので、比べる版は無い。 */
  async replay(id: string, key: string) {
    const replay = (
      await this.c.var.revisions.load(snapshots, {
        id,
        key,
        compare: "first",
      })
    ).replay

    return replay ? this.restore(replay) : null
  }

  /** 目標の写しを新しい順に上限まで読む。 */
  async forTarget(targetId: string) {
    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM ${snapshots}
          WHERE json_extract(snapshot_json, '$.target_id') = ${targetId}
          ORDER BY recorded_at DESC, record_id LIMIT ${MAX_COMPARED_SNAPSHOTS}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => this.restore(row))
  }

  save(snapshot: TargetSnapshotEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(snapshot),
      key,
    })
  }

  /**
   * 見込みの写しを消す。写した目標を閲覧できる人なら消せ、閲覧できない
   * 目標の写しは無いものとして扱う。
   */
  delete(command: RevisionToDelete, employeeId: string) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      owner: new TargetScopeAdapter(this.c).visibleTo(
        sql`json_extract(${snapshots.snapshotJson}, '$.target_id')`,
        employeeId,
      ),
    })
  }

  private toRow(snapshot: TargetSnapshotEntity): z.infer<typeof rowSchema> {
    return {
      id: snapshot.id,
      target_id: snapshot.request.target_id,
      target_revision: snapshot.request.target_revision,
      expected_revision: 0,
      taken_by: snapshot.takenBy,
      outlook: snapshot.outlook,
      reason: snapshot.request.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    const stored = rowSchema.parse(JSON.parse(row.snapshot_json))

    return new TargetSnapshotEntity({
      request: new TargetSnapshotRequestValue({
        id: stored.id,
        target_id: stored.target_id,
        target_revision: stored.target_revision,
        reason: stored.reason,
      }),
      takenBy: stored.taken_by,
      outlook: new TargetOutlookValue(stored.outlook),
    })
  }
}

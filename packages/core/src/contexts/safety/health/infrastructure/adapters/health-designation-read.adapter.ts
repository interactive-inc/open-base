import {
  healthDesignationRules,
  type HealthDesignation,
} from "@open-base/core/safety/health/lib/health-designation-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { healthDesignationRevisions as designations } from "@open-base/core/database/schema/safety/health/health"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 指定の最新の版だけを読む問い合わせ。 */
const latest = sql`SELECT current.record_id AS record_id, current.snapshot_json AS snapshot_json
  FROM ${designations} current
  WHERE current.revision = (SELECT max(newest.revision) FROM ${designations} newest
    WHERE newest.record_id = current.record_id)`

/**
 * 健康の記録の担当者であるかを決めるための指定の読み取り。ロールや権限は読まない。読み書きと同じバッチで、読んだ
 * 指定がまだ有効であることを確かめる文も作る。
 */
export class HealthDesignationReadAdapter {
  constructor(private readonly c: Context) {}

  /** 従業員を指す指定の最新の版。 */
  async latestFor(employeeId: string): Promise<HealthDesignation[]> {
    const rows = (
      await toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM (${latest})
        WHERE json_extract(snapshot_json, '$.employee_id') = ${employeeId} ORDER BY record_id`,
      ).all<{ snapshot_json: string }>()
    ).results

    return rows.map((row) =>
      healthDesignationRules.healthDesignationSchema.parse(JSON.parse(row.snapshot_json)),
    )
  }

  /** 読んだ指定がすべてまだ有効であることを確かめる文。どれかの解除が先に記録されていれば、同じバッチを取り消す。 */
  requireEffective(designationIds: ReadonlyArray<string>) {
    return batchGuard(
      this.c.env.DB,
      sql`${designationIds.length} > 0 AND (SELECT count(*) FROM (${latest})
        WHERE record_id IN (SELECT value FROM json_each(${JSON.stringify(designationIds)}))
          AND json_extract(snapshot_json, '$.status') = 'designated'
          AND json_type(snapshot_json, '$.acknowledged_on') = 'text') = ${designationIds.length}`,
    )
  }
}

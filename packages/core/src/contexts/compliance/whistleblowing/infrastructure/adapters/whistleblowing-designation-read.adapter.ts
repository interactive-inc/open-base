import {
  whistleblowingDesignationRules,
  type WhistleblowingDesignation,
} from "@open-base/core/compliance/whistleblowing/lib/whistleblowing-designation-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { whistleblowingDesignationRevisions as designations } from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 指定の最新の版だけを読む問い合わせ。 */
const latest = sql`SELECT current.record_id AS record_id, current.revision AS revision,
    current.snapshot_json AS snapshot_json
  FROM ${designations} current
  WHERE current.revision = (SELECT max(newest.revision) FROM ${designations} newest
    WHERE newest.record_id = current.record_id)`

/**
 * 担当者であるかを決めるための指定の読み取り。ロールや権限は読まない。保存と同じバッチで、読んだ指定がまだ有効で
 * あることを確かめる文も作る。
 */
export class WhistleblowingDesignationReadAdapter {
  constructor(private readonly c: Context) {}

  /** 従業員を指す指定の最新の版。 */
  async latestFor(employeeId: string): Promise<WhistleblowingDesignation[]> {
    const results = (
      await toD1Statement(
        this.c.env.DB,
        sql`SELECT * FROM (${latest}) WHERE json_extract(snapshot_json, '$.employee_id') = ${employeeId}
        ORDER BY record_id`,
      ).all<{ snapshot_json: string }>()
    ).results

    return results.map((row) =>
      whistleblowingDesignationRules.whistleblowingDesignationSchema.parse(
        JSON.parse(row.snapshot_json),
      ),
    )
  }

  /** 今有効な指定。受諾して解除していない指定だけで、受け持つ種類と従業員を返す。 */
  async effective(): Promise<WhistleblowingDesignation[]> {
    const results = (
      await toD1Statement(
        this.c.env.DB,
        sql`SELECT * FROM (${latest})
        WHERE json_extract(snapshot_json, '$.status') IN ('designated', 'release_proposed')
          AND json_type(snapshot_json, '$.acknowledged_on') = 'text'
        ORDER BY record_id`,
      ).all<{ snapshot_json: string }>()
    ).results

    return results.map((row) =>
      whistleblowingDesignationRules.whistleblowingDesignationSchema.parse(
        JSON.parse(row.snapshot_json),
      ),
    )
  }

  /**
   * 読んだ指定がすべて、保存や開示の時にもまだ有効であることを確かめる文。どれかの解除が先に記録されていれば、
   * 同じバッチの読み書きをすべて取り消す。
   */
  requireEffective(designationIds: ReadonlyArray<string>) {
    return batchGuard(
      this.c.env.DB,
      sql`${designationIds.length} > 0 AND (SELECT count(*) FROM (${latest})
        WHERE record_id IN (SELECT value FROM json_each(${JSON.stringify(designationIds)}))
          AND json_extract(snapshot_json, '$.status') IN ('designated', 'release_proposed')
          AND json_type(snapshot_json, '$.acknowledged_on') = 'text') = ${designationIds.length}`,
    )
  }
}

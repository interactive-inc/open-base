import { HealthDesignationEntity } from "@open-base/core/safety/health/domain/entities/health-designation.entity"
import { HealthDesignationValue } from "@open-base/core/safety/health/domain/values/health-designation.value"
import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { healthDesignationRevisions as designations } from "@open-base/core/database/schema/safety/health"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 保存した指定の版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  employee_id: z.string(),
  role: z.enum(["occupational_physician", "health_supervisor", "personnel_staff", "other_staff"]),
  scopes: z.array(z.enum(["checkup", "interview", "stress_check"])),
  status: z.enum(["proposed", "withdrawn", "designated", "released"]),
  acknowledged_on: z.string().nullable(),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("proposed") }),
    z.strictObject({ type: z.literal("withdrawn") }),
    z.strictObject({ type: z.literal("designated"), application_number: z.number() }),
    z.strictObject({ type: z.literal("acknowledged") }),
    z.strictObject({ type: z.literal("released") }),
  ]),
  reason: z.string(),
})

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
  async latestFor(employeeId: string): Promise<HealthDesignationEntity[]> {
    const rows = (
      await toD1Statement(
        this.c.env.DB,
        sql`SELECT snapshot_json FROM (${latest})
        WHERE json_extract(snapshot_json, '$.employee_id') = ${employeeId} ORDER BY record_id`,
      ).all<{ snapshot_json: string }>()
    ).results

    return rows.map((row) => this.restore(row.snapshot_json))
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

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return HealthDesignationEntity.from(
      new HealthDesignationValue(rowSchema.parse(JSON.parse(snapshotJson))),
    )
  }
}

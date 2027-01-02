import { WhistleblowingDesignationEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-designation.entity"
import { WhistleblowingDesignationValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-designation.value"
import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { whistleblowingDesignationRevisions as designations } from "@open-base/core/database/schema/whistleblowing/whistleblowing"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 保存した指定の版の形。値の範囲は読み戻すときに値の側で確かめる。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  employee_id: z.string(),
  kinds: z.array(
    z.enum([
      "public_interest",
      "power_harassment",
      "sexual_harassment",
      "maternity_harassment",
      "customer_harassment",
      "other",
    ]),
  ),
  status: z.enum(["proposed", "withdrawn", "designated", "release_proposed", "released"]),
  acknowledged_on: z.string().nullable(),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("proposed") }),
    z.strictObject({ type: z.literal("withdrawn") }),
    z.strictObject({
      type: z.literal("designated"),
      application_number: z.number(),
    }),
    z.strictObject({ type: z.literal("acknowledged") }),
    z.strictObject({ type: z.literal("release_proposed") }),
    z.strictObject({ type: z.literal("release_withdrawn") }),
    z.strictObject({
      type: z.literal("released"),
      application_number: z.number(),
    }),
  ]),
  reason: z.string(),
})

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
  async latestFor(employeeId: string): Promise<WhistleblowingDesignationEntity[]> {
    const results = (
      await toD1Statement(
        this.c.env.DB,
        sql`SELECT * FROM (${latest}) WHERE json_extract(snapshot_json, '$.employee_id') = ${employeeId}
        ORDER BY record_id`,
      ).all<{ snapshot_json: string }>()
    ).results

    return results.map((row) => this.restore(row.snapshot_json))
  }

  /** 今有効な指定。受諾して解除していない指定だけで、受け持つ種類と従業員を返す。 */
  async effective(): Promise<WhistleblowingDesignationEntity[]> {
    const results = (
      await toD1Statement(
        this.c.env.DB,
        sql`SELECT * FROM (${latest})
        WHERE json_extract(snapshot_json, '$.status') IN ('designated', 'release_proposed')
          AND json_type(snapshot_json, '$.acknowledged_on') = 'text'
        ORDER BY record_id`,
      ).all<{ snapshot_json: string }>()
    ).results

    return results.map((row) => this.restore(row.snapshot_json))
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

  /** 保存した版を読み戻す。 */
  private restore(snapshotJson: string) {
    return WhistleblowingDesignationEntity.from(
      new WhistleblowingDesignationValue(rowSchema.parse(JSON.parse(snapshotJson))),
    )
  }
}

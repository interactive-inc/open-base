import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { EmployeeResourceAdoptionSnapshotValue } from "@open-base/core/company/workforce/domain/values/employee-resource-adoption-snapshot.value"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { EMPLOYEE_RESOURCE_ADOPTION_BATCH_MAX_BYTES } from "@open-base/core/company/workforce/lib/employee-resource-adoption-batch-limit"
import { employeeResourceAdoptionSnapshotSql } from "@open-base/core/company/workforce/infrastructure/adapters/employee-resource-adoption/lib/employee-resource-adoption-snapshot-sql"

/** 既存台帳の全期間revisionを保全する移行snapshotと、同一transactionの変更検知を用意する。 */
export class EmployeeResourceAdoptionSnapshotAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(employeeId: string): Promise<EmployeeResourceAdoptionSnapshotValue | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        employeeResourceAdoptionSnapshotSql({ scope: "one", employeeId }),
      ).first<{ snapshot_json: string }>()

      if (row === null) {
        return null
      }

      return EmployeeResourceAdoptionSnapshotValue.create(row.snapshot_json)
    } catch (cause) {
      return new Error("failed to read workforce adoption snapshot", { cause })
    }
  }

  prepareGuard(snapshot: EmployeeResourceAdoptionSnapshotValue): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN coalesce((
      ${employeeResourceAdoptionSnapshotSql({ scope: "one", employeeId: snapshot.value.employee.id })}
    ), '') = ${snapshot.sourceJson} THEN 1 ELSE json_extract('', '$') END`,
    )
  }

  /** 合計の上限は既定値を使う。上限の判定そのものを小さい値で確かめる場合だけ指定する。 */
  async findMany(
    employeeIds: ReadonlyArray<string>,
    maxBatchBytes: number = EMPLOYEE_RESOURCE_ADOPTION_BATCH_MAX_BYTES,
  ): Promise<ReadonlyArray<EmployeeResourceAdoptionSnapshotValue> | Error> {
    try {
      const rows = await toD1Statement(
        this.c.env.DB,
        sql`WITH snapshots AS MATERIALIZED (${employeeResourceAdoptionSnapshotSql({ scope: "batch", employeeIdsJson: JSON.stringify(employeeIds) })}),
          total AS (SELECT coalesce(sum(length(CAST(snapshot_json AS BLOB))), 0) AS bytes FROM snapshots)
          SELECT CASE WHEN total.bytes <= ${maxBatchBytes} THEN snapshot_json ELSE NULL END AS snapshot_json
          FROM snapshots CROSS JOIN total`,
      ).all<{ snapshot_json: string | null }>()

      const snapshots: EmployeeResourceAdoptionSnapshotValue[] = []

      for (const row of rows.results) {
        if (row.snapshot_json === null) {
          return new CompanyValidationError(
            "一括接続の確認履歴が大きすぎます",
            "employee_resource_adoption_batch_too_large",
          )
        }

        const snapshot = await EmployeeResourceAdoptionSnapshotValue.create(row.snapshot_json)

        if (snapshot instanceof Error) {
          return snapshot
        }

        snapshots.push(snapshot)
      }

      return snapshots
    } catch (cause) {
      return new Error("failed to read workforce adoption snapshots", { cause })
    }
  }

  prepareBatchGuard(payload: string): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN (
      SELECT count(*) FROM json_each(${payload}) AS expected WHERE coalesce((
        ${employeeResourceAdoptionSnapshotSql({ scope: "guard" })}
      ), '') = json_extract(expected.value, '$.sourceJson')
    ) = json_array_length(${payload}) THEN 1 ELSE json_extract('', '$') END`,
    )
  }
}

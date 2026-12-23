import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"

type OperationOptions = Readonly<{ assertions: ReadonlyArray<D1PreparedStatement> }>

/** 保全した記録を、呼出側の認可の検査と同じtransactionで読む。 */
export class PreservedRecordRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(options: OperationOptions, id: string): Promise<PreservedRecordEntity | null | Error> {
    try {
      const statements = [
        ...options.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM system_preserved_records WHERE id = ${id}`,
        ),
      ]

      const batch = await this.c.env.DB.batch<{ snapshot_json: string }>(statements)

      if (batch.length !== statements.length || batch.some((result) => !result.success)) {
        return new Error("preserved record read failed")
      }

      const row = batch.at(-1)?.results.at(0)

      if (!row) {
        return null
      }

      const entity = PreservedRecordEntity.create(JSON.parse(row.snapshot_json))

      return entity instanceof Error
        ? new Error("stored preserved record is invalid", { cause: entity })
        : entity
    } catch (cause) {
      return new Error("preserved record read failed", { cause })
    }
  }
}

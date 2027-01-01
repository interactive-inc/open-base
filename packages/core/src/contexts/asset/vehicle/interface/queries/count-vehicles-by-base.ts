import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { vehicleRevisions as vehicles } from "@open-base/core/database/schema/asset/vehicle"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{ limit: number; offset: number }>

/** 使用の本拠ごとの保有台数。手放した車両を除き、休止中の台数を区別する。 */
export class CountVehiclesByBase {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const batch = await this.c.env.DB.batch<{
      home_base: string
      total: number
      in_service: number
      out_of_service: number
    }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT json_extract(snapshot_json, '$.home_base') AS home_base,
         count(*) AS total,
         sum(json_extract(snapshot_json, '$.status') = 'in_service') AS in_service,
         sum(json_extract(snapshot_json, '$.status') = 'out_of_service') AS out_of_service
        FROM ${vehicles}
        WHERE ${isLatestCatalogRevision({ table: vehicles }, vehicles)}
          AND json_extract(snapshot_json, '$.status') <> 'disposed'
        GROUP BY home_base ORDER BY home_base LIMIT ${props.limit} OFFSET ${props.offset}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    if (!batch[0]?.success || batch.some((item) => !item.success)) {
      throw new Error("vehicle_counts_unavailable")
    }

    return batch[0].results
  }
}

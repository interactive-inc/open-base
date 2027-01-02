import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { vehicleRevisions as vehicles } from "@open-base/core/database/schema/fleet/vehicle"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{ id: string; on: string }>

/** 運転開始日に効く車両の版。記録が最初の有効日より前なら版は不明のままにする。 */
export class ReadDrivingVehicle {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const valid = sql`SELECT revision FROM ${vehicles} WHERE record_id=${props.id} AND json_extract(snapshot_json,'$.effective_on')<=${props.on} ORDER BY revision DESC LIMIT 1`

    const found = await toD1Statement(
      this.c.env.DB,
      sql`SELECT (${valid}) AS revision WHERE EXISTS(SELECT 1 FROM ${vehicles} WHERE record_id=${props.id})`,
    ).first<{ revision: number | null }>()

    if (!found) {
      return null
    }

    return {
      revision: found.revision,
      guard: batchGuard(
        this.c.env.DB,
        sql`EXISTS(SELECT 1 FROM ${vehicles} WHERE record_id=${props.id}) AND (${valid}) IS ${found.revision}`,
      ),
    }
  }
}

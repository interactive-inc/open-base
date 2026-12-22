import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  drivingAlcoholCheckRevisions as checks,
  drivingLogRevisions as logs,
} from "@open-base/core/database/schema/safety/driving/driving"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  vehicleId: string
}>

/**
 * 社用車を消すときに、削除と同じバッチで運転の記録の参照を検査する。酒気帯びの確認と運転の日誌のどの版も車両を指して
 * いなければ通し、取り消した記録でも一つでも指していれば全体を取り消す。運転の記録は追記だけなので、指す車両は消えない。
 */
export class RequireVehicleUnreferenced {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (SELECT 1 FROM ${checks}
      WHERE json_extract(${checks.snapshotJson}, '$.vehicle_id') = ${props.vehicleId})
    AND NOT EXISTS (SELECT 1 FROM ${logs}
      WHERE json_extract(${logs.snapshotJson}, '$.vehicle_id') = ${props.vehicleId})`,
    )
  }
}

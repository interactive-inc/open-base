import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  drivingAlcoholCheckRevisions as checks,
  drivingLogRevisions as logs,
  drivingActivityRevisions as activities,
} from "@open-base/core/database/schema/safety/driving"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  vehicleId: string
}>

/** 酒気帯びの確認、運転の日誌、運行計画か点呼のどれかの版が、その車両を指しているか。取り消した記録も数える。 */
export class IsVehicleReferencedByDriving {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(this.c.env.DB, this.references(props))
  }
  guard(props: Props) {
    return batchGuard(this.c.env.DB, sql`NOT (${this.references(props)})`)
  }
  private references(props: Props) {
    return sql`EXISTS (SELECT 1 FROM ${checks}
      WHERE json_extract(${checks.snapshotJson}, '$.vehicle_id') = ${props.vehicleId})
    OR EXISTS (SELECT 1 FROM ${activities} WHERE json_extract(${activities.snapshotJson}, '$.vehicle_id') = ${props.vehicleId})
    OR EXISTS (SELECT 1 FROM ${logs}
      WHERE json_extract(${logs.snapshotJson}, '$.vehicle_id') = ${props.vehicleId})`
  }
}

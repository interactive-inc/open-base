import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  drivingAlcoholCheckRevisions as checks,
  drivingLogRevisions as logs,
} from "@open-base/core/database/schema/safety/driving/driving"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  vehicleId: string
}>

/** 酒気帯びの確認か運転の日誌のどれかの版が、その車両を指しているか。取り消した記録も数える。 */
export class IsVehicleReferencedByDriving {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${checks}
      WHERE json_extract(${checks.snapshotJson}, '$.vehicle_id') = ${props.vehicleId})
    OR EXISTS (SELECT 1 FROM ${logs}
      WHERE json_extract(${logs.snapshotJson}, '$.vehicle_id') = ${props.vehicleId})`,
    )
  }
}

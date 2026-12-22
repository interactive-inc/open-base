import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { vehicleRevisions as vehicles } from "@open-base/core/database/schema/asset/vehicle/vehicles"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  id: string
}>

/**
 * 車両が台帳にあることを、参照する側の保存と同じバッチで確かめる文。手放した車両も、手放す前の運転を後から記録できる
 * ように通す。使用中か、検査や保険が切れていないかは確かめない。
 */
export class RequireRegisteredVehicle {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${vehicles} WHERE ${vehicles.recordId} = ${props.id})`,
    )
  }
}

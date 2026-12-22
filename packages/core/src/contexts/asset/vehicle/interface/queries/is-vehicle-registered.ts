import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { vehicleRevisions as vehicles } from "@open-base/core/database/schema/asset/vehicle/vehicles"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
}>

/**
 * 車両が台帳にあるか。手放した車両も、手放す前の運転を後から記録できるように通す。使用中か、検査や保険が切れていないかは
 * 見ない。
 */
export class IsVehicleRegistered {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (SELECT 1 FROM ${vehicles} WHERE ${vehicles.recordId} = ${props.id})`,
    )
  }
}

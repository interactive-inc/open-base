import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
}>

/** 取り消していない案件に、受注を割り当てているか。 */
export class IsOrderAllocated {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`EXISTS (
   SELECT 1 FROM project_current WHERE json_extract(snapshot_json,'$.allocation.order_id')=${props.id}
    AND json_extract(snapshot_json,'$.status') <> 'cancelled'
 )`,
    )
  }
}

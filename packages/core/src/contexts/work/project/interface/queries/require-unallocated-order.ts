import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  id: string
}>

export class RequireUnallocatedOrder {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`NOT EXISTS (
   SELECT 1 FROM project_current WHERE json_extract(snapshot_json,'$.allocation.order_id')=${props.id}
    AND json_extract(snapshot_json,'$.status') <> 'cancelled'
 )`,
    )
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { equipmentCatalogRevisions as equipment } from "@open-base/core/database/schema/asset/equipment/equipment"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  id: string
}>

export class RequireAvailableFacility {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`EXISTS (
 SELECT 1 FROM ${equipment} a WHERE a.record_id=${props.id}
 AND a.revision=(SELECT max(revision) FROM ${equipment} WHERE record_id=a.record_id)
 AND json_extract(a.snapshot_json,'$.kind')='facility' AND json_extract(a.snapshot_json,'$.status')='available')`,
    )
  }
}

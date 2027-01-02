import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { equipmentCatalogRevisions as equipment } from "@open-base/core/database/schema/asset/equipment"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
}>

/** 施設があり、予約を受けられる状態か。 */
export class IsFacilityAvailable {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const condition = sql`EXISTS (
 SELECT 1 FROM ${equipment} a WHERE a.record_id=${props.id}
 AND a.revision=(SELECT max(revision) FROM ${equipment} WHERE record_id=a.record_id)
 AND json_extract(a.snapshot_json,'$.kind')='facility' AND json_extract(a.snapshot_json,'$.status')='available')`

    return {
      available: await checkCondition(this.c.env.DB, condition),
      guard: batchGuard(this.c.env.DB, condition),
    }
  }
}

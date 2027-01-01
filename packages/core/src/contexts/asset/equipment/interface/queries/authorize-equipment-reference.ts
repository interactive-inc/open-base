import type { Context } from "@open-base/core/lib/database/execution-context"
import { equipmentCatalogRevisions as equipment } from "@open-base/core/database/schema/asset/equipment"
import { sql } from "drizzle-orm"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{ id: string; revision: number }>

/** 備品の指定した版の存在と、保存時まで消えていないことを確かめる。 */
export class AuthorizeEquipmentReference {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const exists = sql`EXISTS (SELECT 1 FROM ${equipment} WHERE record_id=${props.id} AND revision=${props.revision} AND json_extract(snapshot_json,'$.kind')='equipment')`

    return (await checkCondition(this.c.env.DB, exists))
      ? { ...props, guard: batchGuard(this.c.env.DB, exists) }
      : null
  }
}

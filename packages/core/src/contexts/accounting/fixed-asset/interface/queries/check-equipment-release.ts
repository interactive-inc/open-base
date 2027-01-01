import type { Context } from "@open-base/core/lib/database/execution-context"
import { fixedAssetRevisions as assets } from "@open-base/core/database/schema/accounting/fixed-asset"
import { getTableName, sql } from "drizzle-orm"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{ id: string }>

/** 確定前の訂正案や過去の版で指した備品も、版ごと消さない。 */
export class CheckEquipmentRelease {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    // 固定資産を導入していない環境もある。機能を無効にしても残った台帳は引き続き保護する。
    const absent = sql`NOT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name=${getTableName(assets)})`

    if (await checkCondition(this.c.env.DB, absent)) {
      return { referenced: false, guard: batchGuard(this.c.env.DB, absent) }
    }

    const unused = sql`NOT EXISTS(SELECT 1 FROM ${assets} WHERE json_extract(snapshot_json,'$.equipment.id')=${props.id} OR json_extract(snapshot_json,'$.correction.equipment.id')=${props.id})`

    return {
      referenced: !(await checkCondition(this.c.env.DB, unused)),
      guard: batchGuard(this.c.env.DB, unused),
    }
  }
}

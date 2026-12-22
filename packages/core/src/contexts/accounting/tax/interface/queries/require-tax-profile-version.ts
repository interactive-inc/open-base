import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { taxProfileRevisions as profiles } from "@open-base/core/database/schema/accounting/tax/taxes"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{ id: string; revision: number }>

/**
 * 保存と同じバッチで登録情報を検査する。計算に使った版が最新で、取り消していなければ通し、
 * そうでなければ全体を取り消す。登録情報を読んでから保存するまでの変更を見落とさないために使う。
 */
export class RequireTaxProfileVersion {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    return batchGuard(
      this.c.env.DB,
      sql`(
      SELECT revision = ${props.revision} AND json_extract(snapshot_json, '$.status') = 'active'
      FROM ${profiles} WHERE record_id = ${props.id} ORDER BY revision DESC LIMIT 1
    ) IS 1`,
    )
  }
}

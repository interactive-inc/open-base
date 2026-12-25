import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  id: string
  revision: number
  name: string
}>

/**
 * 取引先の名前と版が最新か。担当の従業員と会社の番号は自社の中の決めごとで、相手との取引の内容ではないので、担当と番号と
 * 理由だけを替えた版が後に足されても最新とみなす。担当を替えるたびに、出した見積や承認済みの購買をやり直さずに済む。
 */
export class IsCustomerVersionCurrent {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(
 SELECT json_extract(latest.snapshot_json,'$.name')=${props.name}
   AND json_remove(latest.snapshot_json,'$.expected_revision','$.owner_employee_id','$.code','$.reason')
     = json_remove(stated.snapshot_json,'$.expected_revision','$.owner_employee_id','$.code','$.reason')
 FROM ${counterparties} latest
 JOIN ${counterparties} stated ON stated.record_id=latest.record_id AND stated.revision=${props.revision}
 WHERE latest.record_id=${props.id} ORDER BY latest.revision DESC LIMIT 1
 ) IS 1`,
    )
  }
}

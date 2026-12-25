import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions as contracts } from "@open-base/core/database/schema/commerce/contract"
import { checkCondition } from "@open-base/core/lib/d1/check-condition"

type Props = Readonly<{
  contract: Readonly<{ id: string; revision: number }>
  currency: string
  amount_minor: number
}>

/**
 * 渡した額が、仕入先との契約で決めた額（`recurring` なら一回の額）を同じ通貨で超えないか。指定の版と、その後のどの版でも確かめるので、
 * 後で額を下げた契約なら false。額を決めていない契約と、単価だけを決めた契約も false。契約が有効かは `IsContractActive` で確かめる。
 */
export class IsWithinSupplierContract {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    return checkCondition(
      this.c.env.DB,
      sql`(
      SELECT min((
        json_extract(snapshot_json, '$.counterparty_role') = 'supplier'
        AND json_extract(snapshot_json, '$.pricing.currency') = ${props.currency}
        AND json_extract(snapshot_json, '$.pricing.amount_minor') >= ${props.amount_minor}
      ) IS 1)
      FROM ${contracts} WHERE record_id = ${props.contract.id} AND revision >= ${props.contract.revision}
    ) IS 1`,
    )
  }
}

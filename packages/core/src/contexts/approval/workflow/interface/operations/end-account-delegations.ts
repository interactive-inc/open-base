import { systemDelegations as delegations } from "@open-base/core/database/schema/approval/workflow/system-workflow"
import { sql, type SQL } from "drizzle-orm"

type Props = Readonly<{
  /** アカウントを account_id の一列で返す副問い合わせ。 */
  accounts: SQL
  at: Date
}>

/** 資格の切り替わる人について、未開始を含めて双方の委任を閉じる。番号や過去の判断は残す。 */
export class EndAccountDelegations {
  prepare(props: Props): SQL {
    const at = props.at.getTime()

    return sql`WITH changed AS MATERIALIZED (${props.accounts})
      UPDATE ${delegations} SET revoked_at = ${at}
      WHERE ${delegations.revokedAt} IS NULL AND ${delegations.createdAt} <= ${at} AND ${delegations.endsAt} > ${at}
        AND (${delegations.delegatorAccountId} IN (SELECT account_id FROM changed)
          OR ${delegations.delegateAccountId} IN (SELECT account_id FROM changed))`
  }
}

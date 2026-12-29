import { sql, type SQL } from "drizzle-orm"

type Props = Readonly<{ accountId: SQL }>

/** 本人確認済みで受信可の連絡先が一意に決まる、有効な人のアカウントに限る。 */
export class NotificationEmailSql {
  execute(props: Props): SQL {
    return sql`(SELECT min(profile.email) FROM system_identity_bindings binding
      INNER JOIN system_identity_profiles profile ON profile.identity_id=binding.id
      INNER JOIN system_active_accounts active ON active.account_id=binding.account_id
      WHERE binding.account_id=${props.accountId} AND active.kind='human'
      AND binding.activated_at IS NOT NULL AND binding.revoked_at IS NULL
      AND profile.email_verified=1 AND profile.can_receive_email=1 AND profile.email IS NOT NULL
      HAVING count(DISTINCT lower(profile.email))=1)`
  }
}

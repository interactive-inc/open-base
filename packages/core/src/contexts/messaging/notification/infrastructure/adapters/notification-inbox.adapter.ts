import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  systemNotificationDeliveries as deliveries,
  systemNotificationResourceScopes as scopes,
} from "@open-base/core/database/schema/messaging/notification"
import { ActiveAccountIdsSql } from "@open-base/core/access/identity/interface/queries/active-account-ids-sql"
import { and, eq, isNull, sql } from "drizzle-orm"

type Props = Readonly<{
  recipientAccountId: string
  visibleScopes?: ReadonlyArray<Readonly<{ type: string; id: string }>>
}>

/** 受信箱に入る配信の条件。読み取りと既読の保存が、同じ範囲を扱うために使う。 */
export class NotificationInboxAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 今も有効な本人に宛てた配信。非表示にした配信も含む。 */
  owned(recipientAccountId: string) {
    return and(
      eq(deliveries.recipientAccountId, recipientAccountId),
      sql`EXISTS ${new ActiveAccountIdsSql().execute({ accountIds: [recipientAccountId] })}`,
    )
  }

  /**
   * 本人に宛てた、非表示にしていない配信。`visibleScopes` を渡すと、開示の範囲（`resource_scope`）が外れた通知を除く。
   * 範囲を付けていない通知は、宛先のほかに開示を限っていないので、範囲を一つも渡されなくても残す。
   */
  visible(props: Props) {
    return and(
      this.owned(props.recipientAccountId),
      isNull(deliveries.dismissedAt),
      props.visibleScopes === undefined
        ? undefined
        : sql`NOT EXISTS (
            SELECT 1 FROM ${scopes}
            WHERE ${scopes.messageId} = ${deliveries.messageId} AND NOT EXISTS (
              SELECT 1 FROM json_each(${JSON.stringify(props.visibleScopes)}) AS visible
              WHERE json_extract(visible.value, '$.type') = ${scopes.resourceType}
                AND json_extract(visible.value, '$.id') = ${scopes.resourceId}
            )
          )`,
    )
  }
}

import type { Context } from "@open-base/core/lib/database/execution-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { PrepareChangeAudit } from "@open-base/core/system/audit/interface/operations/prepare-change-audit"

type Props = Readonly<{
  accountId: string
  /** 入口が確かめた条件を、読み書きと同じバッチでもう一度確かめる文。 */
  guards: ReadonlyArray<D1PreparedStatement>
  /** 監査に残す、操作を許した資格。 */
  authorization: Readonly<Record<string, unknown>>
  now: Date
}>

/** Systemの記録を読み書きする主体を付けた実行環境を返す。変更は、書き込みと同じバッチでSystemの監査に残す。 */
export function withSystemAccess(c: Context, props: Props): Context {
  const requestId = c.var.auditContext?.requestId ?? c.var.uuid()

  return withRevisionAccess(c, {
    accountId: props.accountId,
    requestId,
    now: props.now,
    guards: props.guards,
    disclose: async () => {},
    audit: (change) =>
      new PrepareChangeAudit(c).execute({
        actorAccountId: props.accountId,
        authorization: props.authorization,
        change,
        request: { requestId },
        occurredAt: props.now,
      }),
  })
}

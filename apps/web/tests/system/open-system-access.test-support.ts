import type { Context } from "@open-base/core/lib/database/execution-context"
import { withSystemAccess } from "@/api/http/system/with-system-access"

/** Systemの記録を読み書きする主体を付けた実行環境。資格の確かめは入口の試験が持つので、ここでは何も断らない。 */
export function openSystemAccess(
  c: Context,
  accountId: string,
  now = c.var.now(),
  guards: ReadonlyArray<D1PreparedStatement> = [],
): Context {
  return withSystemAccess(c, {
    accountId,
    guards,
    authorization: { permission: "system:test" },
    now,
  })
}

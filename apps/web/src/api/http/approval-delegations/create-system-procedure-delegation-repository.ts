import type { Context } from "@/bindings"
import { openSystemProcedureDelegations } from "@/lib/system/operations/open-system-procedure-delegations"

/** Systemの委任永続化を製品API compositionへ接続する。 */
export function createSystemProcedureDelegationRepository(context: Context) {
  return openSystemProcedureDelegations({ env: { DB: context.env.DB } })
}

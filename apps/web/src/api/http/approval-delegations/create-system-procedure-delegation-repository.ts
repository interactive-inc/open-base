import type { Context } from "@open-base/core/lib/database/execution-context"
import { openSystemProcedureDelegations } from "@/lib/system/operations/open-system-procedure-delegations"

/** Systemの委任永続化を製品API compositionへ接続する。 */
export function createSystemProcedureDelegationRepository(context: Context) {
  return openSystemProcedureDelegations(context)
}

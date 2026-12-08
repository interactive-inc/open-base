import { SystemD1ProcedureDelegationAdapter } from "@system/infrastructure/adapters/workflow/system-d1-procedure-delegation.adapter"
import type { Context } from "@/bindings"

/** Systemの委任永続化を製品API compositionへ接続する。 */
export function createSystemProcedureDelegationRepository(context: Context) {
  return new SystemD1ProcedureDelegationAdapter({ env: { DB: context.env.DB } })
}

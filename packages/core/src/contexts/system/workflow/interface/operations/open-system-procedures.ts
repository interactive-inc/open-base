import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/workflow/system-procedure.repository"

/** System手続の版とlifecycleを読み書きする保存口を開く。 */
export const OpenSystemProcedures: new (c: Context) => {
  readonly withGuards: SystemProcedureRepository["withGuards"]
} = SystemProcedureRepository

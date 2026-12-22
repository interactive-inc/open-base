import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/workflow/system-procedure.repository"

export function systemProcedureRepository(c: Context) {
  return new SystemProcedureRepository(c)
}

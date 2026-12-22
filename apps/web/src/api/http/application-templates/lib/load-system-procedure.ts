import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { procedureKeySchema } from "@open-base/core/system/workflow/lib/cases/procedure-key"
import { systemProcedureRepository } from "@/api/http/application-templates/lib/system-procedure-repository"

export async function loadSystemProcedure(
  c: Context,
  code: string,
): Promise<ProcedureDefinitionEntity | null | Error> {
  const key = procedureKeySchema.safeParse(code)
  if (!key.success) {
    return null
  }

  return systemProcedureRepository(c).find(key.data)
}

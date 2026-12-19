import { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { openSystemProcedures } from "@open-base/core/system/workflow/interface/operations/open-system-procedures"

export function prepareNewProcedure(
  context: Parameters<typeof openSystemProcedures>[0],
  input: Parameters<typeof ProcedureDefinitionEntity.create>[0],
) {
  const definition = ProcedureDefinitionEntity.create(input)
  if (definition instanceof Error) return definition
  return openSystemProcedures(context).preparePublishStatements(definition, 0)
}

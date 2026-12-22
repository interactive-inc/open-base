import type { Context } from "@open-base/core/lib/database/execution-context"
import { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { OpenSystemProcedures } from "@open-base/core/system/workflow/interface/operations/open-system-procedures"

export class BuildProcedurePublication {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(input: Parameters<typeof ProcedureDefinitionEntity.create>[0]) {
    const definition = ProcedureDefinitionEntity.create(input)
    if (definition instanceof Error) return definition
    return new OpenSystemProcedures(this.c).withGuards({}).preparePublishStatements(definition, 0)
  }
}

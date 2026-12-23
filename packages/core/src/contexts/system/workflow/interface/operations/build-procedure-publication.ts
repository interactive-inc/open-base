import type { Context } from "@open-base/core/lib/database/execution-context"
import { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/workflow/system-procedure.repository"

type Props = Parameters<typeof ProcedureDefinitionEntity.create>[0]

export class BuildProcedurePublication {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props) {
    const definition = ProcedureDefinitionEntity.create(props)

    if (definition instanceof Error) {
      return definition
    }

    return new SystemProcedureRepository(this.c)
      .withGuards({})
      .preparePublishStatements(definition, 0)
  }
}

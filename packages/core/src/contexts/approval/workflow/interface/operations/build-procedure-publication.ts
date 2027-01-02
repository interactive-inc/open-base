import type { Context } from "@open-base/core/lib/database/execution-context"
import { ProcedureDefinitionEntity } from "@open-base/core/approval/workflow/domain/entities/procedure-definition.entity"
import { SystemProcedureRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/system-procedure.repository"

type Props = Parameters<typeof ProcedureDefinitionEntity.create>[0]

/** 手続きの初版を公開する文を、Drizzle の組み立てのまま返す。業務の設定と同じバッチに並べる。 */
export class BuildProcedurePublication {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  execute(props: Props) {
    const definition = ProcedureDefinitionEntity.create(props)

    if (definition instanceof Error) {
      return definition
    }

    return new SystemProcedureRepository(this.c).preparePublish(definition)
  }
}

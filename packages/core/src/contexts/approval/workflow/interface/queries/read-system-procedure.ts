import { ProcedureKeyValue } from "@open-base/core/approval/workflow/domain/values/procedure-key.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ProcedureDefinitionEntity } from "@open-base/core/approval/workflow/domain/entities/procedure-definition.entity"
import { SystemProcedureRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/system-procedure.repository"

type Props = Readonly<{
  key: string
}>

/** 手続きの定義を、今の版で一つ読む。キーの形式に合わない値は、無いものとして扱う。 */
export class ReadSystemProcedure {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<ProcedureDefinitionEntity | null | Error> {
    if (!ProcedureKeyValue.isValid(props.key)) {
      return null
    }

    return new SystemProcedureRepository(this.c).find(props.key)
  }
}

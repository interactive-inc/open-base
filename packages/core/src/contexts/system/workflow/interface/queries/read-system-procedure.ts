import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ProcedureDefinitionEntity } from "@open-base/core/system/workflow/domain/entities/procedure-definition.entity"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/system-procedure.repository"
import { procedureKeySchema } from "@open-base/core/system/workflow/lib/procedure-key"

type Props = Readonly<{
  key: string
}>

/** 手続きの定義を、今の版で一つ読む。キーの形式に合わない値は、無いものとして扱う。 */
export class ReadSystemProcedure {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<ProcedureDefinitionEntity | null | Error> {
    const key = procedureKeySchema.safeParse(props.key)

    if (!key.success) {
      return null
    }

    return new SystemProcedureRepository(this.c).find(key.data)
  }
}

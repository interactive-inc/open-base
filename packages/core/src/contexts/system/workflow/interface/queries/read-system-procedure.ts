import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/workflow/system-procedure.repository"
import type { ProcedureKey } from "@open-base/core/system/workflow/lib/cases/procedure-key"

type Props = Readonly<{
  key: ProcedureKey
}>

/** 手続きの定義を、今の版で一つ読む。 */
export class ReadSystemProcedure {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new SystemProcedureRepository(this.c).find(props.key)
  }
}

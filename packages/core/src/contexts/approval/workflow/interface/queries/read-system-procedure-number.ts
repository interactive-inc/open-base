import type { ProcedureKeyValue } from "@open-base/core/approval/workflow/domain/values/procedure-key.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProcedureRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/system-procedure.repository"

type Props = Readonly<{
  key: ProcedureKeyValue["value"]
}>

/** 手続きに振られた、版が変わっても同じ番号を読む。 */
export class ReadSystemProcedureNumber {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new SystemProcedureRepository(this.c).findNumber(props.key)
  }
}

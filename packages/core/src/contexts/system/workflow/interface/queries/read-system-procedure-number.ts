import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/system-procedure.repository"
import type { ProcedureKey } from "@open-base/core/system/workflow/lib/procedure-key"

type Props = Readonly<{
  key: ProcedureKey
}>

/** 手続きに振られた、版が変わっても同じ番号を読む。 */
export class ReadSystemProcedureNumber {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new SystemProcedureRepository(this.c).findNumber(props.key)
  }
}

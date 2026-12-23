import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/system-procedure.repository"
import type { ProcedureKey } from "@open-base/core/system/workflow/lib/procedure-key"

type Props = Readonly<{
  key: ProcedureKey
  expectedRevision: number
  retiredAt: Date
}>

/** 確認した版の手続きを廃止する。無ければ NotFoundError、版が変わっていれば ConflictError を返す。 */
export class RetireSystemProcedure {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new SystemProcedureRepository(this.c).retire({
      key: props.key,
      expectedRevision: props.expectedRevision,
      retiredAt: props.retiredAt,
    })
  }
}

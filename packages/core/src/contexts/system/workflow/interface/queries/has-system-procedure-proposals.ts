import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/system-procedure.repository"
import type { ProcedureKey } from "@open-base/core/system/workflow/lib/procedure-key"

type Props = Readonly<{
  key: ProcedureKey
}>

/** 手続きを使った提案が一件でもあるかを答える。 */
export class HasSystemProcedureProposals {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new SystemProcedureRepository(this.c).hasProposals(props.key)
  }
}

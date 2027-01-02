import type { ProcedureKeyValue } from "@open-base/core/approval/workflow/domain/values/procedure-key.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemProcedureRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/system-procedure.repository"

type Props = Readonly<{
  key: ProcedureKeyValue["value"]
}>

/** 手続きを使った提案が一件でもあるかを答える。 */
export class HasSystemProcedureProposals {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new SystemProcedureRepository(this.c).hasProposals(props.key)
  }
}

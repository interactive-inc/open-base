import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { SystemWorkflowWriter } from "@open-base/core/system/workflow/interface/ports/system-workflow-writer"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"

type Deps = Readonly<{ writer: SystemWorkflowWriter }>

type Props = Readonly<{
  number: number
  createdByAccountId: AccountId
  cancelledAt: Date
}>

/** 提案本文と判断履歴を消さず、現在の未完了Caseだけを取り消す。 */
export class CancelSystemProcedure {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(
    props: Props,
  ): Promise<true | "not_found" | "not_pending" | InvalidSystemWorkflowError | Error> {
    if (
      !Number.isSafeInteger(props.number) ||
      props.number <= 0 ||
      !Number.isFinite(props.cancelledAt.getTime())
    ) {
      return new InvalidSystemWorkflowError("invalid_shape")
    }

    return this.deps.writer.cancel(props)
  }
}

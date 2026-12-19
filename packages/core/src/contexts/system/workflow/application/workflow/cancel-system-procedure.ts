import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import type { SystemWorkflowWriter } from "@open-base/core/system/workflow/domain/definitions/workflow/system-workflow-writer.definition"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"

type CancelSystemProcedureContext = SystemWorkflowWriter
type Context = CancelSystemProcedureContext

/** 提案本文と判断履歴を消さず、現在の未完了Caseだけを取り消す。 */
export class CancelSystemProcedure {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async run(
    input: Readonly<{
      number: number
      createdByAccountId: AccountId
      cancelledAt: Date
    }>,
  ): Promise<true | "not_found" | "not_pending" | InvalidSystemWorkflowError | Error> {
    if (
      !Number.isSafeInteger(input.number) ||
      input.number <= 0 ||
      !Number.isFinite(input.cancelledAt.getTime())
    ) {
      return new InvalidSystemWorkflowError("invalid_shape")
    }

    return this.c.cancel(input)
  }
}

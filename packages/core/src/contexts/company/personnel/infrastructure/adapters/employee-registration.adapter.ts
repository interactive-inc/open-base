import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConflictError, ForbiddenError, UnexpectedError } from "@open-base/core/lib/errors"
import { isAbortedByGuard } from "@open-base/core/company/personnel/infrastructure/lib/is-aborted-by-guard"

/** 入社発令と、Account、Identity、Role、対応付け、招待を一つのD1 batchで保存する。 */
export class EmployeeRegistrationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async write(
    statements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<null | ConflictError | ForbiddenError | UnexpectedError> {
    try {
      const executions = await this.c.env.DB.batch([...statements])

      return executions.some((execution) => !execution.success)
        ? new UnexpectedError("従業員登録transactionが完了しませんでした")
        : null
    } catch (cause) {
      if (isAbortedByGuard(cause)) {
        return new ConflictError(
          "登録中にCompanyの状態が変更されました",
          "employee_registration_conflict",
        )
      }

      const message = cause instanceof Error ? cause.message : String(cause)

      if (message.includes("UNIQUE constraint")) {
        return new ConflictError("employee code or email already exists", "employee_code_conflict")
      }

      if (message.includes("integer overflow")) {
        return new ForbiddenError("登録中に権限が変更されました", "forbidden")
      }

      return new UnexpectedError("従業員を登録できません", { cause })
    }
  }
}

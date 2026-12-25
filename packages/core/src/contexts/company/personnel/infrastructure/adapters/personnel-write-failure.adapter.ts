import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  CompanyConflictError,
  type CompanyOperationError,
  CompanyResourceValidationError,
  CompanyUnexpectedError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"

const conflictMessages = [
  /malformed JSON/,
  /\borganization revision conflict\b/,
  /\bcompany_(?:resource_)?revision_conflict\b/,
  /\bworkflow_(?:case_changed|account_unavailable)\b/,
]

/** 人事の書き込みをD1が拒否した理由を見分ける。D1は元の失敗をcauseに包むので、最後までたどる。 */
export class PersonnelWriteFailureAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 同時に更新された記録を守る文が、意図して取り消したbatchか。 */
  isConflict(failure: unknown): boolean {
    const visited = new Set<Error>()
    let current = failure

    while (current instanceof Error && !visited.has(current)) {
      const message = current.message

      if (conflictMessages.some((pattern) => pattern.test(message))) {
        return true
      }

      visited.add(current)
      current = current.cause
    }

    return false
  }

  /** 台帳が保存の前に断った理由を、人事発令の失敗にする。 */
  refusal(failure: Error): CompanyOperationError {
    if (failure instanceof CompanyConflictError) {
      return new CompanyConflictError("人事情報が同時に更新されました", "personnel_action_stale", {
        cause: failure,
      })
    }

    if (!(failure instanceof CompanyResourceValidationError)) {
      return new CompanyUnexpectedError("人事発令の公開履歴を準備できません", { cause: failure })
    }

    return failure.code === "employer_not_covered"
      ? new CompanyValidationError(
          "雇用期間を覆う雇用主法人を確認できません",
          "invalid_employment_employer",
          { cause: failure },
        )
      : failure.code === "hierarchy_cycle"
        ? new CompanyConflictError("上司関係が循環しています", "manager_cycle", { cause: failure })
        : new CompanyConflictError(
            "発令の後の参照先、期間、指揮命令が整合しません",
            "personnel_action_invalid_transition",
            { cause: failure },
          )
  }
}

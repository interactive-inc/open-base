import type { Context } from "@open-base/core/lib/database/execution-context"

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
    return this.hasMessage(failure, conflictMessages)
  }

  /** 雇用主の期間の不整合による拒否か。通信障害や競合と区別する。 */
  isEmployerReferenceInvalid(failure: unknown): boolean {
    return this.hasMessage(failure, [/company_employment_employer_reference_invalid/])
  }

  private hasMessage(failure: unknown, patterns: ReadonlyArray<RegExp>): boolean {
    const visited = new Set<Error>()
    let current = failure

    while (current instanceof Error && !visited.has(current)) {
      const message = current.message

      if (patterns.some((pattern) => pattern.test(message))) {
        return true
      }

      visited.add(current)
      current = current.cause
    }

    return false
  }
}

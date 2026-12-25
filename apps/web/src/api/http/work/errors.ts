import { SystemHTTPException } from "@/api/http/system/errors"
import { AuthorizationRecheckFailureValue } from "@open-base/core/system/authorization/domain/values/authorization-recheck-failure.value"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

/** 作業の失敗をHTTPの応答にする。読み書きと同じバッチの確かめが、主体の資格か再認証を断った失敗は403にする。 */
export class SystemWorkItemHttpError extends SystemHTTPException {
  constructor(cause: SystemWorkItemError) {
    const statuses = {
      invalid: 400,
      too_large: 413,
      forbidden: 403,
      not_found: 404,
      conflict: 409,
      unavailable: 503,
      approved: 409,
      referenced: 409,
    } as const

    const recheck = new AuthorizationRecheckFailureValue({ cause })

    const error =
      recheck.rejects("read") || recheck.rejects("human")
        ? new SystemWorkItemError("forbidden", cause)
        : cause

    super({
      status: statuses[error.kind],
      code: error.message,
      detail: error.message,
      cause: error,
    })
  }
}

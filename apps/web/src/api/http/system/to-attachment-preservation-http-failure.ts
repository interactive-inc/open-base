import { AuthorizationRecheckFailureValue } from "@open-base/core/access/authorization/domain/values/authorization-recheck-failure.value"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { SystemHTTPExceptionProps } from "@/api/http/system/errors"

/** 保全の入力・競合・現在の資格の失敗を公開APIの結果へ変換する。 */
export function toAttachmentPreservationHttpFailure(
  cause: Error | "forbidden",
): SystemHTTPExceptionProps {
  if (
    cause === "forbidden" ||
    new AuthorizationRecheckFailureValue({ cause }).rejects("human") ||
    new AuthorizationRecheckFailureValue({ cause }).rejects("read")
  ) {
    return {
      status: 403,
      code: "forbidden",
      detail: "保全を操作する権限がありません",
      cause,
    }
  }
  if (cause instanceof ConflictError) {
    return { status: 409, code: cause.code, detail: cause.message, cause }
  }
  if (cause instanceof NotFoundError) {
    return { status: 404, code: cause.code, detail: cause.message, cause }
  }
  if (cause instanceof SystemAttachmentError && cause.kind === "validation") {
    return { status: 400, code: cause.code, detail: cause.message, cause }
  }
  return {
    status: 503,
    code: "preservation_unavailable",
    detail: "保全の処理を完了できません",
    cause,
  }
}

import { AuthorizationRecheckFailureValue } from "@open-base/core/access/authorization/domain/values/authorization-recheck-failure.value"
import { HTTPException } from "hono/http-exception"

/** 同じバッチの権限確認が拒否した場合だけ、権限不足として返す。 */
export function rethrowRoutineFailure(cause: unknown): never {
  if (new AuthorizationRecheckFailureValue({ cause }).rejects("read")) {
    throw new HTTPException(403, { cause })
  }
  throw cause
}

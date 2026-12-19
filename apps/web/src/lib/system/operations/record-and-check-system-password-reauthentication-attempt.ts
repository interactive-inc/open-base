import type {
  SystemClockContext,
  SystemDatabaseContext,
} from "@open-base/core/lib/database/execution-context"
import { LoginRateLimitAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/login-rate-limit.adapter"

/** 認証済みAccountのパスワード再入力を記録し、ログインとは別のAccount単位の上限を判定する。 */
export function recordAndCheckSystemPasswordReauthenticationAttempt(
  context: SystemDatabaseContext & SystemClockContext,
  props: Readonly<{ accountId: string; now?: number }>,
) {
  return new LoginRateLimitAdapter(context).recordAndCheckPasswordReauthentication(props)
}

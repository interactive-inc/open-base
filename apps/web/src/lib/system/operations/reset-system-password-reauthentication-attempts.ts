import type {
  SystemClockContext,
  SystemDatabaseContext,
} from "@open-base/core/lib/database/execution-context"
import { LoginRateLimitAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/login-rate-limit.adapter"

/** パスワード再入力に成功したAccountの試行記録を消す。 */
export function resetSystemPasswordReauthenticationAttempts(
  context: SystemDatabaseContext & SystemClockContext,
  accountId: string,
) {
  return new LoginRateLimitAdapter(context).resetPasswordReauthentication({ accountId })
}

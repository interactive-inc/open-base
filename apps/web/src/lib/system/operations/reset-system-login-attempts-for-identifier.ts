import type {
  SystemClockContext,
  SystemDatabaseContext,
} from "@open-base/core/lib/database/execution-context"
import { LoginRateLimitAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/login-rate-limit.adapter"

/** 成功したログイン識別子の試行記録を消す。 */
export function resetSystemLoginAttemptsForIdentifier(
  context: SystemDatabaseContext & SystemClockContext,
  identifier: string,
) {
  return new LoginRateLimitAdapter(context).resetForIdentifier({ identifier })
}

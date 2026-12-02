import type {
  SystemClockContext,
  SystemDatabaseContext,
} from "@system/configuration/system-context"
import { LoginRateLimitAdapter } from "@system/infrastructure/adapters/auth/login-rate-limit.adapter"

/** 最長の認証試行窓を過ぎた記録を削除し、削除件数か失敗を定期処理へ返す。 */
export function pruneExpiredSystemAuthenticationAttempts(
  context: SystemDatabaseContext & SystemClockContext,
): Promise<number | Error> {
  return new LoginRateLimitAdapter(context).pruneExpired()
}

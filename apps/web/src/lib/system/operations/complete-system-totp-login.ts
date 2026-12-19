import { CompleteSystemTotpLogin } from "@open-base/core/system/identity/application/auth/complete-system-totp-login"
import type {
  SystemClockContext,
  SystemD1Context,
  SystemDatabaseContext,
} from "@open-base/core/lib/database/execution-context"

/** challenge とワンタイムコード（または復旧コード）を確かめ、ログインの 2 段目を終える。 */
export function completeSystemTotpLogin(
  context: SystemD1Context & SystemDatabaseContext & SystemClockContext,
  input: Readonly<{ challenge: string; code: string; keyMaterial: string }>,
) {
  return new CompleteSystemTotpLogin(context).execute(input)
}

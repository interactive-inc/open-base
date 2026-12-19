import { ResetPassword } from "@open-base/core/system/identity/application/auth/reset-password"
import type {
  SystemClockContext,
  SystemD1Context,
} from "@open-base/core/lib/database/execution-context"
import type {
  SystemPasswordHashContext,
  SystemRequestAuditContext,
} from "@open-base/core/system/identity/configuration/system-context"

/** 有効なchallengeを消費し、passwordとtoken versionを監査とともに更新する。 */
export function resetSystemAccountPassword(
  context: SystemD1Context &
    SystemClockContext &
    SystemPasswordHashContext &
    SystemRequestAuditContext,
  input: Readonly<{ rawToken: string; newPassword: string }>,
) {
  return new ResetPassword(context).execute(input)
}

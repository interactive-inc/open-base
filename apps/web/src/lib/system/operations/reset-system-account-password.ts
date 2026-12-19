import { ResetPassword } from "@/contexts/system/identity/application/auth/reset-password"
import type { SystemClockContext, SystemD1Context } from "@/lib/database/execution-context"
import type {
  SystemPasswordHashContext,
  SystemRequestAuditContext,
} from "@/contexts/system/identity/configuration/system-context"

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

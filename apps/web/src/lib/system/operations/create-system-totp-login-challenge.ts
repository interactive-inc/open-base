import { CreateSystemTotpLoginChallenge } from "@/contexts/system/identity/application/auth/create-system-totp-login-challenge"
import type { SystemClockContext, SystemD1Context } from "@/lib/database/execution-context"
import type { AccountId } from "@/contexts/system/identity/domain/schemas/iam/account-id.schema"

/** パスワードを確かめた Account に、ワンタイムコードを待つ短命の challenge を発行する。 */
export function createSystemTotpLoginChallenge(
  context: SystemD1Context & SystemClockContext,
  input: Readonly<{ accountId: AccountId; tokenVersion: number }>,
) {
  return new CreateSystemTotpLoginChallenge(context).execute(input)
}

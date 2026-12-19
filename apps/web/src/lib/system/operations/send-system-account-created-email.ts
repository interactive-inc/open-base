import type { SystemEmailContext } from "@open-base/core/system/identity/configuration/system-context"
import { AccountCreatedEmailAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/account-created-email.adapter"

/** 新規Accountのpassword設定案内を送る。 */
export function sendSystemAccountCreatedEmail(
  context: SystemEmailContext,
  props: Readonly<{ to: string; origin: string; token: string }>,
) {
  return new AccountCreatedEmailAdapter(context).send(props)
}

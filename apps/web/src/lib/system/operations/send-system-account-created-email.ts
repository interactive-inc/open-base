import type { SystemEmailContext } from "@/contexts/system/identity/configuration/system-context"
import { AccountCreatedEmailAdapter } from "@/contexts/system/identity/infrastructure/adapters/auth/account-created-email.adapter"

/** 新規Accountのpassword設定案内を送る。 */
export function sendSystemAccountCreatedEmail(
  context: SystemEmailContext,
  props: Readonly<{ to: string; origin: string; token: string }>,
) {
  return new AccountCreatedEmailAdapter(context).send(props)
}

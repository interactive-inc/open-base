import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"

/** 認証を終えた機械主体と、使った資格情報の版。 */
export type SystemMachineOperationActor = Readonly<{
  accountId: AccountIdValue["value"]
  tokenVersion: number
  credentialId: string
  issuedAtMs: number
}>

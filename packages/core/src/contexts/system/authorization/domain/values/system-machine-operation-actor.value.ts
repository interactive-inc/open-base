import type { AccountId } from "@open-base/core/system/identity/lib/account-id"

/** 認証を終えた機械主体と、使った資格情報の版。 */
export type SystemMachineOperationActor = Readonly<{
  accountId: AccountId
  tokenVersion: number
  credentialId: string
  issuedAtMs: number
}>

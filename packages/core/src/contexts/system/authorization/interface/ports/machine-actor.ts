import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

export type SystemMachineOperationActor = Readonly<{
  accountId: AccountId
  tokenVersion: number
  credentialId: string
  issuedAtMs: number
}>

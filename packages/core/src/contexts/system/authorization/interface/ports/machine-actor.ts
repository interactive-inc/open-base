import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"

export type SystemMachineOperationActor = Readonly<{
  accountId: AccountId
  tokenVersion: number
  credentialId: string
  issuedAtMs: number
}>

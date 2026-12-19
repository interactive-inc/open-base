import type { AccountId } from "@/contexts/system/identity/domain/schemas/iam/account-id.schema"

export type SystemMachineOperationActor = Readonly<{
  accountId: AccountId
  tokenVersion: number
  credentialId: string
  issuedAtMs: number
}>

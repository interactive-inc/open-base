import { createContext } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { ReadAccessTokenState } from "@open-base/core/system/identity/interface/queries/read-access-token-state"

/** 検証済みtokenのAccountと現在の失効状態を照合する。 */
export function resolveSystemAccessTokenState(
  database: D1Database,
  input: Readonly<{
    accountId: AccountId
    tokenVersion: number
    issuedAtMs: number
    machineCredentialId?: string
    sessionFamilyId: string | null
    at: Date
  }>,
) {
  return new ReadAccessTokenState(createContext(database)).resolve(input)
}

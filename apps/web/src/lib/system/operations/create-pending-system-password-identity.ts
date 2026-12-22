import { createContext } from "@open-base/core/lib/database/execution-context"
import type { PasswordResetTokenHash } from "@open-base/core/system/identity/lib/authentication/password-reset-token-hash"
import { CreatePendingSystemPasswordIdentityAdapter } from "@open-base/core/system/identity/infrastructure/adapters/identity/create-pending-system-password-identity.adapter"

/** 未設定password Identityと設定challengeを監査とともに作成する。 */
export function createPendingSystemPasswordIdentity(
  database: D1Database,
  input: Readonly<{
    actorAccountId: string
    accountId: string
    email: string
    pendingPasswordHash: string
    tokenHash: PasswordResetTokenHash
    now: Date
    expiresAt: Date
    metadataJson: string | null
  }>,
) {
  return new CreatePendingSystemPasswordIdentityAdapter(
    createContext(database),
  ).createPendingSystemPasswordIdentity(input)
}

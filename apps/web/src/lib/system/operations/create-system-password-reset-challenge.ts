import { createContext } from "@open-base/core/lib/database/execution-context"
import type { PasswordResetTokenHash } from "@open-base/core/system/identity/lib/authentication/password-reset-token-hash"
import { CreateSystemPasswordResetChallengeAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/create-system-password-reset-challenge.adapter"

/** password設定用challengeを監査とともに作成する。 */
export function createSystemPasswordResetChallenge(
  database: D1Database,
  input: Readonly<{
    actorAccountId: string | null
    id: string
    tokenHash: PasswordResetTokenHash
    accountId: string
    identityId: string
    createdAt: Date
    expiresAt: Date
    metadataJson: string | null
  }>,
) {
  return new CreateSystemPasswordResetChallengeAdapter(
    createContext(database),
  ).createSystemPasswordResetChallenge(input)
}

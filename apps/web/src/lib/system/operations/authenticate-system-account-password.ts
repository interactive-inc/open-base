import type { SystemDatabase } from "@open-base/core/lib/database/execution-context"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"
import {
  SystemPasswordCredentialAdapter,
  type SystemPasswordMaterialService,
} from "@open-base/core/system/identity/infrastructure/adapters/auth/system-password-credential.adapter"
import { decoySystemPasswordHash } from "@open-base/core/system/identity/lib/auth/decoy-system-password-hash"
import { passwordHashNeedsRehash } from "@open-base/core/system/identity/lib/auth/password-hash-needs-rehash"

/**
 * 認証済みAccountのpasswordを、そのAccountの有効なpassword credentialのどれかと照合する。
 * 認証できた場合は一致したIdentityを返す。
 */
export function authenticateSystemAccountPassword(
  database: SystemDatabase,
  command: Readonly<{ accountId: AccountId; password: string; now: Date }>,
  verify: SystemPasswordMaterialService["verify"],
) {
  return new SystemPasswordCredentialAdapter({ database }).authenticateAccount(command, {
    dummyHash: decoySystemPasswordHash,
    needsRehash: (passwordHash) => passwordHashNeedsRehash(passwordHash),
    verify,
  })
}

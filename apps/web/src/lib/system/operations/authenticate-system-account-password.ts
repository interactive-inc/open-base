import type { SystemDatabase } from "@/lib/database/execution-context"
import type { AccountId } from "@/contexts/system/identity/domain/schemas/iam/account-id.schema"
import {
  SystemPasswordCredentialAdapter,
  type SystemPasswordMaterialService,
} from "@/contexts/system/identity/infrastructure/adapters/auth/system-password-credential.adapter"
import { decoySystemPasswordHash } from "@/contexts/system/identity/lib/auth/decoy-system-password-hash"
import { passwordHashNeedsRehash } from "@/contexts/system/identity/lib/auth/password-hash-needs-rehash"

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

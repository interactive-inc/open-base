import type { SystemDatabase } from "@open-base/core/lib/database/execution-context"
import type { IdentitySubject } from "@open-base/core/system/identity/domain/schemas/identity/identity-subject.schema"
import {
  SystemPasswordCredentialAdapter,
  type SystemPasswordMaterialService,
} from "@open-base/core/system/identity/infrastructure/adapters/auth/system-password-credential.adapter"

/** Identityのpasswordを現在のcredentialと照合する。 */
export function authenticateSystemPassword(
  database: SystemDatabase,
  command: Readonly<{ subject: IdentitySubject; password: string; now: Date }>,
  passwordMaterialService: SystemPasswordMaterialService,
) {
  return new SystemPasswordCredentialAdapter({ database }).authenticate(
    command,
    passwordMaterialService,
  )
}

import { zIdentityId } from "@open-base/core/system/identity/lib/authentication/identity-id"
import { identitySubjectSchema } from "@open-base/core/system/identity/lib/authentication/identity-subject"
import { identityProviderSchema } from "@open-base/core/system/identity/lib/authentication/identity-provider"
import { EmailValue } from "@open-base/core/system/identity/domain/values/identity/email.value"

const contract = Object.freeze({
  id: zIdentityId,
  subject: identitySubjectSchema,
  provider: identityProviderSchema,
  email: EmailValue.schema,
})

/** Identityの識別子と連絡先を境界で検証するための公開contract。 */
export function readSystemIdentityInputContract() {
  return contract
}

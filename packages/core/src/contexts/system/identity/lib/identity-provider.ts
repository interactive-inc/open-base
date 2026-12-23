import { z } from "zod"

export type IdentityProvider = z.infer<typeof identityProviderSchema>

/** Identity bindingの認証方式。未知providerはcodeとmigrationなしに受理しない。 */
export const identityProviderSchema = z.enum(["password", "passkey", "google", "github", "oidc"])

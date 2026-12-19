import { JwtSecretMissingApplicationError } from "@/contexts/system/identity/application/errors"

export function createSystemMissingJwtSecretError(
  ...input: ConstructorParameters<typeof JwtSecretMissingApplicationError>
) {
  return new JwtSecretMissingApplicationError(...input)
}

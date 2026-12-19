import { ApplicationUnauthorizedError } from "@/contexts/system/identity/application/errors"

export function createSystemUnauthorizedError(
  ...input: ConstructorParameters<typeof ApplicationUnauthorizedError>
) {
  return new ApplicationUnauthorizedError(...input)
}

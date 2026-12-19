import { ApplicationUnauthorizedError } from "@open-base/core/system/identity/application/errors"

export function createSystemUnauthorizedError(
  ...input: ConstructorParameters<typeof ApplicationUnauthorizedError>
) {
  return new ApplicationUnauthorizedError(...input)
}

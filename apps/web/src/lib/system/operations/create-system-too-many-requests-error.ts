import { ApplicationTooManyRequestsError } from "@open-base/core/system/identity/application/errors"

export function createSystemTooManyRequestsError(
  ...input: ConstructorParameters<typeof ApplicationTooManyRequestsError>
) {
  return new ApplicationTooManyRequestsError(...input)
}

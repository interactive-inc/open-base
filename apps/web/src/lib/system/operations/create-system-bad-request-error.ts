import { ApplicationBadRequestError } from "@open-base/core/system/identity/application/errors"

export function createSystemBadRequestError(
  ...input: ConstructorParameters<typeof ApplicationBadRequestError>
) {
  return new ApplicationBadRequestError(...input)
}

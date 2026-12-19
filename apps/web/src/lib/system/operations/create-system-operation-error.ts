import { ApplicationError } from "@open-base/core/system/identity/application/errors"

export function createSystemOperationError(
  ...input: ConstructorParameters<typeof ApplicationError>
) {
  return new ApplicationError(...input)
}

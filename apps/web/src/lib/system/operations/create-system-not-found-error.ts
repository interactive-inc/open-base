import { ApplicationNotFoundError } from "@open-base/core/system/identity/application/errors"

export function createSystemNotFoundError(
  ...input: ConstructorParameters<typeof ApplicationNotFoundError>
) {
  return new ApplicationNotFoundError(...input)
}

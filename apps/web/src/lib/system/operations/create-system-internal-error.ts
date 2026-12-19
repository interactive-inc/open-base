import { ApplicationInternalError } from "@open-base/core/system/identity/application/errors"

export function createSystemInternalError(
  ...input: ConstructorParameters<typeof ApplicationInternalError>
) {
  return new ApplicationInternalError(...input)
}

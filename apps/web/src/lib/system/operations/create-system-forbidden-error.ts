import { ApplicationForbiddenError } from "@open-base/core/system/identity/application/errors"

export function createSystemForbiddenError(
  ...input: ConstructorParameters<typeof ApplicationForbiddenError>
) {
  return new ApplicationForbiddenError(...input)
}

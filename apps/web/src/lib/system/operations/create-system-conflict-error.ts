import { ApplicationConflictError } from "@open-base/core/system/identity/application/errors"

export function createSystemConflictError(
  ...input: ConstructorParameters<typeof ApplicationConflictError>
) {
  return new ApplicationConflictError(...input)
}

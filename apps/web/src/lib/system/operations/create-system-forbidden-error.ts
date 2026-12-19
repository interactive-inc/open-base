import { ApplicationForbiddenError } from "@/contexts/system/identity/application/errors"

export function createSystemForbiddenError(
  ...input: ConstructorParameters<typeof ApplicationForbiddenError>
) {
  return new ApplicationForbiddenError(...input)
}

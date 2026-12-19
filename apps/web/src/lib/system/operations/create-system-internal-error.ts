import { ApplicationInternalError } from "@/contexts/system/identity/application/errors"

export function createSystemInternalError(
  ...input: ConstructorParameters<typeof ApplicationInternalError>
) {
  return new ApplicationInternalError(...input)
}

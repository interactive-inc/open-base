import { ApplicationConflictError } from "@/contexts/system/identity/application/errors"

export function createSystemConflictError(
  ...input: ConstructorParameters<typeof ApplicationConflictError>
) {
  return new ApplicationConflictError(...input)
}

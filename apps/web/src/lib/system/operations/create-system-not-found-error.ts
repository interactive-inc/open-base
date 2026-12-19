import { ApplicationNotFoundError } from "@/contexts/system/identity/application/errors"

export function createSystemNotFoundError(
  ...input: ConstructorParameters<typeof ApplicationNotFoundError>
) {
  return new ApplicationNotFoundError(...input)
}

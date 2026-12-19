import { ApplicationBadRequestError } from "@/contexts/system/identity/application/errors"

export function createSystemBadRequestError(
  ...input: ConstructorParameters<typeof ApplicationBadRequestError>
) {
  return new ApplicationBadRequestError(...input)
}

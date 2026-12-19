import { ApplicationTooManyRequestsError } from "@/contexts/system/identity/application/errors"

export function createSystemTooManyRequestsError(
  ...input: ConstructorParameters<typeof ApplicationTooManyRequestsError>
) {
  return new ApplicationTooManyRequestsError(...input)
}

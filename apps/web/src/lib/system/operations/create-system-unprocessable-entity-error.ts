import { ApplicationUnprocessableEntityError } from "@/contexts/system/identity/application/errors"

export function createSystemUnprocessableEntityError(
  ...input: ConstructorParameters<typeof ApplicationUnprocessableEntityError>
) {
  return new ApplicationUnprocessableEntityError(...input)
}

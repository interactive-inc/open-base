import {
  PersonRegistrationEntity,
  type PersonRegistrationOutcome,
} from "@open-base/core/external/person/domain/entities/person-registration.entity"

export function receiptOf(
  request: Readonly<{ key: string; digest: string }>,
  personId: string,
  revision: number,
  outcome: PersonRegistrationOutcome,
) {
  return new PersonRegistrationEntity({
    idempotencyKey: request.key,
    requestDigest: request.digest,
    personId,
    revision,
    outcome,
  })
}

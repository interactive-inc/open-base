import {
  OrganizationRegistrationEntity,
  type OrganizationRegistrationOutcome,
} from "@open-base/core/external/organization/domain/entities/organization-registration.entity"

export function receiptOf(
  request: Readonly<{ key: string; digest: string }>,
  organizationId: string,
  revision: number,
  outcome: OrganizationRegistrationOutcome,
) {
  return new OrganizationRegistrationEntity({
    idempotencyKey: request.key,
    requestDigest: request.digest,
    organizationId,
    revision,
    outcome,
  })
}

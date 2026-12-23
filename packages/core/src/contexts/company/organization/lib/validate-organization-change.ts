import { applyOrganizationWorkforceChanges } from "@open-base/core/company/organization/lib/apply-organization-workforce-changes"
import { OrganizationChangeValidationError } from "@open-base/core/company/organization/domain/errors"
import type {
  OrganizationChangeSet,
  OrganizationUnitSnapshotReadResult,
  ValidateOrganizationChangeResult,
  WorkforceSnapshotReadResult,
} from "@open-base/core/company/organization/domain/values/organization-change.value"
import { ReplaceOrganizationChangePeriodsService } from "@open-base/core/company/organization/domain/services/replace-organization-change-periods.service"
import { ValidateOrganizationChangeService } from "@open-base/core/company/organization/domain/services/validate-organization-change.service"
import { ValidateOrganizationUnitSnapshotService } from "@open-base/core/company/organization/domain/services/validate-organization-unit-snapshot.service"
import { ValidateWorkforceSchedulesService } from "@open-base/core/company/organization/domain/services/validate-workforce-schedules.service"

type Props = Readonly<{
  change: OrganizationChangeSet
  organization: OrganizationUnitSnapshotReadResult
  workforce: WorkforceSnapshotReadResult
}>

/** 読み取った組織と従業員の状態に変更を当てはめ、変更後の組織が成り立つかを確かめる。 */
export function validateOrganizationChange(props: Props): ValidateOrganizationChangeResult {
  const validation = new ValidateOrganizationChangeService()
  const changes = validation.validateRequest(props.change)

  if (changes instanceof OrganizationChangeValidationError) {
    return { kind: "invalid", error: changes }
  }

  if (!props.organization.ok) {
    return { kind: "unavailable", cause: props.organization.cause }
  }

  if (!props.workforce.ok) {
    return { kind: "unavailable", cause: props.workforce.cause }
  }

  if (props.organization.snapshot.revision !== props.change.expectedRevision) {
    return { kind: "conflict", actualRevision: props.organization.snapshot.revision }
  }

  const identityError = validation.validateIdentities(
    props.organization.snapshot.units,
    props.change,
  )

  if (identityError !== null) {
    return { kind: "invalid", error: identityError }
  }

  const units = new ReplaceOrganizationChangePeriodsService().replace(
    props.organization.snapshot.units,
    props.change.unitPeriods,
  )

  if (units instanceof OrganizationChangeValidationError) {
    return { kind: "invalid", error: units }
  }

  const organizationError = new ValidateOrganizationUnitSnapshotService().validate({
    revision: props.change.expectedRevision + changes,
    asOf: props.change.asOf,
    units,
  })

  if (organizationError !== null) {
    return {
      kind: "invalid",
      error: new OrganizationChangeValidationError("invalid_organization"),
    }
  }

  const schedules = applyOrganizationWorkforceChanges(props.workforce.schedules, props.change)

  if (schedules instanceof OrganizationChangeValidationError) {
    return { kind: "invalid", error: schedules }
  }

  if (
    new ValidateWorkforceSchedulesService().validate({
      schedules,
      organizationUnitPeriods: units,
    }) !== null
  ) {
    return {
      kind: "invalid",
      error: new OrganizationChangeValidationError("invalid_workforce"),
    }
  }

  return { kind: "valid", resultingRevision: props.change.expectedRevision + changes }
}

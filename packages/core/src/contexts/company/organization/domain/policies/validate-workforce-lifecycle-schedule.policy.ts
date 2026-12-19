import type {
  ValidateWorkforceLifecycleScheduleProps,
  WorkforceInvariantViolation,
} from "@open-base/core/company/organization/domain/definitions/workforce-invariant.definition"
import { validateWorkforceAssignments } from "@open-base/core/company/organization/domain/policies/validate-workforce-assignments.policy"
import { validateWorkforceEmploymentStatuses } from "@open-base/core/company/organization/domain/policies/validate-workforce-employment-statuses.policy"
import { validateWorkforceLifecycleOwner } from "@open-base/core/company/organization/domain/policies/validate-workforce-lifecycle-owner.policy"
import { validateWorkforcePeriodVersions } from "@open-base/core/company/organization/domain/policies/validate-workforce-period-versions.policy"
import { validateWorkforceResponsibilities } from "@open-base/core/company/organization/domain/policies/validate-workforce-responsibilities.policy"

export function validateWorkforceLifecycleSchedule(
  props: ValidateWorkforceLifecycleScheduleProps,
): WorkforceInvariantViolation | null {
  return (
    validateWorkforceLifecycleOwner(props.schedule) ??
    validateWorkforcePeriodVersions(props.schedule) ??
    validateWorkforceEmploymentStatuses(props.schedule) ??
    validateWorkforceAssignments(props.schedule, props.organizationUnitPeriods) ??
    validateWorkforceResponsibilities([props.schedule], props.organizationUnitPeriods)
  )
}

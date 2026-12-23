import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { type OrganizationUnitReadPort } from "@open-base/core/company/organization/domain/values/organization-change.value"
import { type OrganizationInvariantViolation } from "@open-base/core/company/organization/lib/organization-invariant"
import { ValidateOrganizationUnitSnapshotService } from "@open-base/core/company/organization/domain/services/validate-organization-unit-snapshot.service"
import {
  type WorkforceStateProps,
  WorkforceStateValue,
} from "@open-base/core/company/workforce/domain/values/workforce-state.value"
import {
  WorkforceStateResolutionError,
  WorkforceSnapshotChangedError,
} from "@open-base/core/company/workforce/domain/errors"
import { workforceLifecycle } from "@open-base/core/company/organization/lib/workforce-lifecycle"
import type { WorkforceInvariantViolation } from "@open-base/core/company/organization/lib/workforce-invariant"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import type {
  WorkforceLifecycleReadPort,
  WorkforceLifecycleReadPortResult,
} from "@open-base/core/company/workforce/interface/ports/lifecycle-read"

type ReadWorkforceStateResult =
  | Readonly<{ kind: "found"; state: WorkforceStateProps; organizationRevision: number }>
  | Readonly<{ kind: "not_found" }>
  | Readonly<{
      kind: "invalid_schedule"
      error: WorkforceStateResolutionError | WorkforceInvariantViolation
    }>
  | Readonly<{ kind: "invalid_organization"; error: OrganizationInvariantViolation }>
  | Readonly<{ kind: "unavailable"; cause: unknown }>

type Props = {
  employeeId: EmployeeId
  asOf: CalendarDate
}

/** 製品固有の永続化をportの外へ閉じ、Companyの基準日時点状態を読む。 */
export class ReadWorkforceState {
  constructor(
    private readonly ports: Readonly<{
      workforce: WorkforceLifecycleReadPort
      organization: OrganizationUnitReadPort
    }>,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadWorkforceStateResult> {
    let organization
    let loaded: WorkforceLifecycleReadPortResult

    try {
      organization = await this.ports.organization.readSnapshot(props.asOf)

      if (!organization.ok) {
        return { kind: "unavailable", cause: organization.cause }
      }

      const organizationError = new ValidateOrganizationUnitSnapshotService().validate(
        organization.snapshot,
      )

      if (organizationError !== null) {
        return { kind: "invalid_organization", error: organizationError }
      }

      loaded = await this.ports.workforce.findByEmployeeId(props.employeeId)
    } catch (cause) {
      return { kind: "unavailable", cause }
    }

    if (!loaded.ok) {
      return { kind: "unavailable", cause: loaded.cause }
    }

    if (loaded.schedule === null) {
      return { kind: "not_found" }
    }

    let currentRevision

    try {
      currentRevision = await this.ports.organization.readRevision()
    } catch (cause) {
      return { kind: "unavailable", cause }
    }

    if (!currentRevision.ok) {
      return { kind: "unavailable", cause: currentRevision.cause }
    }

    if (currentRevision.revision !== organization.snapshot.revision) {
      return { kind: "unavailable", cause: new WorkforceSnapshotChangedError() }
    }

    const scheduleError = workforceLifecycle.validateWorkforceLifecycleSchedule({
      schedule: loaded.schedule,
      organizationUnitPeriods: organization.snapshot.units,
    })

    if (scheduleError !== null) {
      return { kind: "invalid_schedule", error: scheduleError }
    }

    const state = WorkforceStateValue.resolve(loaded.schedule, props.asOf)

    return state instanceof WorkforceStateResolutionError
      ? { kind: "invalid_schedule", error: state }
      : { kind: "found", state, organizationRevision: organization.snapshot.revision }
  }
}

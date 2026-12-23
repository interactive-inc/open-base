import type { OrganizationWorkforceChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-workforce-change.entity"
import { OrganizationChangeValidationError } from "@open-base/core/company/organization/domain/errors"
import { OrganizationStructureValue } from "@open-base/core/company/organization/domain/values/organization-structure.value"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import type { OrganizationUnitSnapshotValue } from "@open-base/core/company/organization/domain/values/organization-unit-snapshot.value"
import type { WorkforceMemberValue } from "@open-base/core/company/organization/domain/values/workforce-member.value"
import { WorkforceRosterValue } from "@open-base/core/company/organization/domain/values/workforce-roster.value"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"
import { WorkforceScheduleValue } from "@open-base/core/company/workforce/domain/values/workforce-schedule.value"

type Props = Readonly<{
  change: OrganizationWorkforceChangeEntity
  organization: OrganizationUnitSnapshotValue
  members: ReadonlyArray<WorkforceMemberValue>
}>

type Result =
  | Readonly<{ kind: "valid" }>
  | Readonly<{ kind: "conflict"; actualRevision: number }>
  | Readonly<{ kind: "invalid"; error: OrganizationChangeValidationError }>

/** 読み取った組織と従業員の状態に変更を当てはめ、変更後の組織が成り立つかを確かめる。 */
export class ValidateOrganizationChangeService {
  validate(props: Props): Result {
    if (props.organization.revision !== props.change.expectedRevision) {
      return { kind: "conflict", actualRevision: props.organization.revision }
    }

    if (!this.hasKnownUnits(props)) {
      return this.invalid("invalid_identity")
    }

    const units = this.replaceUnits(props.organization.units, props.change.unitPeriods)

    if (units instanceof OrganizationChangeValidationError) {
      return { kind: "invalid", error: units }
    }

    const structure = OrganizationStructureValue.restore({
      revision: props.change.expectedRevision + props.change.periodCount,
      asOf: props.change.asOf,
      units,
    })

    if (!(structure instanceof OrganizationStructureValue)) {
      return this.invalid("invalid_organization")
    }

    const members = this.applyToMembers(props.members, props.change)

    if (members instanceof OrganizationChangeValidationError) {
      return { kind: "invalid", error: members }
    }

    if (new WorkforceRosterValue({ members, organizationUnitPeriods: units }).violation !== null) {
      return this.invalid("invalid_workforce")
    }

    return { kind: "valid" }
  }

  private invalid(code: OrganizationChangeValidationError["code"]): Result {
    return { kind: "invalid", error: new OrganizationChangeValidationError(code) }
  }

  /** 新設する組織単位は未使用のIDと期間を持ち、期間は既存か新設の組織単位だけを指す。 */
  private hasKnownUnits(props: Props): boolean {
    const currentIds = new Set(props.organization.units.map((period) => period.organizationUnitId))
    const newIds = new Set(props.change.organizationUnits.map((identity) => identity.id))
    const periodIds = new Set(props.change.unitPeriods.map((period) => period.organizationUnitId))

    return (
      [...newIds].every((id) => !currentIds.has(id) && periodIds.has(id)) &&
      [...periodIds].every((id) => currentIds.has(id) || newIds.has(id))
    )
  }

  private applyToMembers(
    members: ReadonlyArray<WorkforceMemberValue>,
    change: OrganizationWorkforceChangeEntity,
  ): ReadonlyArray<WorkforceMemberValue> | OrganizationChangeValidationError {
    const knownEmployeeIds = new Set(members.map((member) => member.employee.id))

    if (
      [...change.assignments, ...change.responsibilities].some(
        (period) => !knownEmployeeIds.has(period.employeeId),
      )
    ) {
      return new OrganizationChangeValidationError("unknown_employee")
    }

    const changed: WorkforceMemberValue[] = []

    for (const member of members) {
      const assignments = this.replaceAssignments(
        member.schedule.assignments,
        change.assignments.filter((period) => period.employeeId === member.employee.id),
      )

      if (assignments instanceof OrganizationChangeValidationError) {
        return assignments
      }

      const responsibilities = this.replaceResponsibilities(
        member.schedule.responsibilities,
        change.responsibilities.filter((period) => period.employeeId === member.employee.id),
      )

      if (responsibilities instanceof OrganizationChangeValidationError) {
        return responsibilities
      }

      changed.push(
        member.withSchedule(
          new WorkforceScheduleValue({
            employeeId: member.schedule.employeeId,
            baselineState: member.schedule.baselineState,
            employments: member.schedule.employments,
            statuses: member.schedule.statuses,
            assignments,
            responsibilities,
          }),
        ),
      )
    }

    return changed
  }

  private replaceUnits(
    current: ReadonlyArray<OrganizationUnitPeriodValue>,
    additions: ReadonlyArray<OrganizationUnitPeriodValue>,
  ) {
    return this.replace(
      current,
      additions,
      (previous, next) => previous.organizationUnitId === next.organizationUnitId,
    )
  }

  private replaceAssignments(
    current: ReadonlyArray<OrgAssignmentPeriod>,
    additions: ReadonlyArray<OrgAssignmentPeriod>,
  ) {
    return this.replace(
      current,
      additions,
      (previous, next) =>
        previous.employmentId === next.employmentId &&
        previous.employeeId === next.employeeId &&
        previous.organizationUnitId === next.organizationUnitId &&
        previous.assignmentType === next.assignmentType,
    )
  }

  private replaceResponsibilities(
    current: ReadonlyArray<OrgResponsibilityPeriod>,
    additions: ReadonlyArray<OrgResponsibilityPeriod>,
  ) {
    return this.replace(
      current,
      additions,
      (previous, next) =>
        previous.employmentId === next.employmentId &&
        previous.employeeId === next.employeeId &&
        previous.organizationUnitId === next.organizationUnitId &&
        previous.responsibilityType === next.responsibilityType,
    )
  }

  /** 期間の訂正は一つ前の版の続きに限り、期間の持ち主を変える訂正は受け付けない。 */
  private replace<TPeriod extends Readonly<{ periodId: string; revision: number }>>(
    current: ReadonlyArray<TPeriod>,
    additions: ReadonlyArray<TPeriod>,
    hasSameOwner: (previous: TPeriod, next: TPeriod) => boolean,
  ): ReadonlyArray<TPeriod> | OrganizationChangeValidationError {
    const latest = new Map(current.map((period) => [period.periodId, period]))

    for (const addition of additions) {
      const previous = latest.get(addition.periodId)

      if (
        addition.revision !== (previous?.revision ?? 0) + 1 ||
        (previous !== undefined && !hasSameOwner(previous, addition))
      ) {
        return new OrganizationChangeValidationError("invalid_revision")
      }

      latest.set(addition.periodId, addition)
    }

    return [...latest.values()]
  }
}

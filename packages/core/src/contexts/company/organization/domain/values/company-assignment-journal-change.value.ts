import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"

type CreateProps = Readonly<{
  resourceId: string
  history: ReadonlyArray<ResourceRevisionValue>
  periods: ReadonlyArray<OrgAssignmentPeriod>
}>
type Props = Readonly<{
  resources: ReadonlyArray<ResourceRevisionValue>
}>

/** 発令後の所属期間を公開履歴へ戻し、過去の境界と将来予約を保全する。 */
export class CompanyAssignmentJournalChangeValue {
  readonly resources: ReadonlyArray<ResourceRevisionValue>

  private constructor(props: Props) {
    this.resources = Object.freeze([...props.resources])
    Object.freeze(this)
  }

  static create(props: CreateProps): CompanyAssignmentJournalChangeValue | Error {
    const first = props.periods[0]

    if (first === undefined) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const history = props.history.toSorted((left, right) => left.revision - right.revision)

    if (
      history.some(
        (resource, index) =>
          resource.revision !== index + 1 ||
          resource.type !== "assignment" ||
          resource.id !== props.resourceId ||
          !new CompanyOrganizationIdValue({ id: resource.organizationId }).isDefault ||
          resource.readText("employeeId") !== first.employeeId,
      )
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    if (
      props.periods.some(
        (period) =>
          period.employeeId !== first.employeeId ||
          period.managerEmployeeId !== null ||
          (period.endsOn !== null && period.endsOn <= period.startsOn),
      )
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const boundaries = [
      ...new Set([
        ...history.map((resource) => resource.effectiveFrom),
        ...props.periods.map((period) => period.startsOn),
        ...[
          ...history.map((resource) => resource.effectiveTo),
          ...props.periods.map((period) => period.endsOn),
        ].filter((date) => date !== null),
      ]),
    ].sort()

    const resources: ResourceRevisionValue[] = []

    for (const entry of boundaries.entries()) {
      const current = history
        .filter((resource) => resource.effectiveFrom <= entry[1])
        .toSorted(
          (left, right) =>
            right.effectiveFrom.localeCompare(left.effectiveFrom) || right.revision - left.revision,
        )[0]

      const periods = props.periods.filter(
        (period) => !period.isVoid && new HalfOpenPeriod(period).containsDate(entry[1]),
      )

      if (periods.length > 1) {
        return new CompanyResourceValidationError("invalid_period")
      }

      const period = periods[0]

      const attributes = {
        ...(current?.attributes ?? history[0]?.attributes),
        employeeId: first.employeeId,
        employmentId:
          period?.employmentId ?? current?.readText("employmentId") ?? first.employmentId,
        organizationUnitId:
          period?.organizationUnitId ??
          current?.readText("organizationUnitId") ??
          first.organizationUnitId,
        assignmentType:
          period?.assignmentType ?? current?.readText("assignmentType") ?? first.assignmentType,
        positionTitle:
          period === undefined
            ? (current?.readNullableText("positionTitle") ?? first.positionTitle)
            : period.positionTitle,
      }

      const state = period === undefined ? "void" : "active"
      const end = boundaries[entry[0] + 1] ?? null
      const before = CanonicalSystemJsonValue.create(current?.attributes ?? null)
      const after = CanonicalSystemJsonValue.create(attributes)

      if (before instanceof Error || after instanceof Error) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      if (
        current?.effectiveFrom === entry[1] &&
        current.effectiveTo === end &&
        current.state === state &&
        before.toString() === after.toString()
      ) {
        continue
      }

      const resource = ResourceRevisionValue.create({
        organizationId: CompanyOrganizationIdValue.DEFAULT,
        type: "assignment",
        id: props.resourceId,
        revision: history.length + resources.length + 1,
        state,
        effectiveFrom: entry[1],
        effectiveTo: end,
        attributes,
      })

      if (resource instanceof Error) {
        return resource
      }

      resources.push(resource)
    }

    return new CompanyAssignmentJournalChangeValue({ resources })
  }
}

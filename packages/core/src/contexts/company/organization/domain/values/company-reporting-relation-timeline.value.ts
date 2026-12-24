import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { OrganizationRelation } from "@open-base/core/company/organization/domain/values/organization-relation.value"
import { ManagementGraphValue } from "@open-base/core/company/organization/domain/values/management-graph.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"

type CreateProps = Readonly<{
  history: ReadonlyArray<ResourceRevisionValue>
  corrections: ReadonlyArray<CompanyResourceCorrection>
}>

type Props = Readonly<{ relations: ReadonlyArray<OrganizationRelation> }>

/** 指揮命令の全改訂から、訂正を除いて実際に有効な期間を組み立てる。 */
export class CompanyReportingRelationTimelineValue {
  private readonly relations: ReadonlyArray<OrganizationRelation>

  private constructor(props: Props) {
    this.relations = Object.freeze(props.relations.map((relation) => Object.freeze(relation)))
    Object.freeze(this)
  }

  static create(
    props: CreateProps,
  ): CompanyReportingRelationTimelineValue | CompanyResourceValidationError {
    const organizationId = props.history[0]?.organizationId

    if (
      props.history.some(
        (resource) =>
          resource.type !== "reporting-relation" || resource.organizationId !== organizationId,
      )
    ) {
      return new CompanyResourceValidationError("invalid_organization")
    }

    const effective = CompanyResourceEffectivePeriodsValue.create({
      versions: props.history,
      corrections: props.corrections,
    })

    const relations: OrganizationRelation[] = []

    for (const period of effective.periods) {
      const employeeId = period.version.readText("employeeId")
      const managerEmployeeId = period.version.readText("managerEmployeeId")
      const organizationUnitId = period.version.readText("organizationUnitId")

      if (employeeId === null || managerEmployeeId === null || organizationUnitId === null) {
        return new CompanyResourceValidationError("invalid_organization")
      }

      relations.push({
        employeeId,
        managerEmployeeId,
        organizationUnitId,
        startsOn: period.startsOn,
        endsOn: period.endsOn,
      })
    }

    return new CompanyReportingRelationTimelineValue({ relations })
  }

  readPeriods(): ReadonlyArray<OrganizationRelation> {
    return this.relations
  }

  hasManagementCycle(additional: ReadonlyArray<OrganizationRelation> = []): boolean {
    const relations = [...this.relations, ...additional]

    const boundaries = new Set(
      relations.flatMap((relation) =>
        relation.endsOn === null ? [relation.startsOn] : [relation.startsOn, relation.endsOn],
      ),
    )

    return [...boundaries].some((date) => this.hasCycleAt(date, relations))
  }

  private hasCycleAt(date: string, relations: ReadonlyArray<OrganizationRelation>): boolean {
    return new ManagementGraphValue({
      relations: relations.filter((relation) => new HalfOpenPeriod(relation).containsDate(date)),
    }).hasCycle
  }
}

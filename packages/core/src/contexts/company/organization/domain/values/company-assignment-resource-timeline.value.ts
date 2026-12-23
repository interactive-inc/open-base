import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyResourceEffectiveHistoryValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-history.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"

/** 版の履歴の一件。訂正のために足した版は、訂正先の版の番号を持つ。 */
type AssignmentRevision = CompanyResourceDraft & Readonly<{ correctsRevision?: number | null }>

type AssignmentSegment = Readonly<
  Pick<
    OrgAssignmentPeriod,
    | "employeeId"
    | "employmentId"
    | "organizationUnitId"
    | "assignmentType"
    | "positionTitle"
    | "startsOn"
    | "endsOn"
  > & { resourceRevision: number }
>

type Props = Readonly<{
  resourceId: string
  employeeId: OrgAssignmentPeriod["employeeId"]
  revision: number
  segments: ReadonlyArray<AssignmentSegment>
}>

/** 公開所属の全改訂を、将来予約と過去訂正を保全した半開期間へ復元する。 */
export class CompanyAssignmentResourceTimelineValue {
  readonly resourceId: string
  readonly employeeId: OrgAssignmentPeriod["employeeId"]
  readonly revision: number
  readonly segments: ReadonlyArray<AssignmentSegment>

  private constructor(props: Props) {
    this.resourceId = props.resourceId
    this.employeeId = props.employeeId
    this.revision = props.revision
    this.segments = Object.freeze(props.segments.map((segment) => Object.freeze(segment)))
    Object.freeze(this)
  }

  /**
   * 訂正された版と、訂正のための取消の版は、正本の時点参照と同じ規則で有効な履歴から外す。発効日を直す
   * 訂正は訂正元と別の発効日を持つので、発効日ごとの最新の版だけで並べると訂正元の期間が残る。
   */
  static create(
    history: ReadonlyArray<AssignmentRevision>,
  ): CompanyAssignmentResourceTimelineValue | CompanyResourceValidationError {
    const ordered = history.toSorted((left, right) => left.revision - right.revision)
    const first = ordered[0]

    if (first === undefined) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    const owner = first.attributes["employeeId"]

    for (const entry of ordered.entries()) {
      if (
        entry[1].type !== "assignment" ||
        entry[1].id !== first.id ||
        entry[1].organizationId !== first.organizationId ||
        typeof entry[1].attributes["employeeId"] !== "string" ||
        entry[1].attributes["employeeId"] !== owner
      ) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      if (entry[1].revision !== entry[0] + 1) {
        return new CompanyResourceValidationError("invalid_revision")
      }
    }

    const confirmed = CompanyResourceEffectiveHistoryValue.create(ordered)

    if (confirmed instanceof Error) {
      return confirmed
    }

    const effective = confirmed.resources.toSorted((left, right) =>
      left.effectiveFrom.localeCompare(right.effectiveFrom),
    )

    const segments: AssignmentSegment[] = []

    try {
      const employeeId = WorkforceIdValue.restoreOpaque(
        "employee",
        typeof owner === "string" ? owner : "",
      )

      for (const entry of effective.entries()) {
        if (entry[1].state === "void") {
          continue
        }

        const assignmentType = entry[1].readText("assignmentType")

        if (assignmentType !== "PRIMARY" && assignmentType !== "CONCURRENT") {
          return new CompanyResourceValidationError("invalid_resource")
        }

        const nextStart = effective[entry[0] + 1]?.effectiveFrom ?? null

        segments.push({
          employeeId,
          employmentId: WorkforceIdValue.restoreOpaque(
            "employment",
            entry[1].readText("employmentId") ?? "",
          ),
          organizationUnitId: WorkforceIdValue.restoreOpaque(
            "organization_unit",
            entry[1].readText("organizationUnitId") ?? "",
          ),
          assignmentType,
          positionTitle: entry[1].readNullableText("positionTitle") ?? null,
          startsOn: entry[1].effectiveFrom,
          endsOn:
            nextStart !== null &&
            (entry[1].effectiveTo === null || nextStart < entry[1].effectiveTo)
              ? nextStart
              : entry[1].effectiveTo,
          resourceRevision: entry[1].revision,
        })
      }

      return new CompanyAssignmentResourceTimelineValue({
        resourceId: first.id,
        employeeId,
        revision: ordered.length,
        segments,
      })
    } catch {
      return new CompanyResourceValidationError("invalid_resource")
    }
  }
}

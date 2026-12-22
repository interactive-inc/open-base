import { ConflictError } from "@open-base/core/lib/errors"
import { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  personId: string
  organizationId: string
  departmentId: string | null
  title: string | null
  startsOn: string
  endsOn: string | null
  ending: { type: "left" } | { type: "transferred"; next_id: string } | { type: "unknown" } | null
  status: "active" | "voided"
  reason: string | undefined
}>

/**
 * 所属の版。人物、組織、部署は最初の版から変えない。異動は次の所属を足し、この所属の終了日と終わり方で記録する
 * ので、人物と組織の版は増えない。取り消した所属には版を足さない。
 */
export class AffiliationEntity {
  readonly id
  readonly baseRevision
  readonly personId
  readonly organizationId
  readonly departmentId
  readonly title
  readonly startsOn
  readonly endsOn
  readonly ending
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.personId = props.personId
    this.organizationId = props.organizationId
    this.departmentId = props.departmentId
    this.title = props.title
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.ending = props.ending
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: AffiliationChangeValue | null,
    input: AffiliationChangeValue,
  ): AffiliationEntity | ConflictError {
    const next = new AffiliationChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("affiliation_revision_conflict")
    }

    if (previous?.status === "voided") {
      return new ConflictError("affiliation_voided")
    }

    if (
      previous &&
      (previous.id !== next.id ||
        previous.person_id !== next.person_id ||
        previous.organization_id !== next.organization_id ||
        previous.department_id !== next.department_id)
    ) {
      return new ConflictError("affiliation_subject_fixed")
    }

    return new AffiliationEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      personId: next.person_id,
      organizationId: next.organization_id,
      departmentId: next.department_id,
      title: next.title,
      startsOn: next.starts_on,
      endsOn: next.ends_on,
      ending: next.ending,
      status: next.status,
      reason: next.reason,
    })
  }
}

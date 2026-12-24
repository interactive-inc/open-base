import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import type { EvidenceReference } from "@open-base/core/company/revision/domain/values/evidence-reference.value"
import { OrganizationChangeValidationError } from "@open-base/core/company/organization/domain/errors"
import type { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { PersonnelActionId } from "@open-base/core/company/kernel/domain/values/personnel-action-id.value"

type OrganizationUnitIdentity = Readonly<{
  id: OrganizationUnitId
  createdAt: number
}>

type Props = Readonly<{
  operationId: PersonnelActionId
  /** trigger が操作を見つけるための鍵。ID は companyOperationId(operationKey) になる */
  operationKey?: string | null
  expectedRevision: number
  asOf: CalendarDate
  recordedAt: number
  actorAccountId: string
  reason: string
  evidenceReferences: ReadonlyArray<EvidenceReference>
  organizationUnits: ReadonlyArray<OrganizationUnitIdentity>
  unitPeriods: ReadonlyArray<OrganizationUnitPeriodValue>
  assignments: ReadonlyArray<OrgAssignmentPeriod>
  responsibilities: ReadonlyArray<OrgResponsibilityPeriod>
}>

function isCanonicalText(value: string, maximumLength: number): boolean {
  return value.length >= 1 && value.length <= maximumLength && value.trim() === value
}

function freezeRecords<TValue extends object>(
  values: ReadonlyArray<TValue>,
): ReadonlyArray<Readonly<TValue>> {
  return Object.freeze(values.map((value) => Object.freeze({ ...value })))
}

/** 一つの人事操作で追記する組織・配属・責任periodを所有するEntity。 */
export class OrganizationWorkforceChangeEntity {
  readonly operationId: PersonnelActionId
  readonly operationKey: string | null
  readonly expectedRevision: number
  readonly asOf: CalendarDate
  readonly recordedAt: number
  readonly actorAccountId: string
  readonly reason: string
  readonly evidenceReferences: ReadonlyArray<EvidenceReference>
  readonly organizationUnits: ReadonlyArray<OrganizationUnitIdentity>
  readonly unitPeriods: ReadonlyArray<OrganizationUnitPeriodValue>
  readonly assignments: ReadonlyArray<OrgAssignmentPeriod>
  readonly responsibilities: ReadonlyArray<OrgResponsibilityPeriod>

  private constructor(props: Props) {
    this.operationId = props.operationId
    this.operationKey = props.operationKey ?? null
    this.expectedRevision = props.expectedRevision
    this.asOf = props.asOf
    this.recordedAt = props.recordedAt
    this.actorAccountId = props.actorAccountId
    this.reason = props.reason
    this.evidenceReferences = freezeRecords(props.evidenceReferences)
    this.organizationUnits = freezeRecords(props.organizationUnits)
    this.unitPeriods = freezeRecords(props.unitPeriods)
    this.assignments = freezeRecords(props.assignments)
    this.responsibilities = freezeRecords(props.responsibilities)
    Object.freeze(this)
  }

  /**
   * 利用者が送った操作のIDを確かめる。保存先の表が小文字の UUID（版1〜8）だけを受けるので、それ以外は保存の前に断り、
   * 利用者の入力の誤りとして返せるようにする。
   */
  static operationIdOf(value: string): PersonnelActionId | CompanyValidationError {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)) {
      return new CompanyValidationError("組織変更IDが不正です", "invalid_change")
    }

    return WorkforceIdValue.restore("personnel_action", value)
  }

  static restore(
    props: Props,
  ): OrganizationWorkforceChangeEntity | OrganizationChangeValidationError {
    const periods = [...props.unitPeriods, ...props.assignments, ...props.responsibilities]

    if (periods.length === 0) {
      return new OrganizationChangeValidationError("empty_change")
    }

    if (
      !Number.isSafeInteger(props.expectedRevision) ||
      props.expectedRevision < 0 ||
      !Number.isSafeInteger(props.recordedAt) ||
      props.recordedAt < 0 ||
      periods.some(
        (period) =>
          period.recordedByActionId !== props.operationId || period.recordedAt !== props.recordedAt,
      )
    ) {
      return new OrganizationChangeValidationError("invalid_operation")
    }

    if (
      !isCanonicalText(props.actorAccountId, 255) ||
      !isCanonicalText(props.reason, 1_000) ||
      props.evidenceReferences.length > 100 ||
      props.evidenceReferences.some(
        (reference) =>
          !isCanonicalText(reference.context, 100) ||
          !isCanonicalText(reference.kind, 100) ||
          !isCanonicalText(reference.id, 512) ||
          !isCanonicalText(reference.version, 255),
      )
    ) {
      return new OrganizationChangeValidationError("invalid_audit")
    }

    if (
      new Set(props.organizationUnits.map((identity) => identity.id)).size !==
        props.organizationUnits.length ||
      props.organizationUnits.some(
        (identity) => !Number.isSafeInteger(identity.createdAt) || identity.createdAt < 0,
      )
    ) {
      return new OrganizationChangeValidationError("invalid_identity")
    }

    return new OrganizationWorkforceChangeEntity(props)
  }

  get periodCount(): number {
    return this.unitPeriods.length + this.assignments.length + this.responsibilities.length
  }
}

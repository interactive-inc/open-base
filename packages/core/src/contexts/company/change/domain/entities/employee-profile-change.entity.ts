import { EmployeeTextValue } from "@open-base/core/company/kernel/domain/values/employee-text.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyConflictError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { EmployeeProfileVersionValue } from "@open-base/core/company/change/domain/values/employee-profile-version.value"

/** 保存する時点の人物。閲覧した版から変わっていないかを確かめる。 */
type EmployeeProfileSnapshot = Readonly<{
  version: Readonly<{ employeeId: string; organizationRevision: number; personRevision: number }>
  employeeCode: string | null
  person: ResourceRevisionValue
}>

type Draft = Readonly<{
  commandId: string
  /** 利用者が閲覧した人物の版。 */
  profile: Readonly<{
    employeeId: string
    organizationRevision: number
    personRevision: number
    effectiveOn: string
  }>
  reason: string
  actorAccountId: string
  recordedAt: number
  field: "officialName" | "phone"
  value: string | null
  employeeCode: string | null
}>

type Props = Omit<Draft, "profile"> & Readonly<{ profile: EmployeeProfileVersionValue }>

/** 閲覧した人物の版へ、氏名または本人の電話番号の変更を記録する。 */
export class EmployeeProfileChangeEntity {
  readonly commandId
  readonly profile
  readonly reason
  readonly actorAccountId
  readonly recordedAt
  readonly field
  readonly value
  readonly employeeCode

  private constructor(props: Props) {
    this.commandId = props.commandId
    this.profile = props.profile
    this.reason = props.reason
    this.actorAccountId = props.actorAccountId
    this.recordedAt = props.recordedAt
    this.field = props.field
    this.value = props.value
    this.employeeCode = props.employeeCode
    Object.freeze(this)
  }

  static create(props: Draft): EmployeeProfileChangeEntity | CompanyValidationError {
    const profile = EmployeeProfileVersionValue.create(props.profile)

    if (
      profile instanceof CompanyValidationError ||
      !/^\S{1,200}$/.test(props.commandId) ||
      !/^\S{1,255}$/.test(props.actorAccountId) ||
      !Number.isSafeInteger(props.recordedAt) ||
      props.recordedAt < 0 ||
      props.reason.length < 1 ||
      props.reason.length > 1500 ||
      props.reason.trim() !== props.reason ||
      (props.field === "officialName" && props.value === null) ||
      !new EmployeeTextValue({ field: props.field, value: props.value }).isCanonical ||
      !new EmployeeTextValue({ field: "employeeCode", value: props.employeeCode }).isCanonical
    ) {
      return new CompanyValidationError("人物情報の変更内容が不正です", "invalid_employee_profile")
    }

    return new EmployeeProfileChangeEntity({ ...props, profile })
  }

  toResourceChange(snapshot: EmployeeProfileSnapshot) {
    if (
      !this.profile.isSameVersion(snapshot.version) ||
      (this.employeeCode !== null && snapshot.employeeCode !== this.employeeCode)
    ) {
      return new CompanyConflictError(
        "人物情報が変更されています。再読み込みしてください",
        "employee_profile_conflict",
      )
    }

    return CompanyChangeValue.create({
      commandId: `employee-profile:${this.commandId}`,
      expectedRevision: this.profile.organizationRevision,
      actorAccountId: this.actorAccountId,
      recordedAt: this.recordedAt,
      reason: `${this.field}: ${this.reason}`,
      resources: [
        {
          organizationId: snapshot.person.organizationId,
          type: "person",
          id: snapshot.person.id,
          revision: this.profile.personRevision + 1,
          state: "active",
          effectiveFrom: CalendarDateValue.restore(this.profile.effectiveOn),
          effectiveTo: snapshot.person.effectiveTo,
          attributes: { ...snapshot.person.attributes, [this.field]: this.value },
        },
      ],
    })
  }
}

import { isCanonicalEmployeeText } from "@open-base/core/company/kernel/domain/definitions/is-canonical-employee-text.definition"
import {
  employeeProfileVersionSchema,
  type EmployeeProfileVersion,
} from "@open-base/core/company/workforce/domain/definitions/employee-profile-version.definition"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyConflictError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { restoreCalendarDate } from "@open-base/core/company/kernel/domain/definitions/restore-calendar-date.definition"

export type EmployeeProfileSnapshot = Readonly<{
  version: EmployeeProfileVersion
  employeeCode: string | null
  person: ResourceRevisionValue
}>
export type EmployeeProfileUpdateInput = Readonly<{
  commandId: string
  profile: EmployeeProfileVersion
  reason: string
}>
type Props = EmployeeProfileUpdateInput &
  Readonly<{
    actorAccountId: string
    recordedAt: number
    field: "officialName" | "phone"
    value: string | null
    employeeCode: string | null
  }>

/** 閲覧した人物の版へ、氏名または本人の電話番号の変更を記録する。 */
export class EmployeeProfileChangeEntity {
  private constructor(readonly props: Props) {
    Object.freeze(this)
  }

  static create(props: Props): EmployeeProfileChangeEntity | CompanyValidationError {
    const version = employeeProfileVersionSchema.safeParse(props.profile)
    const maximumLength = props.field === "officialName" ? 200 : 64
    if (
      !version.success ||
      !/^\S{1,200}$/.test(props.commandId) ||
      !/^\S{1,255}$/.test(props.actorAccountId) ||
      !Number.isSafeInteger(props.recordedAt) ||
      props.recordedAt < 0 ||
      props.reason.length < 1 ||
      props.reason.length > 1500 ||
      props.reason.trim() !== props.reason ||
      (props.field === "officialName" && props.value === null) ||
      !isCanonicalEmployeeText(props.value, maximumLength) ||
      !isCanonicalEmployeeText(props.employeeCode, 64)
    ) {
      return new CompanyValidationError("人物情報の変更内容が不正です", "invalid_employee_profile")
    }
    return new EmployeeProfileChangeEntity(
      Object.freeze({ ...props, profile: Object.freeze(version.data) }),
    )
  }

  toResourceChange(snapshot: EmployeeProfileSnapshot) {
    const profile = this.props.profile
    if (
      snapshot.version.employeeId !== profile.employeeId ||
      snapshot.version.organizationRevision !== profile.organizationRevision ||
      snapshot.version.personRevision !== profile.personRevision ||
      (this.props.employeeCode !== null && snapshot.employeeCode !== this.props.employeeCode)
    ) {
      return new CompanyConflictError(
        "人物情報が変更されています。再読み込みしてください",
        "employee_profile_conflict",
      )
    }
    const person = snapshot.person
    return CompanyChangeValue.create({
      commandId: `employee-profile:${this.props.commandId}`,
      expectedRevision: profile.organizationRevision,
      actorAccountId: this.props.actorAccountId,
      recordedAt: this.props.recordedAt,
      reason: `${this.props.field}: ${this.props.reason}`,
      resources: [
        {
          organizationId: person.organizationId,
          type: "person",
          id: person.id,
          revision: profile.personRevision + 1,
          state: "active",
          effectiveFrom: restoreCalendarDate(profile.effectiveOn),
          effectiveTo: person.effectiveTo,
          attributes: { ...person.attributes, [this.props.field]: this.props.value },
        },
      ],
    })
  }
}

import { CompanyOfficerAttributesValue } from "@open-base/core/company/kernel/domain/values/company-officer-attributes.value"
import { type ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"

type Props = Readonly<{
  officer_id: string
  officer_revision: number
  kind: CompanyOfficerAttributesValue["kind"]
  holder_type: "person" | "corporation"
  person_id: string | null
  employee_id: string | null
  corporate_name: string | null
  corporate_number: string | null
  outside: boolean
  appointed_on: string
  appointment_resolution_id: string | null
  starts_on: string
  scheduled_end_on: string | null
  ended_on: string | null
  end_reason: CompanyOfficerAttributesValue["endReason"]
  /** 登記で確かめた日。確かめていなければ null。 */
  registry_checked_on: string | null
}>

/** ある日に有効な、役員等の任期の一つの版。会社版は読んだ側が添える。 */
export class OfficerTermValue {
  readonly officer_id: Props["officer_id"]
  readonly officer_revision: Props["officer_revision"]
  readonly kind: Props["kind"]
  readonly holder_type: Props["holder_type"]
  readonly person_id: Props["person_id"]
  readonly employee_id: Props["employee_id"]
  readonly corporate_name: Props["corporate_name"]
  readonly corporate_number: Props["corporate_number"]
  readonly outside: Props["outside"]
  readonly appointed_on: Props["appointed_on"]
  readonly appointment_resolution_id: Props["appointment_resolution_id"]
  readonly starts_on: Props["starts_on"]
  readonly scheduled_end_on: Props["scheduled_end_on"]
  readonly ended_on: Props["ended_on"]
  readonly end_reason: Props["end_reason"]
  readonly registry_checked_on: Props["registry_checked_on"]

  private constructor(props: Props) {
    this.officer_id = props.officer_id
    this.officer_revision = props.officer_revision
    this.kind = props.kind
    this.holder_type = props.holder_type
    this.person_id = props.person_id
    this.employee_id = props.employee_id
    this.corporate_name = props.corporate_name
    this.corporate_number = props.corporate_number
    this.outside = props.outside
    this.appointed_on = props.appointed_on
    this.appointment_resolution_id = props.appointment_resolution_id
    this.starts_on = props.starts_on
    this.scheduled_end_on = props.scheduled_end_on
    this.ended_on = props.ended_on
    this.end_reason = props.end_reason
    this.registry_checked_on = props.registry_checked_on
    Object.freeze(this)
  }

  /** 届け出た予定日が指定日までに来て、退任を記録していない任期。任期満了による自動の退任はしない。 */
  static scheduledEndBy(resource: ResourceRevisionValue, day: string) {
    const term = OfficerTermValue.fromRecord(resource)

    return (
      term !== null &&
      term.ended_on === null &&
      term.scheduled_end_on !== null &&
      term.scheduled_end_on <= day
    )
  }

  /** 有効な任期の版を読み取りの形にする。取り消した版と属性が読めない版は返さない。 */
  static fromRecord(resource: ResourceRevisionValue): OfficerTermValue | null {
    if (resource.type !== "officer" || resource.state !== "active") {
      return null
    }

    const attributes = CompanyOfficerAttributesValue.read(resource.attributes)

    if (attributes === null) {
      return null
    }

    return new OfficerTermValue({
      officer_id: resource.id,
      officer_revision: resource.revision,
      kind: attributes.kind,
      holder_type: attributes.holderType,
      person_id: attributes.personId,
      employee_id: attributes.employeeId,
      corporate_name: attributes.corporateName,
      corporate_number: attributes.corporateNumber,
      outside: attributes.outside,
      appointed_on: attributes.appointedOn,
      appointment_resolution_id: attributes.appointmentResolutionId,
      starts_on: resource.effectiveFrom,
      scheduled_end_on: attributes.scheduledEndOn,
      ended_on: attributes.endedOn,
      end_reason: attributes.endReason,
      registry_checked_on: attributes.registryCheckedOn ?? null,
    })
  }

  /**
   * 任期の版の期間と属性が食い違わないかを確かめる。期間は就任の日を含み、退任の日の翌日を含まない半開区間とする。
   * 選任の日は就任の日より後にせず、退任の日を持つ版だけが期間の終わりを持ち、その終わりは退任の日の翌日にする。
   * 任期満了の予定の日は就任の日より前にしない。取り消す版は属性の形だけを確かめる。
   */
  static validate(resource: ResourceRevisionValue): CompanyResourceValidationError | null {
    if (resource.type !== "officer") {
      return new CompanyResourceValidationError("invalid_change")
    }

    const attributes = CompanyOfficerAttributesValue.read(resource.attributes)

    if (attributes === null) {
      return new CompanyResourceValidationError("invalid_officer_term")
    }

    if (resource.state === "void") {
      return null
    }

    const term = { startsOn: resource.effectiveFrom, endsOn: resource.effectiveTo }

    if (attributes.appointedOn > term.startsOn) {
      return new CompanyResourceValidationError("invalid_officer_term")
    }

    if (attributes.scheduledEndOn !== null && attributes.scheduledEndOn < term.startsOn) {
      return new CompanyResourceValidationError("invalid_officer_term")
    }

    if (attributes.endedOn === null) {
      return term.endsOn === null
        ? null
        : new CompanyResourceValidationError("invalid_officer_term")
    }

    const endDate = CalendarDateValue.create(attributes.endedOn)
    const endsOn = endDate instanceof Error ? endDate : endDate.next()

    if (
      endsOn instanceof Error ||
      term.endsOn !== endsOn ||
      !new HalfOpenPeriod(term).containsDate(attributes.endedOn)
    ) {
      return new CompanyResourceValidationError("invalid_officer_term")
    }

    return null
  }
}

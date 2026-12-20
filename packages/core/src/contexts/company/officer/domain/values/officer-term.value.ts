import {
  companyOfficerAttributesSchema,
  type CompanyOfficerEndReason,
  type CompanyOfficerKind,
} from "@open-base/core/company/kernel/domain/definitions/company-officer-attributes.definition"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

/** 公開の読み取りで返す、役員等の任期の版。会社版は読んだ側が添える。 */
export type OfficerTerm = Readonly<{
  officer_id: string
  officer_revision: number
  kind: CompanyOfficerKind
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
  end_reason: CompanyOfficerEndReason | null
}>

/** 有効な任期の版を読み取りの形にする。取り消した版と属性が読めない版は返さない。 */
export function toOfficerTerm(resource: ResourceRevisionValue): OfficerTerm | null {
  if (resource.type !== "officer" || resource.state !== "active") return null
  const parsed = companyOfficerAttributesSchema.safeParse(resource.attributes)
  if (!parsed.success) return null
  const attributes = parsed.data
  return {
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
  }
}

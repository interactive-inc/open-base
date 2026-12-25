import type { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"

type Fields = ConstructorParameters<typeof LeadChangeValue>[0]

/** 会社名だけが分かっている、まだ当たっていないリード。 */
export function leadOf(extra: Partial<Fields> = {}): Fields {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    company_name: "Example Holdings",
    organization_id: null,
    person_name: null,
    person_id: null,
    department: null,
    title: null,
    phone: null,
    mobile_phone: null,
    fax: null,
    email: null,
    address: null,
    website: null,
    industry: null,
    employee_count: null,
    source: null,
    acquired_on: null,
    status: "new",
    excluded_reason: null,
    duplicate_of_id: null,
    call_refusal: null,
    marketing_email: null,
    owner_employee_id: null,
    note: null,
    ...extra,
  }
}

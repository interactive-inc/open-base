import type { AffiliationChangeValue } from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"
import type { AffiliationNoteRecord } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-note.repository"
import type { AffiliationRoleRecord } from "@open-base/core/external/affiliation/infrastructure/repositories/affiliation-role.repository"

export const personId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
export const organizationId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
export const departmentId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"

let sequence = 0

/** 試験ごとに別の識別子を返す。 */
export function nextId() {
  sequence += 1
  return `dddddddd-dddd-4ddd-8ddd-${sequence.toString(16).padStart(12, "0")}`
}

/** 部署の無い、終わっていない有効な所属。 */
export function affiliationOf(
  extra: Partial<AffiliationChangeValue> = {},
): Readonly<AffiliationChangeValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    person_id: personId,
    organization_id: organizationId,
    department_id: null,
    title: "Manager",
    starts_on: "2027-04-01",
    ends_on: null,
    ending: null,
    status: "active",
    reason: "Exchanged cards",
    ...extra,
  }
}

/** 名刺を根拠にした決裁の役割。 */
export function roleOf(
  affiliationId: string,
  extra: Partial<AffiliationRoleRecord> = {},
): AffiliationRoleRecord {
  return {
    id: nextId(),
    expected_revision: 0,
    affiliation_id: affiliationId,
    role: "approver",
    evidence: "business_card",
    checked_on: "2027-04-10",
    status: "active",
    reason: "Exchanged cards",
    ...extra,
  }
}

/** 所属へのメモ。 */
export function noteOf(
  affiliationId: string,
  extra: Partial<AffiliationNoteRecord> = {},
): AffiliationNoteRecord {
  return {
    id: nextId(),
    expected_revision: 0,
    affiliation_id: affiliationId,
    body: "Prefers a morning call.",
    status: "active",
    reason: "Meeting memo",
    ...extra,
  }
}

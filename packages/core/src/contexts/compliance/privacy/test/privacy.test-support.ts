import { ApplicationError } from "@open-base/core/lib/errors"
import { type PrivacyProvisionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-provision.value"
import { type PrivacyVerificationValue } from "@open-base/core/compliance/privacy/domain/values/privacy-verification.value"
import { type PrivacyRequestValue } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"

export const now = new Date("2027-04-10T01:00:00.000Z")
export const today = "2027-04-10"
export const personId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
export const organizationId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
export const employeeId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"

let sequence = 0

/** 試験ごとに別の識別子を返す。 */
export function nextId() {
  sequence += 1
  return `dddddddd-dddd-4ddd-8ddd-${sequence.toString(16).padStart(12, "0")}`
}

/** 社外の人物からの、受け付けた開示の請求。 */
export function requestOf(extra: Partial<PrivacyRequestValue> = {}): Readonly<PrivacyRequestValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    kind: "disclosure",
    requester: { type: "person", person_id: personId },
    agent: null,
    scope: { description: "Records about my inquiries", categories: ["inquiry"] },
    received_at: "2027-04-09T00:00:00.000Z",
    due_on: "2027-04-30",
    status: "received",
    proposal: null,
    response: null,
    reason: "Received",
    ...extra,
  }
}

/** 前の版に続く版。 */
export function nextOf(
  previous: Readonly<PrivacyRequestValue>,
  extra: Partial<PrivacyRequestValue>,
): Readonly<PrivacyRequestValue> {
  return {
    ...previous,
    expected_revision: previous.expected_revision + 1,
    reason: "Update",
    ...extra,
  }
}

/** 請求者の本人確認。 */
export function verificationOf(
  requestId: string,
  extra: Partial<PrivacyVerificationValue> = {},
): Readonly<PrivacyVerificationValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    request_id: requestId,
    subject: "requester",
    method: "in_person_document",
    result: "verified",
    verified_at: "2027-04-10T00:00:00.000Z",
    note: null,
    ...extra,
  }
}

/** 本人の同意による、提供のたびに作る第三者提供の記録。 */
export function provisionOf(
  extra: Partial<PrivacyProvisionValue> = {},
): Readonly<PrivacyProvisionValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    direction: "provided",
    counterparty: { type: "organization", organization_id: organizationId },
    counterparty_representative: "Alex Example",
    country: "JP",
    subjects: [{ type: "person", person_id: personId }],
    data_items: ["name", "email"],
    legal_basis: "consent",
    recording_method: "each",
    contract_reference: null,
    first_provided_on: "2027-04-01",
    last_provided_on: "2027-04-01",
    acquisition: null,
    opt_out_published: null,
    reason: "Provided with consent",
    ...extra,
  }
}

/** 失敗の種類と識別子を取り出す。失敗でなければ受け取った値をそのまま返し、検査で気付けるようにする。 */
export function failureOf(value: unknown) {
  return value instanceof ApplicationError ? [value.constructor, value.code] : value
}

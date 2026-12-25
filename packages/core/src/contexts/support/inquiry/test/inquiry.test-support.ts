import { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import { InquiryEntryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-entry.entity"
import { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import { type InquiryHarassmentValue } from "@open-base/core/support/inquiry/domain/values/inquiry-harassment.value"
import { type InquiryLinkValue } from "@open-base/core/support/inquiry/domain/values/inquiry-link.value"
import { type InquiryEntryValue } from "@open-base/core/support/inquiry/domain/values/inquiry-entry.value"
import { type InquiryChangeValue } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"

export const now = new Date("2027-04-10T01:00:00.000Z")
export const today = "2027-04-10"
export const personId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
export const organizationId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"
export const employeeId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
export const principalId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
export const leadId = "ffffffff-ffff-4fff-8fff-ffffffffffff"
export const opportunityId = "99999999-9999-4999-8999-999999999999"
/** 検査用数字の算式から作った架空の法人番号と個人番号。実在の番号ではない。 */
export const corporateNumber = "8000000000001"
export const individualNumber = "1234 5678 9018"

let sequence = 0

/** 試験ごとに別の識別子を返す。 */
export function nextId() {
  sequence += 1
  return `dddddddd-dddd-4ddd-8ddd-${sequence.toString(16).padStart(12, "0")}`
}

/** 台帳にいない相手。 */
export function requesterOf(
  extra: Partial<Extract<InquiryChangeValue["requester"], { type: "unknown" }>> = {},
) {
  return {
    type: "unknown" as const,
    name: "Alex Example",
    organization_name: "Example Trading",
    title: null,
    email: "you@example.com",
    phone: null,
    address: null,
    corporate_number: corporateNumber,
    ...extra,
  }
}

/** 台帳にいない相手からの、新規の問い合わせ。 */
export function inquiryOf(extra: Partial<InquiryChangeValue> = {}): Readonly<InquiryChangeValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    subject: "Question about an order",
    body: "The delivery has not arrived yet.",
    channel: "email",
    received_at: "2027-04-10T00:00:00.000Z",
    requester: requesterOf(),
    customer_type: null,
    assignee_id: null,
    lead_id: null,
    opportunity_id: null,
    status: "new",
    reason: "Received",
    ...extra,
  }
}

/** 前の版に続く版。 */
export function nextOf(
  previous: Readonly<InquiryChangeValue>,
  extra: Partial<InquiryChangeValue>,
): Readonly<InquiryChangeValue> {
  return {
    ...previous,
    expected_revision: previous.expected_revision + 1,
    reason: "Update",
    ...extra,
  }
}

/** 社内のメモ。 */
export function entryOf(
  inquiryId: string,
  extra: Partial<InquiryEntryValue> = {},
): Readonly<InquiryEntryValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    inquiry_id: inquiryId,
    kind: "note",
    channel: null,
    corrects_id: null,
    body: "Checked the shipment status.",
    ...extra,
  }
}

/** 人の確認による人物への結び付けの確定。 */
export function linkOf(
  inquiryId: string,
  extra: Partial<InquiryLinkValue> = {},
): Readonly<InquiryLinkValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    inquiry_id: inquiryId,
    target: { type: "person", person_id: personId },
    basis: "human_confirmed",
    evidence: "reply",
    status: "confirmed",
    reason: "Confirmed by reply",
    ...extra,
  }
}

/** カスタマーハラスメントの申し出。 */
export function harassmentOf(
  inquiryId: string,
  extra: Partial<InquiryHarassmentValue> = {},
): Readonly<InquiryHarassmentValue> {
  return {
    id: nextId(),
    expected_revision: 0,
    inquiry_id: inquiryId,
    raised_on: today,
    raised_by_employee_id: employeeId,
    action: "flagged",
    escalated_to: null,
    reason: "Repeated abusive calls",
    ...extra,
  }
}

/** 送られた内容をそのまま保存した版。途中の状態から始める試験に使う。 */
export const savedInquiryOf = (command: Readonly<InquiryChangeValue>) =>
  new InquiryEntity({
    id: command.id,
    baseRevision: command.expected_revision,
    subject: command.subject,
    body: command.body,
    channel: command.channel,
    receivedAt: command.received_at,
    requester: command.requester,
    customerType: command.customer_type,
    assigneeId: command.assignee_id,
    leadId: command.lead_id ?? null,
    opportunityId: command.opportunity_id ?? null,
    status: command.status,
    reason: command.reason,
  })

export const savedEntryOf = (command: Readonly<InquiryEntryValue>) =>
  new InquiryEntryEntity({
    id: command.id,
    inquiryId: command.inquiry_id,
    kind: command.kind,
    channel: command.channel,
    correctsId: command.corrects_id,
    body: command.body,
  })

export const savedLinkOf = (command: Readonly<InquiryLinkValue>) =>
  new InquiryLinkEntity({
    id: command.id,
    baseRevision: command.expected_revision,
    inquiryId: command.inquiry_id,
    target: command.target,
    basis: command.basis,
    evidence: command.evidence,
    status: command.status,
    reason: command.reason,
  })

export const savedHarassmentOf = (command: Readonly<InquiryHarassmentValue>) =>
  new InquiryHarassmentEntity({
    id: command.id,
    baseRevision: command.expected_revision,
    inquiryId: command.inquiry_id,
    raisedOn: command.raised_on,
    raisedByEmployeeId: command.raised_by_employee_id,
    action: command.action,
    escalatedTo: command.escalated_to,
    reason: command.reason,
  })

import { ApplicationError } from "@open-base/core/lib/errors"
import { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"
import { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"
import { IncidentEntryEntity } from "@open-base/core/compliance/incident/domain/entities/incident-entry.entity"
import { IncidentEntryChange } from "@open-base/core/compliance/incident/domain/values/incident-entry-change.value"
import { IncidentJudgmentEntity } from "@open-base/core/compliance/incident/domain/entities/incident-judgment.entity"
import { IncidentJudgmentChange } from "@open-base/core/compliance/incident/domain/values/incident-judgment-change.value"
import { IncidentReportEntity } from "@open-base/core/compliance/incident/domain/entities/incident-report.entity"
import { IncidentReportChange } from "@open-base/core/compliance/incident/domain/values/incident-report-change.value"

type IncidentChangeData = ConstructorParameters<typeof IncidentChange>[0]
type IncidentEntryChangeData = ConstructorParameters<typeof IncidentEntryChange>[0]
type IncidentJudgmentChangeData = ConstructorParameters<typeof IncidentJudgmentChange>[0]
type IncidentReportChangeData = ConstructorParameters<typeof IncidentReportChange>[0]

export const now = new Date("2027-04-10T06:00:00.000Z")
export const discoveredAt = "2027-04-10T01:00:00.000Z"
export const employeeId = "cccccccc-cccc-4ccc-8ccc-cccccccccccc"
export const principalId = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"

/** 時刻を日本の暦日に直す。試験の会社の時間帯。 */
export const dateOf = (instant: string) =>
  new Date(Date.parse(instant) + 9 * 3_600_000).toISOString().slice(0, 10)

let sequence = 0

/** 試験ごとに別の識別子を返す。 */
export function nextId() {
  sequence += 1
  return `dddddddd-dddd-4ddd-8ddd-${sequence.toString(16).padStart(12, "0")}`
}

const noCategories = {
  special_care: false,
  financial_damage: false,
  unlawful_purpose: false,
  over_thousand: false,
}

/** 登録したばかりの誤送信の事故。 */
export function incidentOf(extra: Partial<IncidentChangeData> = {}): IncidentChangeData {
  return {
    id: nextId(),
    expected_revision: 0,
    title: "Misdirected email",
    summary: "An order confirmation was sent to the wrong address.",
    kind: "mis_sending",
    discovered_at: discoveredAt,
    discoverer: { type: "principal", principal_id: principalId },
    assignee_employee_id: null,
    affected_records: [{ owner: "external/person", id: nextId(), revision: 2 }],
    affected_people: { estimate: 1, basis: "One recipient" },
    categories: noCategories,
    status: "open",
    reason: "Discovered",
    ...extra,
  }
}

/** 前の版に続く版。 */
export function nextOf(previous: IncidentChangeData, extra: Partial<IncidentChangeData>) {
  return {
    ...previous,
    expected_revision: previous.expected_revision + 1,
    reason: "Update",
    ...extra,
  }
}

/** 事故の封じ込めの経過。 */
export function entryOf(
  incidentId: string,
  extra: Partial<IncidentEntryChangeData> = {},
): IncidentEntryChangeData {
  return {
    id: nextId(),
    expected_revision: 0,
    incident_id: incidentId,
    kind: "containment",
    occurred_at: "2027-04-10T02:00:00.000Z",
    body: "Asked the recipient to delete the email.",
    evidence: [{ type: "audit_event", id: nextId() }],
    corrects_id: null,
    ...extra,
  }
}

/** 事故の最初の版を使った、報告を要しないとする判定。 */
export function judgmentOf(
  incidentId: string,
  extra: Partial<IncidentJudgmentChangeData> = {},
): IncidentJudgmentChangeData {
  return {
    incident_id: incidentId,
    expected_revision: 0,
    incident_revision: 1,
    result: "not_reportable",
    judged_at: "2027-04-10T03:00:00.000Z",
    facts: "One recipient, no special-care data.",
    evidence: [],
    reason: null,
    ...extra,
  }
}

/** 委員会へ送った速報の記録。 */
export function reportOf(
  incidentId: string,
  extra: Partial<IncidentReportChangeData> = {},
): IncidentReportChangeData {
  return {
    id: nextId(),
    expected_revision: 0,
    incident_id: incidentId,
    kind: "preliminary_report",
    recipient: { type: "regulator", description: null },
    sent_at: "2027-04-10T04:00:00.000Z",
    content: { type: "text_hash", sha256: "a".repeat(64) },
    note: null,
    corrects_id: null,
    ...extra,
  }
}

/** 失敗の種類と識別子を取り出す。失敗でなければ受け取った値をそのまま返し、検査で気付けるようにする。 */
export function failureOf(value: unknown) {
  return value instanceof ApplicationError ? [value.constructor, value.code] : value
}

/** 送られた内容をそのまま保存した版。途中の状態から始める試験に使う。 */
export const savedIncidentOf = (command: IncidentChangeData) =>
  IncidentEntity.from(new IncidentChange(command))

export const savedEntryOf = (command: IncidentEntryChangeData) =>
  IncidentEntryEntity.from(new IncidentEntryChange(command))

export const savedJudgmentOf = (command: IncidentJudgmentChangeData) =>
  IncidentJudgmentEntity.from(new IncidentJudgmentChange(command))

export const savedReportOf = (command: IncidentReportChangeData) =>
  IncidentReportEntity.from(new IncidentReportChange(command))

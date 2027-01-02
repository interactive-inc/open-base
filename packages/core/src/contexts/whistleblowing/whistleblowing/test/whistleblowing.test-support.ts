import { ApplicationError } from "@open-base/core/lib/errors"
import { WhistleblowingDesignationValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-designation.value"
import { WhistleblowingDesignationEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-designation.entity"
import { WhistleblowingEntryValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-entry.value"
import { WhistleblowingEntryEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-entry.entity"
import { WhistleblowingNoticeValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-notice.value"
import { WhistleblowingNoticeEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-notice.entity"
import { WhistleblowingExclusionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-exclusion.value"
import { WhistleblowingExclusionEntity } from "@open-base/core/whistleblowing/whistleblowing/domain/entities/whistleblowing-exclusion.entity"
import { type WhistleblowingSubmissionValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-submission.value"
import type { SystemProposalView } from "@open-base/core/approval/workflow/domain/values/system-proposal-view.value"
import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"

export const today = "2027-04-10"
export const designee = "dddddddd-dddd-4ddd-8ddd-dddddddddddd"
export const proposer = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee"
export const reportId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"

/** 匿名の通報。中身は架空の例。 */
export function submissionOf(
  patch: Partial<WhistleblowingSubmissionValue> = {},
): Readonly<WhistleblowingSubmissionValue> {
  return {
    kind: "public_interest",
    identity: { type: "anonymous" },
    relationship: "employee",
    subject: "Invented subject",
    body: "An invented account of what happened.",
    personnel_action_ids: [],
    sensitive_information_consent: false,
    ...patch,
  }
}

export function entryOf(
  patch: Partial<WhistleblowingEntryValue> = {},
): Readonly<WhistleblowingEntryValue> {
  return {
    id: crypto.randomUUID(),
    expected_revision: 0,
    report_id: reportId,
    kind: "investigation",
    occurred_on: today,
    body: "Interviewed the invented witness.",
    corrects_id: null,
    ...patch,
  }
}

export function noticeOf(
  patch: Partial<WhistleblowingNoticeValue> = {},
): Readonly<WhistleblowingNoticeValue> {
  return {
    id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
    expected_revision: 0,
    informed_on: today,
    method: "posting",
    audience: "All workers",
    summary: "Posted the contact point and the handlers.",
    content: null,
    status: "recorded",
    reason: null,
    ...patch,
  }
}

export function designationOf(
  patch: Partial<WhistleblowingDesignationValue> = {},
): Readonly<WhistleblowingDesignationValue> {
  return {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    expected_revision: 0,
    employee_id: designee,
    kinds: ["public_interest", "power_harassment"],
    status: "proposed",
    acknowledged_on: null,
    change: { type: "proposed" },
    reason: "Designated as a handler.",
    ...patch,
  }
}

export function exclusionOf(
  patch: Partial<WhistleblowingExclusionValue> = {},
): Readonly<WhistleblowingExclusionValue> {
  return {
    id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    expected_revision: 0,
    report_id: reportId,
    employee_id: designee,
    basis: "recorded",
    status: "excluded",
    reason: "Close relation to the matter.",
    ...patch,
  }
}

/** 保存した版を読み戻した形。 */
export const savedDesignationOf = (fields: Readonly<WhistleblowingDesignationValue>) =>
  WhistleblowingDesignationEntity.from(new WhistleblowingDesignationValue(fields))

export const savedEntryOf = (fields: Readonly<WhistleblowingEntryValue>) =>
  WhistleblowingEntryEntity.from(new WhistleblowingEntryValue(fields))

export const savedNoticeOf = (fields: Readonly<WhistleblowingNoticeValue>) =>
  WhistleblowingNoticeEntity.from(new WhistleblowingNoticeValue(fields))

export const savedExclusionOf = (fields: Readonly<WhistleblowingExclusionValue>) =>
  WhistleblowingExclusionEntity.from(new WhistleblowingExclusionValue(fields))

/** 指定の最新の版。案を書いた人と時刻は承認の照合に使う。 */
export function stateOf(designation: Readonly<WhistleblowingDesignationValue>) {
  return {
    designation: savedDesignationOf(designation),
    revision: designation.expected_revision + 1,
    recordedAt: "2027-04-01T00:00:00.000Z",
    actorAccountId: proposer,
  }
}

/** 本文を承認した申請。承認したのは案を書いた人と別の人。 */
export function applicationOf(body: Record<string, string | number>, number = 7) {
  const approver = crypto.randomUUID()
  return {
    proposal: {
      number,
      status: "approved",
      lastTaskOutcome: "approved",
      createdByAccountId: proposer,
      createdAt: new Date("2027-04-02T00:00:00Z"),
      procedureKey: "whistleblowing_review",
      procedureRevision: 1,
      bodyJson: JSON.stringify(body),
      lastTaskKey: "review",
      lastTaskRound: 1,
    } as unknown as SystemProposalView,
    decisions: [
      {
        taskKey: "review",
        round: 1,
        action: "approve",
        actorAccountId: approver,
        representedAccountId: approver,
      },
    ],
  }
}

/** `applicationOf` の申請を、業務の版へ使える承認として確かめる。 */
export function approvalOf(body: Record<string, string | number>, number = 7) {
  const approval = ApprovedSubmission.verify({
    submission: applicationOf(body, number),
    procedure: "whistleblowing_review@1",
    author: proposer,
    submittedAt: "2027-04-01T00:00:00.000Z",
  })

  if (approval instanceof ApplicationError) {
    throw approval
  }

  return approval
}

/** 失敗の種類と識別子を取り出す。失敗でなければ受け取った値をそのまま返し、検査で気付けるようにする。 */
export function failureOf(value: unknown) {
  return value instanceof ApplicationError ? [value.constructor, value.code] : value
}

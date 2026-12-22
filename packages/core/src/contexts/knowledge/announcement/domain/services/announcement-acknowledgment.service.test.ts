import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { AnnouncementAcknowledgmentService } from "@open-base/core/knowledge/announcement/domain/services/announcement-acknowledgment.service"
import type { AnnouncementSnapshot } from "@open-base/core/knowledge/announcement/domain/entities/announcement.entity"

const announcementAcknowledgmentService = new AnnouncementAcknowledgmentService()

const reader = { employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() }
const offline = { employee_id: crypto.randomUUID(), account_id: null }
const done = { employee_id: crypto.randomUUID(), account_id: crypto.randomUUID() }
const announcement: AnnouncementSnapshot = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  title: "Office closure",
  body: "Closed",
  audience: { type: "all" },
  ends_on: "2027-04-30",
  requires_acknowledgment: true,
  change: { type: "published" },
  reason: "Publish",
  status: "published",
  published_on: "2027-04-01",
  content_revision: 2,
  recipients: [reader, offline, done],
}

test("掲載の期間は開始日と終了日を含む", () => {
  expect(announcementAcknowledgmentService.isOnDisplay(announcement, "2027-04-01")).toBe(true)
  expect(announcementAcknowledgmentService.isOnDisplay(announcement, "2027-04-30")).toBe(true)
  expect(announcementAcknowledgmentService.isOnDisplay(announcement, "2027-05-01")).toBe(false)
  expect(
    announcementAcknowledgmentService.isOnDisplay(
      { ...announcement, status: "withdrawn" },
      "2027-04-10",
    ),
  ).toBe(false)
})

test("確認は対象者が掲載中の最新の本文の版にだけ記録でき、対象者でなければ見つからないと同じにする", () => {
  const input = { revision: 2, employeeId: reader.employee_id, today: "2027-04-10" }
  expect(announcementAcknowledgmentService.acknowledgmentFailure(announcement, input)).toBeNull()
  const announcementNotFound = announcementAcknowledgmentService.acknowledgmentFailure(null, input)
  expect(announcementNotFound).toBeInstanceOf(NotFoundError)
  expect(announcementNotFound).toMatchObject({ code: "announcement_not_found" })
  const announcementNotFound2 = announcementAcknowledgmentService.acknowledgmentFailure(
    announcement,
    {
      ...input,
      employeeId: crypto.randomUUID(),
    },
  )
  expect(announcementNotFound2).toBeInstanceOf(NotFoundError)
  expect(announcementNotFound2).toMatchObject({ code: "announcement_not_found" })
  const announcementNotFound3 = announcementAcknowledgmentService.acknowledgmentFailure(
    { ...announcement, status: "withdrawn" },
    input,
  )
  expect(announcementNotFound3).toBeInstanceOf(NotFoundError)
  expect(announcementNotFound3).toMatchObject({ code: "announcement_not_found" })
  const announcementNotOnDisplay = announcementAcknowledgmentService.acknowledgmentFailure(
    announcement,
    {
      ...input,
      today: "2027-05-01",
    },
  )
  expect(announcementNotOnDisplay).toBeInstanceOf(ConflictError)
  expect(announcementNotOnDisplay).toMatchObject({ code: "announcement_not_on_display" })
  const acknowledgmentNotRequired = announcementAcknowledgmentService.acknowledgmentFailure(
    { ...announcement, requires_acknowledgment: false },
    input,
  )
  expect(acknowledgmentNotRequired).toBeInstanceOf(ConflictError)
  expect(acknowledgmentNotRequired).toMatchObject({ code: "acknowledgment_not_required" })
  const announcementRevisionConflict = announcementAcknowledgmentService.acknowledgmentFailure(
    announcement,
    {
      ...input,
      revision: 1,
    },
  )
  expect(announcementRevisionConflict).toBeInstanceOf(ConflictError)
  expect(announcementRevisionConflict).toMatchObject({ code: "announcement_revision_conflict" })
})

test("未確認の人への通知は、確認していない対象者のうち通知を受けられる人に送る", () => {
  const input = { revision: 2, today: "2027-04-10", acknowledged: new Set([done.employee_id]) }
  expect(announcementAcknowledgmentService.pendingRecipients(announcement, input)).toEqual([reader])
  const noPendingAcknowledgments = announcementAcknowledgmentService.pendingRecipients(
    announcement,
    {
      ...input,
      acknowledged: new Set([done.employee_id, reader.employee_id]),
    },
  )
  expect(noPendingAcknowledgments).toBeInstanceOf(ConflictError)
  expect(noPendingAcknowledgments).toMatchObject({ code: "no_pending_acknowledgments" })
  const announcementRevisionConflict = announcementAcknowledgmentService.pendingRecipients(
    announcement,
    { ...input, revision: 3 },
  )
  expect(announcementRevisionConflict).toBeInstanceOf(ConflictError)
  expect(announcementRevisionConflict).toMatchObject({ code: "announcement_revision_conflict" })
  const acknowledgmentNotRequired = announcementAcknowledgmentService.pendingRecipients(
    { ...announcement, requires_acknowledgment: false },
    input,
  )
  expect(acknowledgmentNotRequired).toBeInstanceOf(ConflictError)
  expect(acknowledgmentNotRequired).toMatchObject({ code: "acknowledgment_not_required" })
})

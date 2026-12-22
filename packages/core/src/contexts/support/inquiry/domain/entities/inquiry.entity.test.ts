import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import {
  individualNumber,
  inquiryOf,
  nextOf,
  now,
  principalId,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

test("最初の版は新規で受け付け、受け付けた日時を今より後にしない", () => {
  const inquiry = inquiryOf()
  expect(InquiryEntity.change(null, inquiry, now)).toBeInstanceOf(InquiryEntity)
  const inquiryStatusInvalid = InquiryEntity.change(
    null,
    { ...inquiry, status: "in_progress" },
    now,
  )
  expect(inquiryStatusInvalid).toBeInstanceOf(ConflictError)
  expect(inquiryStatusInvalid).toMatchObject({ code: "inquiry_status_invalid" })
  const inquiryReceivedInFuture = InquiryEntity.change(
    null,
    { ...inquiry, received_at: "2027-04-11T00:00:00.000Z" },
    now,
  )
  expect(inquiryReceivedInFuture).toBeInstanceOf(ConflictError)
  expect(inquiryReceivedInFuture).toMatchObject({ code: "inquiry_received_in_future" })
  const inquiryRevisionConflict = InquiryEntity.change(
    null,
    { ...inquiry, expected_revision: 1 },
    now,
  )
  expect(inquiryRevisionConflict).toBeInstanceOf(ConflictError)
  expect(inquiryRevisionConflict).toMatchObject({ code: "inquiry_revision_conflict" })
})

test("件名、内容、経路、受け付けた日時、相手は最初の版から変えない", () => {
  const inquiry = inquiryOf()
  for (const change of [
    { subject: "Other" },
    { body: "Other" },
    { channel: "phone" as const },
    { received_at: "2027-04-09T00:00:00.000Z" },
    { requester: { type: "employee" as const, employee_id: principalId } },
  ]) {
    const inquiryContentFixed = InquiryEntity.change(inquiry, nextOf(inquiry, change), now)
    expect(inquiryContentFixed).toBeInstanceOf(ConflictError)
    expect(inquiryContentFixed).toMatchObject({ code: "inquiry_content_fixed" })
  }
})

test("状態は遷移の範囲で進め、担当者が替わった版だけが主体の確認を求める", () => {
  const inquiry = inquiryOf()
  const assigned = InquiryEntity.change(
    inquiry,
    nextOf(inquiry, { assignee_id: principalId, status: "in_progress" }),
    now,
  )
  expect(assigned).toMatchObject({ assigneeChanged: true })
  const kept = { ...inquiry, assignee_id: principalId }
  expect(
    InquiryEntity.change(kept, nextOf(kept, { customer_type: "business" }), now),
  ).toMatchObject({ assigneeChanged: false })
  expect(InquiryEntity.change(kept, nextOf(kept, { assignee_id: null }), now)).toMatchObject({
    assigneeChanged: false,
  })
  const closed = { ...inquiry, status: "closed" as const }
  const inquiryTransitionInvalid = InquiryEntity.change(
    closed,
    nextOf(closed, { customer_type: "consumer" }),
    now,
  )
  expect(inquiryTransitionInvalid).toBeInstanceOf(ConflictError)
  expect(inquiryTransitionInvalid).toMatchObject({ code: "inquiry_transition_invalid" })
  expect(InquiryEntity.change(closed, nextOf(closed, { status: "reopened" }), now)).toBeInstanceOf(
    InquiryEntity,
  )
})

test("件名、内容、理由、台帳にいない相手の名前と住所に個人番号に見える並びがあれば受け付けない", () => {
  for (const extra of [
    { subject: `No ${individualNumber}` },
    { body: individualNumber },
    { reason: individualNumber },
    {
      requester: {
        type: "unknown" as const,
        name: "Alex",
        address: individualNumber,
        corporate_number: null,
      },
    },
  ]) {
    const inquiryIndividualNumberDetected = InquiryEntity.change(null, inquiryOf(extra), now)
    expect(inquiryIndividualNumberDetected).toBeInstanceOf(UnprocessableError)
    expect(inquiryIndividualNumberDetected).toMatchObject({
      code: "inquiry_individual_number_detected",
    })
  }
})

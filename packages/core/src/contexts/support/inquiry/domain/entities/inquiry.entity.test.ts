import { ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InquiryChangeValue } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import {
  individualNumber,
  inquiryOf,
  nextOf,
  now,
  principalId,
  requesterOf,
  savedInquiryOf,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

type Fields = ReturnType<typeof inquiryOf>

/** 前の版があれば続きの版を、無ければ最初の版を作る。 */
function change(previous: Fields | null, input: Fields, now: Date) {
  const command = new InquiryChangeValue(input)
  return previous ? savedInquiryOf(previous).change(command) : InquiryEntity.open(command, { now })
}

test("最初の版は新規で受け付け、受け付けた日時を今より後にしない", () => {
  const inquiry = inquiryOf()
  expect(change(null, inquiry, now)).toBeInstanceOf(InquiryEntity)
  const inquiryStatusInvalid = change(null, { ...inquiry, status: "in_progress" }, now)
  expect(inquiryStatusInvalid).toBeInstanceOf(ConflictError)
  expect(inquiryStatusInvalid).toMatchObject({ code: "inquiry_status_invalid" })
  const inquiryReceivedInFuture = change(
    null,
    { ...inquiry, received_at: "2027-04-11T00:00:00.000Z" },
    now,
  )
  expect(inquiryReceivedInFuture).toBeInstanceOf(ConflictError)
  expect(inquiryReceivedInFuture).toMatchObject({ code: "inquiry_received_in_future" })
  const inquiryRevisionConflict = change(null, { ...inquiry, expected_revision: 1 }, now)
  expect(inquiryRevisionConflict).toBeInstanceOf(ConflictError)
  expect(inquiryRevisionConflict).toMatchObject({ code: "inquiry_revision_conflict" })
})

test("件名、内容、経路、受け付けた日時、相手は最初の版から変えない", () => {
  const inquiry = inquiryOf()
  for (const changed of [
    { subject: "Other" },
    { body: "Other" },
    { channel: "phone" as const },
    { received_at: "2027-04-09T00:00:00.000Z" },
    { requester: { type: "employee" as const, employee_id: principalId } },
  ]) {
    const inquiryContentFixed = change(inquiry, nextOf(inquiry, changed), now)
    expect(inquiryContentFixed).toBeInstanceOf(ConflictError)
    expect(inquiryContentFixed).toMatchObject({ code: "inquiry_content_fixed" })
  }
})

test("状態は遷移の範囲で進め、担当者が替わった版だけが主体の確認を求める", () => {
  const inquiry = inquiryOf()
  const assigns = (previous: Fields, input: Fields) => {
    const next = change(previous, input, now)
    if (!(next instanceof InquiryEntity)) {
      throw next
    }
    return next.assignsAfter(savedInquiryOf(previous))
  }
  expect(
    assigns(inquiry, nextOf(inquiry, { assignee_id: principalId, status: "in_progress" })),
  ).toBe(true)
  const kept = { ...inquiry, assignee_id: principalId }
  expect(assigns(kept, nextOf(kept, { customer_type: "business" }))).toBe(false)
  expect(assigns(kept, nextOf(kept, { assignee_id: null }))).toBe(false)
  const closed = { ...inquiry, status: "closed" as const }
  const inquiryTransitionInvalid = change(
    closed,
    nextOf(closed, { customer_type: "consumer" }),
    now,
  )
  expect(inquiryTransitionInvalid).toBeInstanceOf(ConflictError)
  expect(inquiryTransitionInvalid).toMatchObject({ code: "inquiry_transition_invalid" })
  expect(change(closed, nextOf(closed, { status: "reopened" }), now)).toBeInstanceOf(InquiryEntity)
})

test("件名、内容、理由、台帳にいない相手の電話のほかの項目に個人番号に見える並びがあれば受け付けない", () => {
  for (const extra of [
    { subject: `No ${individualNumber}` },
    { body: individualNumber },
    { reason: individualNumber },
    { requester: requesterOf({ name: individualNumber }) },
    { requester: requesterOf({ organization_name: individualNumber }) },
    { requester: requesterOf({ title: individualNumber }) },
    { requester: requesterOf({ email: individualNumber }) },
    { requester: requesterOf({ address: individualNumber }) },
  ]) {
    const inquiryIndividualNumberDetected = change(null, inquiryOf(extra), now)
    expect(inquiryIndividualNumberDetected).toBeInstanceOf(UnprocessableError)
    expect(inquiryIndividualNumberDetected).toMatchObject({
      code: "inquiry_individual_number_detected",
    })
  }
  expect(
    change(null, inquiryOf({ requester: requesterOf({ phone: individualNumber }) }), now),
  ).toBeInstanceOf(InquiryEntity)
})

test("内容と理由が無くても受け付けて終えられ、理由の無い版の再送を同じ版と見分ける", () => {
  const inquiry = inquiryOf({ body: "", reason: undefined })
  expect(change(null, inquiry, now)).toBeInstanceOf(InquiryEntity)
  const closed = nextOf(inquiry, { status: "closed", reason: undefined })
  expect(change(inquiry, closed, now)).toBeInstanceOf(InquiryEntity)
  expect(savedInquiryOf(closed).isSameAs(new InquiryChangeValue(closed))).toBe(true)
  expect(
    savedInquiryOf(closed).isSameAs(new InquiryChangeValue({ ...closed, reason: "Answered" })),
  ).toBe(false)
})

test("新規と再開からは対応、返事待ち、解決、終了へ進め、終了からは再開だけができる", () => {
  type Status = Fields["status"]
  const canTransition = (from: Status, to: Status) => {
    const previous = { ...inquiryOf(), status: from }
    return change(previous, nextOf(previous, { status: to }), now) instanceof InquiryEntity
  }
  for (const from of ["new", "reopened"] as const) {
    for (const to of ["in_progress", "waiting_on_customer", "resolved", "closed"] as const) {
      expect(canTransition(from, to)).toBe(true)
    }
  }
  expect(canTransition("closed", "reopened")).toBe(true)
  expect(canTransition("closed", "in_progress")).toBe(false)
  expect(canTransition("closed", "closed")).toBe(false)
  expect(canTransition("resolved", "reopened")).toBe(true)
  expect(canTransition("resolved", "in_progress")).toBe(false)
  expect(canTransition("in_progress", "new")).toBe(false)
  expect(canTransition("in_progress", "reopened")).toBe(false)
  expect(canTransition("waiting_on_customer", "waiting_on_customer")).toBe(true)
})

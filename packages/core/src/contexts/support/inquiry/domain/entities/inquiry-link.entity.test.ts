import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { InquiryLinkValue } from "@open-base/core/support/inquiry/domain/values/inquiry-link.value"
import { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import {
  corporateNumber,
  inquiryOf,
  linkOf,
  organizationId,
  personId,
  savedInquiryOf,
  savedLinkOf,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

type Fields = ReturnType<typeof linkOf>
type Evidence = Omit<Parameters<typeof InquiryLinkEntity.open>[1], "inquiry">

/** 前の版があれば続きの版を、無ければ最初の版を作る。 */
function change(
  previous: Fields | null,
  input: Fields,
  linked: ReturnType<typeof inquiryOf>,
  evidence: Evidence,
) {
  const command = new InquiryLinkValue(input)
  const context = { ...evidence, inquiry: savedInquiryOf(linked) }
  return previous
    ? savedLinkOf(previous).change(command, context)
    : InquiryLinkEntity.open(command, context)
}

const inquiry = inquiryOf()
const human = { confirmedByHuman: true, organizationCorporateNumber: null }
const delegated = { confirmedByHuman: false, organizationCorporateNumber: null }
const byNumber = (id = inquiry.id) =>
  linkOf(id, {
    target: { type: "organization", organization_id: organizationId },
    basis: "corporate_number_match",
    evidence: "corporate_number",
  })

test("人の確認による確定は人の本人だけができ、代理のAIは提案だけができる", () => {
  const link = linkOf(inquiry.id)
  expect(change(null, link, inquiry, human)).toBeInstanceOf(InquiryLinkEntity)
  const inquiryLinkHumanConfirmationRequired = change(null, link, inquiry, delegated)
  expect(inquiryLinkHumanConfirmationRequired).toBeInstanceOf(ConflictError)
  expect(inquiryLinkHumanConfirmationRequired).toMatchObject({
    code: "inquiry_link_human_confirmation_required",
  })
  expect(change(null, { ...link, status: "proposed" }, inquiry, delegated)).toBeInstanceOf(
    InquiryLinkEntity,
  )
})

test("法人番号の一致による確定は、名乗った番号と組織の番号が同じときだけ", () => {
  const link = byNumber()
  expect(
    change(null, link, inquiry, {
      confirmedByHuman: false,
      organizationCorporateNumber: corporateNumber,
    }),
  ).toBeInstanceOf(InquiryLinkEntity)
  const inquiryLinkCorporateNumberMismatch = change(null, link, inquiry, {
    confirmedByHuman: true,
    organizationCorporateNumber: "7000000000002",
  })
  expect(inquiryLinkCorporateNumberMismatch).toBeInstanceOf(ConflictError)
  expect(inquiryLinkCorporateNumberMismatch).toMatchObject({
    code: "inquiry_link_corporate_number_mismatch",
  })
  const unnumbered = inquiryOf({
    requester: { type: "unknown", name: "Example", address: null, corporate_number: null },
  })
  const inquiryLinkCorporateNumberMissing = change(null, byNumber(unnumbered.id), unnumbered, {
    confirmedByHuman: true,
    organizationCorporateNumber: corporateNumber,
  })
  expect(inquiryLinkCorporateNumberMissing).toBeInstanceOf(ConflictError)
  expect(inquiryLinkCorporateNumberMissing).toMatchObject({
    code: "inquiry_link_corporate_number_missing",
  })
  expect(() => linkOf(inquiry.id, { basis: "corporate_number_match" })).not.toThrow()
  expect(() =>
    change(null, linkOf(inquiry.id, { basis: "corporate_number_match" }), inquiry, human),
  ).toThrow()
})

test("提案は確定か却下へ、確定は取り下げだけへ進み、相手と根拠は変えない", () => {
  const proposed = linkOf(inquiry.id, { status: "proposed" })
  const step = (status: "confirmed" | "rejected" | "withdrawn" | "proposed", from = proposed) => ({
    ...from,
    expected_revision: from.expected_revision + 1,
    status,
  })
  expect(change(proposed, step("confirmed"), inquiry, human)).toBeInstanceOf(InquiryLinkEntity)
  expect(change(proposed, step("rejected"), inquiry, delegated)).toBeInstanceOf(InquiryLinkEntity)
  const inquiryLinkTransitionInvalid = change(proposed, step("withdrawn"), inquiry, human)
  expect(inquiryLinkTransitionInvalid).toBeInstanceOf(ConflictError)
  expect(inquiryLinkTransitionInvalid).toMatchObject({ code: "inquiry_link_transition_invalid" })
  const confirmed = { ...proposed, status: "confirmed" as const }
  expect(change(confirmed, step("withdrawn", confirmed), inquiry, delegated)).toBeInstanceOf(
    InquiryLinkEntity,
  )
  const rejected = { ...proposed, status: "rejected" as const }
  const inquiryLinkTransitionInvalid2 = change(
    rejected,
    step("confirmed", rejected),
    inquiry,
    human,
  )
  expect(inquiryLinkTransitionInvalid2).toBeInstanceOf(ConflictError)
  expect(inquiryLinkTransitionInvalid2).toMatchObject({ code: "inquiry_link_transition_invalid" })
  const inquiryLinkSubjectFixed = change(
    proposed,
    { ...step("confirmed"), target: { type: "person", person_id: inquiry.id } },
    inquiry,
    human,
  )
  expect(inquiryLinkSubjectFixed).toBeInstanceOf(ConflictError)
  expect(inquiryLinkSubjectFixed).toMatchObject({ code: "inquiry_link_subject_fixed" })
  const inquiryLinkTransitionInvalid3 = change(
    null,
    { ...proposed, status: "rejected" },
    inquiry,
    human,
  )
  expect(inquiryLinkTransitionInvalid3).toBeInstanceOf(ConflictError)
  expect(inquiryLinkTransitionInvalid3).toMatchObject({ code: "inquiry_link_transition_invalid" })
})

test("結び付けは台帳にいない相手の問い合わせに限る", () => {
  const known = inquiryOf({ requester: { type: "person", person_id: personId, contact_id: null } })
  const inquiryRequesterNotUnknown = change(null, linkOf(known.id), known, human)
  expect(inquiryRequesterNotUnknown).toBeInstanceOf(ConflictError)
  expect(inquiryRequesterNotUnknown).toMatchObject({ code: "inquiry_requester_not_unknown" })
})

import { expect, test } from "vitest"
import { InquiryLinkEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-link.entity"
import {
  corporateNumber,
  inquiryOf,
  linkOf,
  organizationId,
  personId,
} from "@open-base/core/support/inquiry/domain/inquiry.test-support"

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
  expect(InquiryLinkEntity.change(null, link, inquiry, human)).toBeInstanceOf(InquiryLinkEntity)
  expect(InquiryLinkEntity.change(null, link, inquiry, delegated)).toBe(
    "inquiry_link_human_confirmation_required",
  )
  expect(
    InquiryLinkEntity.change(null, { ...link, status: "proposed" }, inquiry, delegated),
  ).toBeInstanceOf(InquiryLinkEntity)
})

test("法人番号の一致による確定は、名乗った番号と組織の番号が同じときだけ", () => {
  const link = byNumber()
  expect(
    InquiryLinkEntity.change(null, link, inquiry, {
      confirmedByHuman: false,
      organizationCorporateNumber: corporateNumber,
    }),
  ).toBeInstanceOf(InquiryLinkEntity)
  expect(
    InquiryLinkEntity.change(null, link, inquiry, {
      confirmedByHuman: true,
      organizationCorporateNumber: "7000000000002",
    }),
  ).toBe("inquiry_link_corporate_number_mismatch")
  const unnumbered = inquiryOf({
    requester: { type: "unknown", name: "Example", address: null, corporate_number: null },
  })
  expect(
    InquiryLinkEntity.change(null, byNumber(unnumbered.id), unnumbered, {
      confirmedByHuman: true,
      organizationCorporateNumber: corporateNumber,
    }),
  ).toBe("inquiry_link_corporate_number_missing")
  expect(() => linkOf(inquiry.id, { basis: "corporate_number_match" })).not.toThrow()
  expect(() =>
    InquiryLinkEntity.change(
      null,
      linkOf(inquiry.id, { basis: "corporate_number_match" }),
      inquiry,
      human,
    ),
  ).toThrow()
})

test("提案は確定か却下へ、確定は取り下げだけへ進み、相手と根拠は変えない", () => {
  const proposed = linkOf(inquiry.id, { status: "proposed" })
  const step = (status: "confirmed" | "rejected" | "withdrawn" | "proposed", from = proposed) => ({
    ...from,
    expected_revision: from.expected_revision + 1,
    status,
  })
  expect(InquiryLinkEntity.change(proposed, step("confirmed"), inquiry, human)).toBeInstanceOf(
    InquiryLinkEntity,
  )
  expect(InquiryLinkEntity.change(proposed, step("rejected"), inquiry, delegated)).toBeInstanceOf(
    InquiryLinkEntity,
  )
  expect(InquiryLinkEntity.change(proposed, step("withdrawn"), inquiry, human)).toBe(
    "inquiry_link_transition_invalid",
  )
  const confirmed = { ...proposed, status: "confirmed" as const }
  expect(
    InquiryLinkEntity.change(confirmed, step("withdrawn", confirmed), inquiry, delegated),
  ).toBeInstanceOf(InquiryLinkEntity)
  const rejected = { ...proposed, status: "rejected" as const }
  expect(InquiryLinkEntity.change(rejected, step("confirmed", rejected), inquiry, human)).toBe(
    "inquiry_link_transition_invalid",
  )
  expect(
    InquiryLinkEntity.change(
      proposed,
      { ...step("confirmed"), target: { type: "person", person_id: inquiry.id } },
      inquiry,
      human,
    ),
  ).toBe("inquiry_link_subject_fixed")
  expect(InquiryLinkEntity.change(null, { ...proposed, status: "rejected" }, inquiry, human)).toBe(
    "inquiry_link_transition_invalid",
  )
})

test("結び付けは台帳にいない相手の問い合わせに限る", () => {
  const known = inquiryOf({ requester: { type: "person", person_id: personId, contact_id: null } })
  expect(InquiryLinkEntity.change(null, linkOf(known.id), known, human)).toBe(
    "inquiry_requester_not_unknown",
  )
})

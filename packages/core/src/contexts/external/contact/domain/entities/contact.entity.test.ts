import { expect, test } from "vitest"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { contactOf, eventOn } from "@open-base/core/external/contact/domain/contact.test-support"

const first = contactOf({ marketing_email: { consent: eventOn("2027-04-01"), refusal: null } })
const next = { ...first, expected_revision: 1 }

test("持ち主と手段の種類は最初の版から変えず、取り消した連絡先に版を足さない", () => {
  expect(ContactEntity.change(null, first)).toBeInstanceOf(ContactEntity)
  expect(ContactEntity.change(first, first)).toBe("contact_revision_conflict")
  expect(
    ContactEntity.change(first, {
      ...next,
      owner: { type: "organization", organization_id: first.id },
    }),
  ).toBe("contact_subject_fixed")
  expect(
    ContactEntity.change(contactOf(), {
      ...contactOf({ expected_revision: 1 }),
      channel: { type: "phone", number: "+81-3-0000-0000" },
    }),
  ).toBe("contact_subject_fixed")
  expect(
    ContactEntity.change(first, {
      ...next,
      channel: { type: "email", address: "other@example.com" },
    }),
  ).toBeInstanceOf(ContactEntity)
  const voided = { ...next, status: "voided" as const }
  expect(ContactEntity.change(voided, { ...first, expected_revision: 2 })).toBe("contact_voided")
})

test("宣伝のメールの同意と拒否は消さず、日を前に戻さず、後の日付への更新は受け付ける", () => {
  expect(ContactEntity.change(first, { ...next, marketing_email: null })).toBe(
    "contact_marketing_record_removed",
  )
  expect(
    ContactEntity.change(first, {
      ...next,
      marketing_email: { consent: eventOn("2027-03-01"), refusal: null },
    }),
  ).toBe("contact_marketing_record_removed")
  const refused = {
    ...next,
    marketing_email: { consent: eventOn("2027-04-01"), refusal: eventOn("2027-05-01") },
  }
  expect(ContactEntity.change(first, refused)).toBeInstanceOf(ContactEntity)
  expect(
    ContactEntity.change(refused, {
      ...refused,
      expected_revision: 2,
      marketing_email: { consent: eventOn("2027-04-01"), refusal: null },
    }),
  ).toBe("contact_marketing_record_removed")
  expect(
    ContactEntity.change(refused, {
      ...refused,
      expected_revision: 2,
      marketing_email: { consent: eventOn("2027-06-01"), refusal: eventOn("2027-05-01") },
    }),
  ).toBeInstanceOf(ContactEntity)
})

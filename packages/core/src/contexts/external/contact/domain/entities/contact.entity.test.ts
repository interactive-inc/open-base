import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { contactOf, eventOn } from "@open-base/core/external/contact/test/contact.test-support"

const first = contactOf({ marketing_email: { consent: eventOn("2027-04-01"), refusal: null } })
const next = { ...first, expected_revision: 1 }

test("持ち主と手段の種類は最初の版から変えず、取り消した連絡先に版を足さない", () => {
  expect(ContactEntity.change(null, first)).toBeInstanceOf(ContactEntity)
  const contactRevisionConflict = ContactEntity.change(first, first)
  expect(contactRevisionConflict).toBeInstanceOf(ConflictError)
  expect(contactRevisionConflict).toMatchObject({ code: "contact_revision_conflict" })
  const contactSubjectFixed = ContactEntity.change(first, {
    ...next,
    owner: { type: "organization", organization_id: first.id },
  })
  expect(contactSubjectFixed).toBeInstanceOf(ConflictError)
  expect(contactSubjectFixed).toMatchObject({ code: "contact_subject_fixed" })
  const contactSubjectFixed2 = ContactEntity.change(contactOf(), {
    ...contactOf({ expected_revision: 1 }),
    channel: { type: "phone", number: "+81-3-0000-0000" },
  })
  expect(contactSubjectFixed2).toBeInstanceOf(ConflictError)
  expect(contactSubjectFixed2).toMatchObject({ code: "contact_subject_fixed" })
  expect(
    ContactEntity.change(first, {
      ...next,
      channel: { type: "email", address: "other@example.com" },
    }),
  ).toBeInstanceOf(ContactEntity)
  const voided = { ...next, status: "voided" as const }
  const contactVoided = ContactEntity.change(voided, { ...first, expected_revision: 2 })
  expect(contactVoided).toBeInstanceOf(ConflictError)
  expect(contactVoided).toMatchObject({ code: "contact_voided" })
})

test("宣伝のメールの同意と拒否は消さず、日を前に戻さず、後の日付への更新は受け付ける", () => {
  const contactMarketingRecordRemoved = ContactEntity.change(first, {
    ...next,
    marketing_email: null,
  })
  expect(contactMarketingRecordRemoved).toBeInstanceOf(ConflictError)
  expect(contactMarketingRecordRemoved).toMatchObject({ code: "contact_marketing_record_removed" })
  const contactMarketingRecordRemoved2 = ContactEntity.change(first, {
    ...next,
    marketing_email: { consent: eventOn("2027-03-01"), refusal: null },
  })
  expect(contactMarketingRecordRemoved2).toBeInstanceOf(ConflictError)
  expect(contactMarketingRecordRemoved2).toMatchObject({ code: "contact_marketing_record_removed" })
  const refused = {
    ...next,
    marketing_email: { consent: eventOn("2027-04-01"), refusal: eventOn("2027-05-01") },
  }
  expect(ContactEntity.change(first, refused)).toBeInstanceOf(ContactEntity)
  const contactMarketingRecordRemoved3 = ContactEntity.change(refused, {
    ...refused,
    expected_revision: 2,
    marketing_email: { consent: eventOn("2027-04-01"), refusal: null },
  })
  expect(contactMarketingRecordRemoved3).toBeInstanceOf(ConflictError)
  expect(contactMarketingRecordRemoved3).toMatchObject({ code: "contact_marketing_record_removed" })
  expect(
    ContactEntity.change(refused, {
      ...refused,
      expected_revision: 2,
      marketing_email: { consent: eventOn("2027-06-01"), refusal: eventOn("2027-05-01") },
    }),
  ).toBeInstanceOf(ContactEntity)
})

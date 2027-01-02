import { ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"
import {
  contactId,
  contactOf,
  eventOn,
  personId,
} from "@open-base/core/external/contact/test/contact.test-support"

type Fields = ConstructorParameters<typeof ContactChangeValue>[0]

const today = "2027-06-30"

const change = (previous: Fields | null, next: Fields) => {
  const command = new ContactChangeValue(next)

  return previous
    ? new ContactEntity({ version: new ContactChangeValue(previous) }).change(command, today)
    : ContactEntity.open(command, today)
}

const first = contactOf({ marketing_email: { consent: eventOn("2027-04-01"), refusal: null } })
const next = { ...first, expected_revision: 1 }

test("持ち主と手段の種類は最初の版から変えず、取り消した連絡先に版を足さない", () => {
  expect(change(null, first)).toBeInstanceOf(ContactEntity)
  const contactRevisionConflict = change(first, first)
  expect(contactRevisionConflict).toBeInstanceOf(ConflictError)
  expect(contactRevisionConflict).toMatchObject({ code: "contact_revision_conflict" })
  const contactSubjectFixed = change(first, {
    ...next,
    owner: { type: "organization", organization_id: first.id },
  })
  expect(contactSubjectFixed).toBeInstanceOf(ConflictError)
  expect(contactSubjectFixed).toMatchObject({ code: "contact_subject_fixed" })
  const contactSubjectFixed2 = change(contactOf(), {
    ...contactOf({ expected_revision: 1 }),
    channel: { type: "phone", number: "+81-3-0000-0000" },
  })
  expect(contactSubjectFixed2).toBeInstanceOf(ConflictError)
  expect(contactSubjectFixed2).toMatchObject({ code: "contact_subject_fixed" })
  expect(
    change(first, {
      ...next,
      channel: { type: "email", address: "other@example.com" },
    }),
  ).toMatchObject({ code: "contact_marketing_address_fixed" })
  expect(
    change(contactOf(), {
      ...next,
      marketing_email: null,
      channel: { type: "email", address: "other@example.com" },
    }),
  ).toBeInstanceOf(ContactEntity)
  const voided = { ...next, status: "voided" as const }
  const contactVoided = change(voided, { ...first, expected_revision: 2 })
  expect(contactVoided).toBeInstanceOf(ConflictError)
  expect(contactVoided).toMatchObject({ code: "contact_voided" })
})

test("宣伝のメールの同意と拒否は消さず、日を前に戻さず、後の日付への更新は受け付ける", () => {
  const contactMarketingRecordRemoved = change(first, {
    ...next,
    marketing_email: null,
  })
  expect(contactMarketingRecordRemoved).toBeInstanceOf(ConflictError)
  expect(contactMarketingRecordRemoved).toMatchObject({ code: "contact_marketing_record_removed" })
  const contactMarketingRecordRemoved2 = change(first, {
    ...next,
    marketing_email: { consent: eventOn("2027-03-01"), refusal: null },
  })
  expect(contactMarketingRecordRemoved2).toBeInstanceOf(ConflictError)
  expect(contactMarketingRecordRemoved2).toMatchObject({ code: "contact_marketing_record_removed" })
  const refused = {
    ...next,
    marketing_email: { consent: eventOn("2027-04-01"), refusal: eventOn("2027-05-01") },
  }
  expect(change(first, refused)).toBeInstanceOf(ContactEntity)
  const contactMarketingRecordRemoved3 = change(refused, {
    ...refused,
    expected_revision: 2,
    marketing_email: { consent: eventOn("2027-04-01"), refusal: null },
  })
  expect(contactMarketingRecordRemoved3).toBeInstanceOf(ConflictError)
  expect(contactMarketingRecordRemoved3).toMatchObject({ code: "contact_marketing_record_removed" })
  expect(
    change(refused, {
      ...refused,
      expected_revision: 2,
      marketing_email: { consent: eventOn("2027-06-01"), refusal: eventOn("2027-05-01") },
    }),
  ).toBeInstanceOf(ContactEntity)
})

test("電話を断られた記録は消さず、日を前に戻さず、電話番号の訂正では残す", () => {
  const phone = contactOf({ channel: { type: "phone", number: "03-0000-0000" } })
  const refused = { ...phone, call_refusal: { on: "2027-04-01", note: null } }
  const later = { ...refused, expected_revision: 1 }

  expect(change(phone, later)).toBeInstanceOf(ContactEntity)
  expect(
    change(refused, { ...later, channel: { type: "phone", number: "03-0000-0001" } }),
  ).toBeInstanceOf(ContactEntity)
  expect(
    change(refused, { ...later, call_refusal: { on: "2027-05-01", note: "Asked again" } }),
  ).toBeInstanceOf(ContactEntity)

  for (const call_refusal of [undefined, null, { on: "2027-03-31", note: null }]) {
    const failure = change(refused, { ...later, call_refusal })
    expect(failure).toBeInstanceOf(ConflictError)
    expect(failure).toMatchObject({ code: "contact_call_refusal_removed" })
  }
})

test("FAXを断られた記録も、FAXの番号の連絡先で、消さず、日を前に戻さない", () => {
  const fax = contactOf({ channel: { type: "fax", number: "03-0000-0000" } })
  const refused = { ...fax, fax_refusal: { on: "2027-04-01", note: "No faxes" } }
  const later = { ...refused, expected_revision: 1 }

  expect(change(fax, later)).toBeInstanceOf(ContactEntity)
  expect(
    change(refused, { ...later, channel: { type: "fax", number: "03-0000-0001" } }),
  ).toBeInstanceOf(ContactEntity)
  for (const fax_refusal of [undefined, null, { on: "2027-03-31", note: null }]) {
    expect(change(refused, { ...later, fax_refusal })).toMatchObject({
      constructor: ConflictError,
      code: "contact_fax_refusal_removed",
    })
  }
})

test("メールが届かなかった日は同じアドレスの版だけが引き継ぎ、null で外し、今日より後を断る", () => {
  const bounced = contactOf({ undeliverable_on: today })
  const later = { ...contactOf(), expected_revision: 1 }
  const dayOf = (extra: Partial<Fields>) => {
    const contact = change(bounced, { ...later, ...extra })
    return contact instanceof ContactEntity ? contact.version.undeliverable_on : contact.code
  }

  expect(dayOf({ purpose: "billing" })).toBe(today)
  expect(dayOf({ channel: { type: "email", address: "YOU@example.com" } })).toBe(today)
  expect(dayOf({ channel: { type: "email", address: "other@example.com" } })).toBeNull()
  expect(dayOf({ undeliverable_on: null })).toBeNull()
  expect(dayOf({ undeliverable_on: "2027-07-01" })).toBe("contact_undeliverable_in_future")
  expect(change(null, contactOf({ undeliverable_on: "2027-07-01" }))).toMatchObject({
    constructor: ConflictError,
    code: "contact_undeliverable_in_future",
  })
})

type Registration = Parameters<typeof ContactEntity.register>[1]

const registrationOf = (extra: Partial<Registration> = {}): Registration => ({
  owner: { type: "person", person_id: personId },
  channel: { type: "email", address: "you@example.com" },
  purpose: "work",
  marketing_email: null,
  call_refusal: null,
  fax_refusal: null,
  undeliverable_on: null,
  ...extra,
})

test("登録は、新しい宣伝のメールの同意と拒否だけを足した次の版にし、足すものが無ければ版を足さない", () => {
  const marketing = (consent: string | null, refusal: string | null) => ({
    marketing_email: {
      consent: consent === null ? null : eventOn(consent),
      refusal: refusal === null ? null : eventOn(refusal),
    },
  })
  const consented = ContactEntity.register(contactId, registrationOf(marketing("2027-04-01", null)))

  for (const known of [
    {},
    marketing(null, null),
    marketing("2027-04-01", null),
    marketing("2027-03-31", null),
  ]) {
    expect(consented.absorb(registrationOf(known))).toBeNull()
  }

  const refused = consented.absorb(registrationOf(marketing(null, "2027-05-01"))) as ContactEntity
  expect(refused.version).toMatchObject({
    expected_revision: 1,
    ...marketing("2027-04-01", "2027-05-01"),
  })
  // 足した版は、ふつうの訂正と同じ決まりを通る。
  expect(consented.change(refused.version, today)).toBeInstanceOf(ContactEntity)
  expect(
    refused.absorb(registrationOf(marketing("2027-06-01", "2027-04-30")))?.version,
  ).toMatchObject({ expected_revision: 2, ...marketing("2027-06-01", "2027-05-01") })
})

test("登録は、電話を断られた新しい記録だけを足し、用途と有効期間は変えない", () => {
  const channel = { type: "phone" as const, number: "03-0000-0000" }
  const held = contactOf({ channel, purpose: "billing", valid_until: "2028-04-01" })
  const open = ContactEntity.open(new ContactChangeValue(held), today) as ContactEntity
  const refusedOn = (on: string) =>
    registrationOf({ channel, call_refusal: { on, note: "Asked not to call" } })

  expect(open.absorb(registrationOf({ channel }))).toBeNull()

  const refused = open.absorb(refusedOn("2027-04-01")) as ContactEntity
  expect(refused.version).toMatchObject({
    expected_revision: 1,
    purpose: "billing",
    valid_until: "2028-04-01",
    call_refusal: { on: "2027-04-01", note: "Asked not to call" },
  })
  expect(refused.absorb(refusedOn("2027-04-01"))).toBeNull()
  expect(refused.absorb(registrationOf({ channel }))).toBeNull()
  expect(refused.absorb(refusedOn("2027-04-02"))?.version.call_refusal?.on).toBe("2027-04-02")
})

test("登録は、FAXを断られた記録と、メールが届かなかった日も、新しいものだけを足す", () => {
  const fax = registrationOf({ channel: { type: "fax", number: "03-0000-0000" } })
  const fax_refusal = { on: "2027-04-01", note: null }
  const faxed = ContactEntity.register(contactId, fax).absorb({ ...fax, fax_refusal })
  expect(faxed?.version).toMatchObject({ expected_revision: 1, fax_refusal })
  expect(faxed?.absorb({ ...fax, fax_refusal })).toBeNull()

  const mail = ContactEntity.register(contactId, registrationOf({ undeliverable_on: "2027-04-01" }))
  expect(mail.version.undeliverable_on).toBe("2027-04-01")
  for (const undeliverable_on of [null, "2027-03-31", "2027-04-01"]) {
    expect(mail.absorb(registrationOf({ undeliverable_on }))).toBeNull()
  }
  expect(
    mail.absorb(registrationOf({ undeliverable_on: "2027-04-02" }))?.version.undeliverable_on,
  ).toBe("2027-04-02")
})

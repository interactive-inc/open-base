import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { RegisterContact } from "@open-base/core/external/contact/application/register-contact"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import {
  contactOf,
  eventOn,
  personId,
} from "@open-base/core/external/contact/test/contact.test-support"

type Request = Parameters<RegisterContact["execute"]>[0]

const requestOf = (extra: Partial<Request> = {}): Request => ({
  owner: { type: "person", person_id: personId },
  channel: { type: "email", address: "you@example.com" },
  purpose: "work",
  marketing_email: null,
  call_refusal: null,
  fax_refusal: null,
  undeliverable_on: null,
  key: "key",
  isOwnerKnown: true,
  ...extra,
})

/** 保存した連絡先を持ち主が持つものとして返す偽物。`conflicts` の回数だけ、`rival` が先に保存したことにして断る。 */
function register(
  held: ReadonlyArray<Parameters<typeof contactOf>[0]> = [],
  conflicts = 0,
  rival: ReadonlyArray<ContactEntity> = [],
) {
  const contacts = held.map(
    (extra) => new ContactEntity({ version: new ContactChangeValue(contactOf(extra)) }),
  )
  const saved: ContactEntity[] = []
  let refusals = conflicts
  const contactsRepository = repositoryFake(ContactRepository, {
    readOfOwner: async () => [...contacts],
    save: async (contact: ContactEntity) => {
      if (refusals > 0) {
        refusals -= 1
        contacts.push(...rival)
        return new ConflictError("catalog_write_conflict")
      }
      contacts.push(contact)
      saved.push(contact)
      return { id: contact.id, revision: contact.revision }
    },
  })

  return { saved, useCase: new RegisterContact(unitContext, { contactsRepository }) }
}

const idOf = (result: ApplicationError | { id: string }) => {
  if (result instanceof ApplicationError) {
    throw result
  }
  return result.id
}

test("同じ宛先が無ければ、持ち主と宛先から決めた識別子で作り、持ち主が無ければ断る", async () => {
  const first = register()
  const id = idOf(await first.useCase.execute(requestOf()))

  expect(first.saved.map((contact) => contact.version)).toMatchObject([
    { id, expected_revision: 0, purpose: "work", status: "active", valid_from: null },
  ])
  expect(idOf(await register().useCase.execute(requestOf()))).toBe(id)
  expect(
    idOf(
      await register().useCase.execute(
        requestOf({ channel: { type: "email", address: "YOU@example.com" } }),
      ),
    ),
  ).toBe(id)
  expect(
    idOf(
      await register().useCase.execute(
        requestOf({ owner: { type: "organization", organization_id: personId } }),
      ),
    ),
  ).not.toBe(id)

  const unknown = register()
  expect(await unknown.useCase.execute(requestOf({ isOwnerKnown: false }))).toMatchObject({
    constructor: NotFoundError,
    code: "contact_owner_not_found",
  })
  expect(unknown.saved).toEqual([])
})

test("同じ宛先があれば、新しい拒否だけを足し、足すものが無ければその連絡先を返す", async () => {
  const held = register([{ marketing_email: { consent: eventOn("2027-04-01"), refusal: null } }])

  expect(await held.useCase.execute(requestOf())).toEqual({ id: contactOf().id, revision: 1 })
  expect(held.saved).toEqual([])
  expect(
    await held.useCase.execute(
      requestOf({ marketing_email: { consent: null, refusal: eventOn("2027-05-01") } }),
    ),
  ).toEqual({ id: contactOf().id, revision: 2 })
  expect(held.saved.map((contact) => contact.version.marketing_email)).toEqual([
    { consent: eventOn("2027-04-01"), refusal: eventOn("2027-05-01") },
  ])
})

test("取り消した連絡先と、番号を直した連絡先の識別子は使わず、新しく作る", async () => {
  const id = idOf(await register().useCase.execute(requestOf()))

  for (const held of [
    { id, expected_revision: 1, status: "voided" as const },
    { id, expected_revision: 1, channel: { type: "email" as const, address: "me@example.com" } },
  ]) {
    const again = register([held])
    const next = idOf(await again.useCase.execute(requestOf()))
    expect(next).not.toBe(id)
    expect(again.saved.map((contact) => [contact.id, contact.revision])).toEqual([[next, 1]])
  }
})

test("同時に同じ連絡先が保存されたら読み直し、三度続けて断られたら諦める", async () => {
  const rival = ContactEntity.open(
    new ContactChangeValue(contactOf()),
    "2027-04-01",
  ) as ContactEntity
  const raced = register([], 1, [rival])

  expect(await raced.useCase.execute(requestOf())).toEqual({ id: rival.id, revision: 1 })
  expect(raced.saved).toEqual([])
  expect(await register([], 3).useCase.execute(requestOf())).toMatchObject({
    constructor: ConflictError,
    code: "catalog_write_conflict",
  })
})

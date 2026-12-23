import { expect, test } from "vitest"
import { IsPersonContact } from "@open-base/core/external/contact/interface/queries/is-person-contact"
import { personId } from "@open-base/core/external/contact/test/contact.test-support"
import { setupContacts } from "@open-base/core/external/contact/test/contact-d1.test-support"

test("持ち主が指定の人物の連絡先だけを、その人物の連絡先とする", async () => {
  const contacts = await setupContacts()
  const owned = await contacts.save({ id: crypto.randomUUID() })
  const other = await contacts.save({
    id: crypto.randomUUID(),
    owner: { type: "organization", organization_id: personId },
  })
  await contacts.save({ id: owned.id, expected_revision: 1, purpose: "billing" })
  const isPersonContact = new IsPersonContact(contacts.context)

  expect(await isPersonContact.execute({ contactId: owned.id, personId })).toBe(true)
  expect(await isPersonContact.execute({ contactId: owned.id, personId: other.id })).toBe(false)
  expect(await isPersonContact.execute({ contactId: other.id, personId })).toBe(false)
  expect(await isPersonContact.execute({ contactId: crypto.randomUUID(), personId })).toBe(false)
})

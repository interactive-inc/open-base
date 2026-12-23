import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import { expect, test } from "vitest"
import { RecordContact } from "@open-base/core/external/contact/application/record-contact"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { contactOf } from "@open-base/core/external/contact/test/contact.test-support"

type Fields = ConstructorParameters<typeof ContactChangeValue>[0]

const entityOf = (fields: Fields) => new ContactEntity({ version: new ContactChangeValue(fields) })

function fake(
  state: {
    latest?: Fields
    replay?: Fields
  } = {},
) {
  const saved: ContactEntity[] = []
  const context = {
    contactsRepository: repositoryFake(ContactRepository, {
      load: async () => ({
        replay: state.replay ? entityOf(state.replay) : null,
        latest: state.latest ? entityOf(state.latest) : null,
      }),
      save: async (contact: ContactEntity) => {
        saved.push(contact)
        return { id: contact.id, revision: contact.revision }
      },
    }),
  }
  return { context, saved }
}

test("最初の版は持ち主が記録されていることを確かめる", async () => {
  const { context } = fake()
  const contact = contactOf()
  expect(
    await new RecordContact(unitContext, context).execute({
      ...contact,
      key: "key",
      isOwnerKnown: true,
    }),
  ).toEqual({
    id: contact.id,
    revision: 1,
  })
  const unknown = fake()
  const contactOwnerNotFound = await new RecordContact(unitContext, unknown.context).execute({
    ...contact,
    key: "key",
    isOwnerKnown: false,
  })
  expect(contactOwnerNotFound).toBeInstanceOf(NotFoundError)
  expect(contactOwnerNotFound).toMatchObject({ code: "contact_owner_not_found" })
  expect(unknown.saved).toEqual([])
})

test("後の版は持ち主を確かめ直さない", async () => {
  const latest = contactOf()
  const { context } = fake({ latest })
  expect(
    await new RecordContact(unitContext, context).execute({
      ...latest,
      expected_revision: 1,
      purpose: "billing",
      key: "key",
      isOwnerKnown: false,
    }),
  ).toEqual({ id: latest.id, revision: 2 })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const contact = contactOf()
  // 保存の後に持ち主が消えても、再送は保存済みの版を返す。
  const { context, saved } = fake({
    replay: contact,
  })
  expect(
    await new RecordContact(unitContext, context).execute({
      ...contact,
      key: "key",
      isOwnerKnown: false,
    }),
  ).toEqual({
    id: contact.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordContact(unitContext, context).execute({
    ...contact,
    purpose: "billing",
    key: "key",
    isOwnerKnown: false,
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

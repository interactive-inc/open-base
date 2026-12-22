import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import { expect, test } from "vitest"
import {
  RecordContact,
  type ContactChecks,
} from "@open-base/core/external/contact/application/record-contact"
import type { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"
import type { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { contactOf } from "@open-base/core/external/contact/test/contact.test-support"

const guard = fakeWriteEffect({ name: "owner" })

function fake(
  state: {
    latest?: Readonly<ContactChangeValue>
    replay?: { snapshot: Readonly<ContactChangeValue>; revision: number }
    known?: boolean
  } = {},
) {
  const saved: Array<{ contact: ContactEntity; references: readonly object[] }> = []
  const asked: ContactChangeValue["owner"][] = []
  const context = {
    contactsRepository: repositoryFake(ContactRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (contact: ContactEntity, _key: string, references: readonly object[]) => {
        saved.push({ contact, references })
        return { id: contact.id, revision: contact.baseRevision + 1 }
      },
    }),
  }
  const preparation: ContactChecks<WriteEffect> = {
    isKnownOwner: async (owner) => {
      asked.push(owner)
      return state.known ?? true
    },
    requireKnownOwner: () => guard,
  }
  return { context, preparation, saved, asked }
}

test("最初の版は持ち主を読んで確かめ、保存と同じバッチでも確かめる", async () => {
  const { context, preparation, saved, asked } = fake()
  const contact = contactOf()
  expect(
    await new RecordContact(unitContext, { ...context, ...preparation }).execute({
      ...contact,
      key: "key",
    }),
  ).toEqual({
    id: contact.id,
    revision: 1,
  })
  expect(asked).toEqual([contact.owner])
  expect(saved[0]?.references).toEqual([guard])
  const unknown = fake({ known: false })
  const contactOwnerNotFound = await new RecordContact(unitContext, {
    ...unknown.context,
    ...unknown.preparation,
  }).execute({
    ...contact,
    key: "key",
  })
  expect(contactOwnerNotFound).toBeInstanceOf(NotFoundError)
  expect(contactOwnerNotFound).toMatchObject({ code: "contact_owner_not_found" })
  expect(unknown.saved).toEqual([])
})

test("後の版は持ち主を確かめ直さない", async () => {
  const latest = contactOf()
  const { context, preparation, saved, asked } = fake({ latest, known: false })
  expect(
    await new RecordContact(unitContext, { ...context, ...preparation }).execute({
      ...latest,
      expected_revision: 1,
      purpose: "billing",
      key: "key",
    }),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(asked).toEqual([])
  expect(saved[0]?.references).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const contact = contactOf()
  const { context, preparation, saved } = fake({ replay: { snapshot: contact, revision: 1 } })
  expect(
    await new RecordContact(unitContext, { ...context, ...preparation }).execute({
      ...contact,
      key: "key",
    }),
  ).toEqual({
    id: contact.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordContact(unitContext, {
    ...context,
    ...preparation,
  }).execute({
    ...contact,
    purpose: "billing",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

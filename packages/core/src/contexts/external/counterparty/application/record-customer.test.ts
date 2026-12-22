import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import { expect, test } from "vitest"
import {
  RecordCustomer,
  type CustomerReferences,
} from "@open-base/core/external/counterparty/application/record-customer"
import type { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import type { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"

const statement = (name: string) => fakeWriteEffect({ name })
const customer: Readonly<CustomerChangeValue> = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  expected_revision: 0,
  name: "Example",
  aliases: [],
  subject: { type: "organization", id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
  status: "active",
  reason: "Register",
}

function fake(
  state: { previous?: Readonly<CustomerChangeValue>; known?: boolean; taken?: boolean } = {},
) {
  const saved: Array<{ entity: CustomerEntity; references: readonly object[] }> = []
  const context = {
    customersRepository: repositoryFake(CustomerRepository, {
      load: async () => state.previous ?? null,
      isSubjectTaken: async () => state.taken ?? false,
      requireSubjectFree: () => statement("free"),
      save: async (entity: CustomerEntity, _key: string, references: readonly object[]) => {
        saved.push({ entity, references })
        return { id: entity.id, revision: entity.baseRevision + 1 }
      },
    }),
  }
  const preparation: CustomerReferences<WriteEffect> = {
    isKnownSubject: async () => state.known ?? true,
    requireKnownSubject: () => statement("known"),
  }
  return { context, preparation, saved }
}

test("最初の版は主体が記録され、別の取引先が指していないことを保存と同じバッチでも確かめる", async () => {
  const { context, preparation, saved } = fake()
  expect(
    await new RecordCustomer(unitContext, { ...context, ...preparation }).execute({
      ...customer,
      key: "key",
    }),
  ).toEqual({
    id: customer.id,
    revision: 1,
  })
  expect(
    saved[0]?.references.map((reference) => (reference as unknown as { name: string }).name),
  ).toEqual(["known", "free"])
  const unknown = fake({ known: false })
  const counterpartySubjectNotFound = await new RecordCustomer(unitContext, {
    ...unknown.context,
    ...unknown.preparation,
  }).execute({
    ...customer,
    key: "key",
  })
  expect(counterpartySubjectNotFound).toBeInstanceOf(NotFoundError)
  expect(counterpartySubjectNotFound).toMatchObject({ code: "counterparty_subject_not_found" })
  const taken = fake({ taken: true })
  const counterpartySubjectTaken = await new RecordCustomer(unitContext, {
    ...taken.context,
    ...taken.preparation,
  }).execute({
    ...customer,
    key: "key",
  })
  expect(counterpartySubjectTaken).toBeInstanceOf(ConflictError)
  expect(counterpartySubjectTaken).toMatchObject({ code: "counterparty_subject_taken" })
  expect([...unknown.saved, ...taken.saved]).toEqual([])
})

test("後の版は主体を確かめ直さず、主体を変える版を拒否する", async () => {
  const { context, preparation, saved } = fake({ previous: customer, known: false, taken: true })
  const next = { ...customer, expected_revision: 1, name: "Renamed" }
  expect(
    await new RecordCustomer(unitContext, { ...context, ...preparation }).execute({
      ...next,
      key: "key",
    }),
  ).toEqual({
    id: customer.id,
    revision: 2,
  })
  expect(saved[0]?.references).toEqual([])
  const invalidCustomerTransition = await new RecordCustomer(unitContext, {
    ...context,
    ...preparation,
  }).execute({
    ...next,
    subject: { type: "person", id: customer.id },
    key: "key",
  })
  expect(invalidCustomerTransition).toBeInstanceOf(ConflictError)
  expect(invalidCustomerTransition).toMatchObject({ code: "invalid_customer_transition" })
})

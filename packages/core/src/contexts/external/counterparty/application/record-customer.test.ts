import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import { expect, test } from "vitest"
import { RecordCustomer } from "@open-base/core/external/counterparty/application/record-customer"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"

type Fields = ConstructorParameters<typeof CustomerChangeValue>[0]

const customer: Fields = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  expected_revision: 0,
  name: "Example",
  aliases: [],
  subject: { type: "organization", id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" },
  status: "active",
  reason: "Register",
}

const entityOf = (fields: Fields) =>
  new CustomerEntity({ version: new CustomerChangeValue(fields) })

function fake(
  state: {
    previous?: Fields
    replay?: Fields
    taken?: boolean
  } = {},
) {
  const saved: CustomerEntity[] = []
  const context = {
    customersRepository: repositoryFake(CustomerRepository, {
      load: async () => ({
        replay: state.replay ? entityOf(state.replay) : null,
        latest: state.previous ? entityOf(state.previous) : null,
      }),
      isSubjectTaken: async () => state.taken ?? false,
      save: async (entity: CustomerEntity) => {
        saved.push(entity)
        return { id: entity.id, revision: entity.revision }
      },
    }),
  }
  return { context, saved }
}

test("最初の版は主体が記録され、別の取引先が指していないことを確かめる", async () => {
  const { context } = fake()
  expect(
    await new RecordCustomer(unitContext, context).execute({
      ...customer,
      key: "key",
      isSubjectKnown: true,
    }),
  ).toEqual({
    id: customer.id,
    revision: 1,
  })
  const unknown = fake()
  const counterpartySubjectNotFound = await new RecordCustomer(
    unitContext,
    unknown.context,
  ).execute({
    ...customer,
    key: "key",
    isSubjectKnown: false,
  })
  expect(counterpartySubjectNotFound).toBeInstanceOf(NotFoundError)
  expect(counterpartySubjectNotFound).toMatchObject({ code: "counterparty_subject_not_found" })
  const taken = fake({ taken: true })
  const counterpartySubjectTaken = await new RecordCustomer(unitContext, taken.context).execute({
    ...customer,
    key: "key",
    isSubjectKnown: true,
  })
  expect(counterpartySubjectTaken).toBeInstanceOf(ConflictError)
  expect(counterpartySubjectTaken).toMatchObject({ code: "counterparty_subject_taken" })
  expect([...unknown.saved, ...taken.saved]).toEqual([])
})

test("後の版は主体を確かめ直さず、主体を変える版を拒否する", async () => {
  const { context } = fake({ previous: customer, taken: true })
  const next = { ...customer, expected_revision: 1, name: "Renamed" }
  expect(
    await new RecordCustomer(unitContext, context).execute({
      ...next,
      key: "key",
      isSubjectKnown: false,
    }),
  ).toEqual({
    id: customer.id,
    revision: 2,
  })
  const invalidCustomerTransition = await new RecordCustomer(unitContext, context).execute({
    ...next,
    subject: { type: "person", id: customer.id },
    key: "key",
    isSubjectKnown: false,
  })
  expect(invalidCustomerTransition).toBeInstanceOf(ConflictError)
  expect(invalidCustomerTransition).toMatchObject({ code: "invalid_customer_transition" })
})

test("同じ冪等キーの再送は、主体の確認より先に保存済みの版を返し、内容が違えば拒否する", async () => {
  const { context, saved } = fake({
    replay: customer,
    previous: { ...customer, expected_revision: 1, name: "Renamed" },
    taken: true,
  })
  const recordCustomer = new RecordCustomer(unitContext, context)
  expect(await recordCustomer.execute({ ...customer, key: "key", isSubjectKnown: false })).toEqual({
    id: customer.id,
    revision: 1,
  })
  const reused = await recordCustomer.execute({
    ...customer,
    name: "Other",
    key: "key",
    isSubjectKnown: false,
  })
  expect(reused).toBeInstanceOf(ConflictError)
  expect(reused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

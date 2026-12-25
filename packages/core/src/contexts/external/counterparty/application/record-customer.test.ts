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
    codeTaken?: boolean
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
      isCodeTaken: async () => state.codeTaken ?? false,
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
      isOwnerActive: false,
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
    isOwnerActive: false,
  })
  expect(counterpartySubjectNotFound).toBeInstanceOf(NotFoundError)
  expect(counterpartySubjectNotFound).toMatchObject({ code: "counterparty_subject_not_found" })
  const taken = fake({ taken: true })
  const counterpartySubjectTaken = await new RecordCustomer(unitContext, taken.context).execute({
    ...customer,
    key: "key",
    isSubjectKnown: true,
    isOwnerActive: false,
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
      isOwnerActive: false,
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
    isOwnerActive: false,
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
  expect(
    await recordCustomer.execute({
      ...customer,
      key: "key",
      isSubjectKnown: false,
      isOwnerActive: false,
    }),
  ).toEqual({
    id: customer.id,
    revision: 1,
  })
  const reused = await recordCustomer.execute({
    ...customer,
    name: "Other",
    key: "key",
    isSubjectKnown: false,
    isOwnerActive: false,
  })
  expect(reused).toBeInstanceOf(ConflictError)
  expect(reused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

test("担当の従業員の在籍は決めるときと替えるときだけ確かめ、担当を省いた版は前の担当を引き継ぐ", async () => {
  const checked = { key: "key", isSubjectKnown: true }
  const owned = { ...customer, owner_employee_id: "employee-1" }
  const first = fake()
  expect(
    await new RecordCustomer(unitContext, first.context).execute({
      ...owned,
      ...checked,
      isOwnerActive: false,
    }),
  ).toMatchObject({ code: "counterparty_owner_unavailable" })
  expect(first.saved).toEqual([])

  const later = fake({ previous: owned })
  const run = (extra: Partial<Fields>, isOwnerActive: boolean) =>
    new RecordCustomer(unitContext, later.context).execute({
      ...customer,
      ...extra,
      expected_revision: 1,
      ...checked,
      isOwnerActive,
    })
  // 担当が退職した後も、担当を替えない版は足せる。
  for (const extra of [{}, { owner_employee_id: "employee-1" }, { owner_employee_id: null }]) {
    expect(await run(extra, false)).toEqual({ id: customer.id, revision: 2 })
  }
  expect(await run({ owner_employee_id: "employee-2" }, false)).toMatchObject({
    code: "counterparty_owner_unavailable",
  })
  expect(await run({ owner_employee_id: "employee-2" }, true)).toMatchObject({ revision: 2 })
  expect(later.saved.map(({ version }) => version.owner_employee_id)).toEqual([
    "employee-1",
    "employee-1",
    null,
    "employee-2",
  ])
})

test("会社の番号を別の取引先が持てば、最初の版も後の版も断り、再送では確かめ直さない", async () => {
  const run = async (state: Parameters<typeof fake>[0], fields: Fields) => {
    const { context, saved } = fake({ ...state, codeTaken: true })
    const result = await new RecordCustomer(unitContext, context).execute({
      ...fields,
      key: "key",
      isSubjectKnown: true,
      isOwnerActive: false,
    })
    expect(saved).toEqual([])
    return result
  }
  const coded = { ...customer, code: "C-0001" }
  const refused = { constructor: ConflictError, code: "counterparty_code_taken" }
  expect(await run({}, coded)).toMatchObject(refused)
  expect(await run({ previous: customer }, { ...coded, expected_revision: 1 })).toMatchObject(
    refused,
  )
  expect(await run({ replay: coded }, customer)).toEqual({ id: customer.id, revision: 1 })
})

test("担当を省いた依頼の再送は、保存した版が引き継いだ担当と比べる", async () => {
  const { context } = fake({ replay: { ...customer, owner_employee_id: "employee-1" } })
  const run = (owner_employee_id?: string | null) =>
    new RecordCustomer(unitContext, context).execute({
      ...customer,
      owner_employee_id,
      key: "key",
      isSubjectKnown: false,
      isOwnerActive: false,
    })
  expect(await run()).toEqual({ id: customer.id, revision: 1 })
  expect(await run("employee-2")).toMatchObject({ code: "idempotency_key_reused" })
  expect(await run(null)).toMatchObject({ code: "idempotency_key_reused" })
})

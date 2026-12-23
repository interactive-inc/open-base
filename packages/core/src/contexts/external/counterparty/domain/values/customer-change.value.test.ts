import { expect, test } from "vitest"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"

const organization = { type: "organization" as const, id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa" }
const person = { type: "person" as const, id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" }
const customer = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  expected_revision: 0,
  name: "Example",
  aliases: [],
  subject: organization,
  status: "active" as const,
  reason: "Register",
}

const valid = (value: unknown) => {
  try {
    return Reflect.construct(CustomerChangeValue, [value]) instanceof CustomerChangeValue
  } catch {
    return false
  }
}

test("取引先は組織か人物を主体として必ず指し、取引形態と主体の種類をそろえる", () => {
  const { subject: _, ...without } = customer
  expect(valid(without)).toBe(false)
  expect(valid(customer)).toBe(true)
  expect(valid({ ...customer, party_type: "organization" })).toBe(true)
  expect(valid({ ...customer, party_type: "individual" })).toBe(false)
  expect(valid({ ...customer, party_type: "individual", subject: person })).toBe(true)
  expect(valid({ ...customer, party_type: "organization", subject: person })).toBe(false)
  expect(valid({ ...customer, subject: { type: "counterparty", id: organization.id } })).toBe(false)
})

test("主体は最初の版から変えない", () => {
  const first = new CustomerEntity({ version: new CustomerChangeValue(customer) })
  const next = { ...customer, expected_revision: 1 }

  expect(first.change(new CustomerChangeValue({ ...next, name: "Renamed" }))).toBeInstanceOf(
    CustomerEntity,
  )

  for (const subject of [{ type: "organization" as const, id: person.id }, person]) {
    expect(first.change(new CustomerChangeValue({ ...next, subject }))).toMatchObject({
      code: "invalid_customer_transition",
    })
  }
})

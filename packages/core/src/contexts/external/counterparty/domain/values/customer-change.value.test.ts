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

test("会社の番号は書き方をそろえ、省けば前の版から引き継ぎ、null で外す", () => {
  const first = new CustomerEntity({
    version: new CustomerChangeValue({ ...customer, code: " Ｃ－０００１ " }),
  })
  expect(first.version.code).toBe("C-0001")
  expect(valid({ ...customer, code: " \u200b" })).toBe(false)
  // 日本語の入力と書類からの写しで、ハイフンの代わりに入る記号と、見えない文字。仮名に続く長音は残す。
  for (const [code, plain] of [
    ["Ｃー０００１", "C-0001"],
    ["C\u22120001", "C-0001"],
    ["C\u20100001", "C-0001"],
    ["\u200eC-0001\u200b", "C-0001"],
    ["カード－１", "カード-1"],
  ] as const) {
    expect(new CustomerChangeValue({ ...customer, code }).code).toBe(plain)
  }

  for (const [extra, code] of [
    [{}, "C-0001"],
    [{ code: null }, null],
    [{ code: "C-0002" }, "C-0002"],
  ] as const) {
    const command = new CustomerChangeValue({ ...customer, expected_revision: 1, ...extra })
    const next = first.change(command)
    expect(next).toMatchObject({ version: { code } })
    expect(next instanceof CustomerEntity && next.isRecordOf(command)).toBe(true)
  }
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

import { expect, test } from "vitest"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"
import { contactOf, eventOn } from "@open-base/core/external/contact/test/contact.test-support"

const valid = (value: unknown) => {
  try {
    return Reflect.construct(ContactChangeValue, [value]) instanceof ContactChangeValue
  } catch {
    return false
  }
}

test("連絡先は手段を一つだけ持ち、持ち主は人物、所属、組織、部署のどれか一つにする", () => {
  expect(valid(contactOf())).toBe(true)
  expect(valid(contactOf({ channel: { type: "phone", number: "+81-3-0000-0000" } }))).toBe(true)
  expect(
    valid(
      contactOf({
        channel: {
          type: "address",
          country: "JP",
          postal_code: "100-0000",
          lines: ["1-1 Example"],
        },
      }),
    ),
  ).toBe(true)
  expect(valid({ ...contactOf(), channel: { type: "email", address: "not-an-address" } })).toBe(
    false,
  )
  expect(
    valid({ ...contactOf(), owner: { type: "counterparty", counterparty_id: contactOf().id } }),
  ).toBe(false)
  expect(
    valid({
      ...contactOf(),
      owner: { type: "department", department_id: contactOf().id },
    }),
  ).toBe(false)
})

test("有効期間は開始を終了より前に置き、宣伝のメールの記録はメールアドレスにだけ付ける", () => {
  expect(valid(contactOf({ valid_from: "2027-04-01", valid_until: "2027-04-01" }))).toBe(false)
  expect(valid(contactOf({ valid_from: "2027-04-01", valid_until: "2028-04-01" }))).toBe(true)
  const marketing_email = { consent: eventOn("2027-04-01"), refusal: null }
  expect(valid(contactOf({ marketing_email }))).toBe(true)
  expect(
    valid(contactOf({ channel: { type: "phone", number: "+81-3-0000-0000" }, marketing_email })),
  ).toBe(false)
})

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

test("FAXを断られた記録はFAXの番号だけが、メールが届かなかった日はメールアドレスだけが持つ", () => {
  const number = "03-0000-0000"
  const fax_refusal = { on: "2027-04-01", note: null }
  expect(valid(contactOf({ channel: { type: "fax", number }, fax_refusal }))).toBe(true)
  expect(valid(contactOf({ channel: { type: "phone", number }, fax_refusal }))).toBe(false)
  expect(valid(contactOf({ fax_refusal }))).toBe(false)
  const undeliverable_on = "2027-04-01"
  expect(valid(contactOf({ undeliverable_on }))).toBe(true)
  expect(valid(contactOf({ channel: { type: "fax", number }, undeliverable_on }))).toBe(false)
})

test("FAXは電話と別の手段で持ち、番号の書き方をそろえる", () => {
  const channelOf = (type: "phone" | "fax", number: string) =>
    new ContactChangeValue(contactOf({ channel: { type, number } })).channel

  expect(channelOf("fax", "０３－００００－００００")).toEqual({
    type: "fax",
    number: "03-0000-0000",
  })
  expect(channelOf("phone", " (03)0000-0000 内線12 ")).toEqual({
    type: "phone",
    number: "(03)0000-0000 内線12",
  })
  for (const line of ["\u2011", "\u2013", "\u2014", "\u2015", "\u2212", "\u2500"]) {
    expect(channelOf("phone", `03${line}0000${line}0000`)).toEqual({
      type: "phone",
      number: "03-0000-0000",
    })
  }
  // 連絡先のアプリなどから写すと、見えない文字が前後に付く。
  expect(channelOf("phone", "\u202a03-0000-0000\u202c")).toEqual({
    type: "phone",
    number: "03-0000-0000",
  })
  expect(valid(contactOf({ channel: { type: "phone", number: "\u202a\u202c" } }))).toBe(false)
  expect(valid(contactOf({ channel: { type: "fax", number: "0".repeat(51) } }))).toBe(false)
})

test("住所は都道府県と市区町村を分けて持て、どちらかと残りの行のどれかを必ず持つ", () => {
  const address = { type: "address" as const, country: "JP", postal_code: null }
  const lines = ["1-1 Example"]
  const channelOf = (extra: { region?: string | null; city?: string | null; lines: string[] }) =>
    contactOf({ channel: { ...address, ...extra } })

  // 都道府県と市区町村を分けずに残した住所も、そのまま読める。
  expect(new ContactChangeValue(channelOf({ lines })).channel).toEqual({
    ...address,
    region: null,
    city: null,
    lines,
  })
  expect(valid(channelOf({ region: "Tokyo", city: "Chiyoda", lines: Array(6).fill("1-1") }))).toBe(
    true,
  )
  expect(valid(channelOf({ region: "Tokyo", lines: [] }))).toBe(true)
  expect(valid(channelOf({ city: "Chiyoda", lines: [] }))).toBe(true)
  expect(valid(channelOf({ lines: [] }))).toBe(false)
  expect(valid(channelOf({ region: " ", lines }))).toBe(false)
})

test("電話を断られた記録は電話番号だけが持ち、断られた日を必ず持つ", () => {
  const phone = { type: "phone" as const, number: "+81-3-0000-0000" }
  const call_refusal = { on: "2027-04-01", note: "No sales calls" }

  expect(new ContactChangeValue(contactOf({ channel: phone })).call_refusal).toBeNull()
  expect(valid(contactOf({ channel: phone, call_refusal }))).toBe(true)
  expect(valid(contactOf({ channel: phone, call_refusal: { ...call_refusal, note: null } }))).toBe(
    true,
  )
  expect(valid(contactOf({ channel: { ...phone, type: "fax" }, call_refusal }))).toBe(false)
  expect(valid(contactOf({ call_refusal }))).toBe(false)
  expect(valid({ ...contactOf({ channel: phone }), call_refusal: { note: "No" } })).toBe(false)
})

test("宛先は、アドレスの大文字と小文字と、番号の記号の違いを無視し、手段の種類と住所の違いは区別する", () => {
  const destinationOf = ContactChangeValue.destinationOf
  const phone = destinationOf({ type: "phone", number: "03-0000-1111" })

  expect(destinationOf({ type: "email", address: "First-Last@Example.com" })).toBe(
    destinationOf({ type: "email", address: "first-last@example.com" }),
  )
  for (const number of ["(03) 0000.1111", "０３ー００００ー１１１１", "03\u20130000\u20131111"]) {
    expect(destinationOf({ type: "phone", number })).toBe(phone)
  }
  expect(destinationOf({ type: "phone", number: "03-0000-1112" })).not.toBe(phone)
  expect(destinationOf({ type: "fax", number: "03-0000-1111" })).not.toBe(phone)

  const address = { type: "address" as const, country: null, postal_code: null }
  const tokyo = destinationOf({ ...address, region: "Tokyo", city: null, lines: ["1-1 Example"] })
  // 都道府県を持たない前の版は、都道府県が無い住所と同じに扱う。
  expect(destinationOf({ ...address, lines: ["1-1 Example"] })).toBe(
    destinationOf({ ...address, region: null, city: null, lines: [" 1-1 Example "] }),
  )
  expect(destinationOf({ ...address, lines: ["Tokyo", "1-1 Example"] })).not.toBe(tokyo)
  expect(destinationOf({ ...address, region: "Tokyo", city: "1-1 Example", lines: [] })).not.toBe(
    tokyo,
  )
})

import { expect, test } from "vitest"
import { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"

type Fields = Parameters<typeof leadOf>[0]

const valid = (extra: Fields) => {
  try {
    return Boolean(new LeadChangeValue(leadOf(extra)))
  } catch {
    return false
  }
}

test("会社名か氏名のどちらかを必ず持つ", () => {
  expect(valid({})).toBe(true)
  expect(valid({ company_name: null, person_name: "Alex Example" })).toBe(true)
  expect(valid({ company_name: null })).toBe(false)
  expect(valid({ company_name: " " })).toBe(false)
})

test("住所は都道府県、市区町村、その先の行のどれかを必ず持つ", () => {
  const address = { postal_code: "000-0000", region: null, city: null, lines: [] }
  expect(valid({ address })).toBe(false)
  expect(valid({ address: { ...address, region: "Tokyo" } })).toBe(true)
  expect(valid({ address: { ...address, city: "Chiyoda" } })).toBe(true)
  expect(valid({ address: { ...address, lines: ["1-1 Example"] } })).toBe(true)
})

test("対象外のときだけ理由を、重複のときだけ残した方を持ち、自分を残した方にしない", () => {
  const id = crypto.randomUUID()
  const duplicate_of_id = crypto.randomUUID()
  expect(valid({ status: "excluded", excluded_reason: "not_target" })).toBe(true)
  expect(valid({ status: "excluded" })).toBe(false)
  expect(valid({ status: "working", excluded_reason: "not_target" })).toBe(false)

  const duplicate = { status: "excluded", excluded_reason: "duplicate" } as const
  expect(valid({ ...duplicate, duplicate_of_id })).toBe(true)
  expect(valid(duplicate)).toBe(false)
  expect(valid({ status: "excluded", excluded_reason: "closed", duplicate_of_id })).toBe(false)
  expect(valid({ ...duplicate, id, duplicate_of_id: id })).toBe(false)
})

test("断られて対象外にするときは、電話かFAXか宣伝のメールを断られた記録を必ず持つ", () => {
  const refused = { status: "excluded", excluded_reason: "refused" } as const
  const refusal = { on: "2027-04-01", evidence: { kind: "email" as const, reference: null } }

  expect(valid(refused)).toBe(false)
  expect(valid({ ...refused, marketing_email: { consent: refusal, refusal: null } })).toBe(false)
  expect(valid({ ...refused, marketing_email: { consent: null, refusal } })).toBe(true)
  expect(valid({ ...refused, call_refusal: { on: "2027-04-01", note: null } })).toBe(true)
  expect(valid({ ...refused, fax_refusal: { on: "2027-04-01", note: null } })).toBe(true)
})

test("番号の全角の数字と記号を半角にそろえる", () => {
  const lead = new LeadChangeValue(
    leadOf({ phone: "０３－００００－００００", fax: " 03 0000 0001 " }),
  )
  expect(lead.phone).toBe("03-0000-0000")
  expect(lead.fax).toBe("03 0000 0001")
})

test("メールが届かなかった日は、メールアドレスのあるリードだけが持つ", () => {
  const email_undeliverable_on = "2027-04-01"
  expect(valid({ email: "you@example.com", email_undeliverable_on })).toBe(true)
  expect(valid({ email_undeliverable_on })).toBe(false)
  expect(valid({ email_undeliverable_on: null })).toBe(true)
})

test("ウェブサイトは画面でそのまま開けるhttpかhttpsのURLに限る", () => {
  expect(valid({ website: "https://example.com/about" })).toBe(true)
  expect(valid({ website: "example.com" })).toBe(false)
  expect(valid({ website: "javascript:alert(1)" })).toBe(false)
})

test("項目ごとの長さは限らず、一件の全体を2万字に収める", () => {
  expect(valid({ note: "a".repeat(19_000) })).toBe(true)
  expect(valid({ note: "a".repeat(20_000) })).toBe(false)
  expect(valid({ note: "a".repeat(10_000), title: "b".repeat(10_000) })).toBe(false)

  // 取引を始めた日は利用者が送らないので、上限ちょうどのリードにも書き足せる。
  const room = 20_000 - JSON.stringify(leadOf({ status: "converted", note: "" })).length
  const converted = leadOf({ status: "converted", note: "a".repeat(room) })
  expect(valid({ ...converted, converted_on: "2027-04-01" })).toBe(true)
  expect(valid({ ...converted, note: `${converted.note}a` })).toBe(false)

  // 省いた版にも引き継ぐ読みは数えず、代わりに読みだけの長さを限る。
  expect(valid({ ...converted, company_name_kana: "ア".repeat(200) })).toBe(true)
  expect(valid({ company_name_kana: "ア".repeat(201) })).toBe(false)
})

test("取引を始めた日は、取引を始めたリードだけが持つ", () => {
  const converted_on = "2027-04-01"
  expect(valid({ status: "converted", converted_on })).toBe(true)
  expect(valid({ status: "converted" })).toBe(true)
  expect(valid({ status: "working", converted_on })).toBe(false)
  expect(valid({ status: "working", converted_on: null })).toBe(true)
})

test("担当者と組織と人物は、前の版と違う相手を指すときだけ確かめる", () => {
  const owner_employee_id = "employee-1"
  const organization_id = crypto.randomUUID()
  const person_id = crypto.randomUUID()
  const none = new LeadChangeValue(leadOf())
  const assigned = new LeadChangeValue(leadOf({ owner_employee_id, organization_id, person_id }))

  expect(assigned.changesOwner(null)).toBe(true)
  expect(assigned.changesOwner(none)).toBe(true)
  expect(assigned.changesOwner(assigned)).toBe(false)
  expect(none.changesOwner(assigned)).toBe(false)
  expect(assigned.changesOrganization(none)).toBe(true)
  expect(assigned.changesOrganization(assigned)).toBe(false)
  expect(none.changesOrganization(assigned)).toBe(false)
  expect(assigned.changesPerson(none)).toBe(true)
  expect(assigned.changesPerson(assigned)).toBe(false)
  expect(none.changesPerson(assigned)).toBe(false)
})

test("連絡の手段を一件ずつ並べ、電話の拒否は全ての電話番号に、FAXの拒否はFAXの番号に、宣伝のメールの同意と拒否と届かなかった日はアドレスに付ける", () => {
  const call_refusal = { on: "2027-04-01", note: null }
  const fax_refusal = { on: "2027-04-02", note: "Stop sending" }
  const marketing_email = {
    consent: null,
    refusal: { on: "2027-04-01", evidence: { kind: "email" as const, reference: null } },
  }
  const address = { postal_code: null, region: "Tokyo", city: null, lines: ["1-1 Example"] }
  const none = {
    marketing_email: null,
    call_refusal: null,
    fax_refusal: null,
    undeliverable_on: null,
  }

  for (const unreachable of [{}, { phone: "-", mobile_phone: "ー", fax: "()" }]) {
    expect(
      new LeadChangeValue(leadOf({ ...unreachable, call_refusal, fax_refusal, marketing_email }))
        .contacts,
    ).toEqual([])
  }
  expect(
    new LeadChangeValue(
      leadOf({
        phone: "03-0000-0000",
        mobile_phone: "090-0000-0000",
        fax: "03-0000-0001",
        email: "you@example.com",
        email_undeliverable_on: "2027-04-03",
        address,
        call_refusal,
        fax_refusal,
        marketing_email,
      }),
    ).contacts,
  ).toEqual([
    {
      name: "phone",
      channel: { type: "phone", number: "03-0000-0000" },
      ...none,
      call_refusal,
    },
    {
      name: "mobile_phone",
      channel: { type: "phone", number: "090-0000-0000" },
      ...none,
      call_refusal,
    },
    { name: "fax", channel: { type: "fax", number: "03-0000-0001" }, ...none, fax_refusal },
    {
      name: "email",
      channel: { type: "email", address: "you@example.com" },
      ...none,
      marketing_email,
      undeliverable_on: "2027-04-03",
    },
    { name: "address", channel: { type: "address", country: null, ...address }, ...none },
  ])
})

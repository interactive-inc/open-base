import { expect, test } from "vitest"
import { InquiryChangeValue } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { inquiryOf, requesterOf } from "@open-base/core/support/inquiry/test/inquiry.test-support"

type Fields = Parameters<typeof inquiryOf>[0]

const valid = (extra: Fields) => {
  try {
    return Boolean(new InquiryChangeValue(inquiryOf(extra)))
  } catch {
    return false
  }
}

test("件名は要り、内容と理由は無くてよい", () => {
  expect(valid({ body: "", reason: undefined })).toBe(true)
  expect(valid({ body: "a".repeat(100_000) })).toBe(true)
  expect(valid({ subject: "a".repeat(998) })).toBe(true)
  expect(valid({ subject: " " })).toBe(false)
  expect(valid({ reason: " " })).toBe(false)
})

test("台帳にいない相手は、名前、会社名、メールアドレス、電話のどれか一つを必ず持つ", () => {
  const nameless = { name: null, organization_name: null, email: null, phone: null }
  for (const known of [
    { name: "Alex Example" },
    { organization_name: "Example Trading" },
    { email: "you@example.com" },
    { phone: "03-0000-0000" },
  ]) {
    expect(valid({ requester: requesterOf({ ...nameless, ...known }) })).toBe(true)
  }
  expect(valid({ requester: requesterOf(nameless) })).toBe(false)
  expect(valid({ requester: requesterOf({ ...nameless, title: "Buyer", address: "Tokyo" }) })).toBe(
    false,
  )
  expect(valid({ requester: requesterOf({ name: " " }) })).toBe(false)
})

test("名乗った値は受け取ったまま残し、電話だけは全角の数字と記号を半角にそろえる", () => {
  const inquiry = new InquiryChangeValue(
    inquiryOf({
      requester: requesterOf({ name: " Ａｌｅｘ ", phone: " ０３－００００－００００ " }),
    }),
  )
  expect(inquiry.requester).toMatchObject({ name: " Ａｌｅｘ ", phone: "03-0000-0000" })
})

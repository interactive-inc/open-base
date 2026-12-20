import { expect, test } from "vitest"
import { maySendMarketingEmail } from "@open-base/core/external/contact/domain/policies/may-send-marketing-email.policy"
import { contactOf, eventOn } from "@open-base/core/external/contact/domain/contact.test-support"

const consented = contactOf({
  marketing_email: { consent: eventOn("2027-04-01"), refusal: null },
})

test("同意を受けた日から、取り消していない有効なメールアドレスにだけ送れる", () => {
  expect(maySendMarketingEmail(contactOf(), "2027-05-01")).toBe(false)
  expect(maySendMarketingEmail(consented, "2027-03-31")).toBe(false)
  expect(maySendMarketingEmail(consented, "2027-04-01")).toBe(true)
  expect(maySendMarketingEmail({ ...consented, status: "voided" }, "2027-05-01")).toBe(false)
  expect(maySendMarketingEmail({ ...consented, valid_until: "2027-05-01" }, "2027-05-01")).toBe(
    false,
  )
  expect(maySendMarketingEmail({ ...consented, valid_from: "2027-06-01" }, "2027-05-01")).toBe(
    false,
  )
})

test("同意の後や同じ日の拒否は送らせず、拒否の後に改めて受けた同意だけを認める", () => {
  const refused = (refusal: string, consent = "2027-04-01") =>
    contactOf({ marketing_email: { consent: eventOn(consent), refusal: eventOn(refusal) } })
  expect(maySendMarketingEmail(refused("2027-05-01"), "2027-06-01")).toBe(false)
  expect(maySendMarketingEmail(refused("2027-04-01"), "2027-06-01")).toBe(false)
  expect(maySendMarketingEmail(refused("2027-05-01", "2027-05-10"), "2027-06-01")).toBe(true)
})

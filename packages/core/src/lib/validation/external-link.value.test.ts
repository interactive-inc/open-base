import { expect, test } from "vitest"
import { ExternalLinkValue } from "@open-base/core/lib/validation/external-link.value"

test("メールの ID だけを小文字にそろえ", () => {
  const email = new ExternalLinkValue({ kind: "email", id: "You@Example.com" })
  const account = new ExternalLinkValue({ kind: "crm-account", id: "AbC-01" })

  expect(email.id).toBe("you@example.com")
  expect(account.id).toBe("AbC-01")
})

test("種類が違えば同じ ID を並べられ、そろえた後で重なるメールは重複とみなす", () => {
  const links = [
    new ExternalLinkValue({ kind: "crm", id: "1" }),
    new ExternalLinkValue({ kind: "doc", id: "1" }),
  ]

  expect(ExternalLinkValue.areDistinct(links)).toBe(true)
  expect(
    ExternalLinkValue.areDistinct([
      new ExternalLinkValue({ kind: "email", id: "you@example.com" }),
      new ExternalLinkValue({ kind: "email", id: "YOU@example.com" }),
    ]),
  ).toBe(false)
})

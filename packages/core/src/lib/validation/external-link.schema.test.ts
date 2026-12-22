import { expect, test } from "vitest"
import {
  externalLinkSchema,
  externalLinksSchema,
} from "@open-base/core/lib/validation/external-link.schema"

test("種類は小文字と数字とハイフンに限り、メールの ID だけを小文字にそろえる", () => {
  expect(externalLinkSchema.parse({ kind: "email", id: " You@Example.com " })).toEqual({
    kind: "email",
    id: "you@example.com",
  })
  expect(externalLinkSchema.parse({ kind: "crm-account", id: "AbC-01" })).toEqual({
    kind: "crm-account",
    id: "AbC-01",
  })
  for (const kind of ["CRM", "crm_account", "-crm", "crm-", "crm--account", "", "a".repeat(65)]) {
    expect(externalLinkSchema.safeParse({ kind, id: "1" }).success).toBe(false)
  }
  expect(externalLinkSchema.safeParse({ kind: "crm", id: " " }).success).toBe(false)
  expect(externalLinkSchema.safeParse({ kind: "crm", id: "1", url: "x" }).success).toBe(false)
})

test("同じ種類と ID は二度持たず、そろえた後で重なるメールも拒む", () => {
  expect(
    externalLinksSchema.safeParse([
      { kind: "email", id: "you@example.com" },
      { kind: "email", id: "YOU@example.com" },
    ]).success,
  ).toBe(false)
  expect(
    externalLinksSchema.safeParse([
      { kind: "crm", id: "1" },
      { kind: "doc", id: "1" },
    ]).success,
  ).toBe(true)
  expect(
    externalLinksSchema.safeParse(
      Array.from({ length: 51 }, (_, i) => ({ kind: "crm", id: `${i}` })),
    ).success,
  ).toBe(false)
})

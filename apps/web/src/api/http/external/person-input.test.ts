import { expect, test } from "vitest"
import { personInputSchema } from "@/api/http/external/person-input"

const links = personInputSchema.shape.links

test("種類は小文字と数字を点、下線、ハイフンの一つずつでつないだものに限り、メールの ID だけを小文字にそろえる", () => {
  expect(links.parse([{ kind: "email", id: " You@Example.com " }])).toEqual([
    { kind: "email", id: "you@example.com" },
  ])
  expect(links.parse([{ kind: "crm-account", id: "AbC-01" }])).toEqual([
    { kind: "crm-account", id: "AbC-01" },
  ])

  for (const kind of ["crm", "crm_account", "crm.region.account", "a".repeat(100)]) {
    expect(links.safeParse([{ kind, id: "1" }]).success).toBe(true)
  }

  for (const kind of [
    "CRM",
    "-crm",
    "crm-",
    "crm--account",
    ".crm",
    "crm_",
    "crm._account",
    "crm/account",
    "",
    "a".repeat(101),
  ]) {
    expect(links.safeParse([{ kind, id: "1" }]).success).toBe(false)
  }

  expect(links.safeParse([{ kind: "crm", id: " " }]).success).toBe(false)
  expect(links.safeParse([{ kind: "crm", id: "1", url: "x" }]).success).toBe(false)
})

test("同じ種類と ID は二度持たず、そろえた後で重なるメールも拒む", () => {
  expect(
    links.safeParse([
      { kind: "email", id: "you@example.com" },
      { kind: "email", id: "YOU@example.com" },
    ]).success,
  ).toBe(false)
  expect(
    links.safeParse([
      { kind: "crm", id: "1" },
      { kind: "doc", id: "1" },
    ]).success,
  ).toBe(true)
  expect(
    links.safeParse(Array.from({ length: 51 }, (_, i) => ({ kind: "crm", id: `${i}` }))).success,
  ).toBe(false)
})

import { expect, test } from "vitest"
import { BankAccountChangeValue } from "@open-base/core/external/bank-account/domain/values/bank-account-change.value"
import { bankAccountOf } from "@open-base/core/external/bank-account/test/bank-account.test-support"

const create = (extra: Parameters<typeof bankAccountOf>[0]) =>
  new BankAccountChangeValue(bankAccountOf(extra))

test("番号は、先頭の0を残し、全角、空白、ハイフン、見えない文字の書き方だけをそろえる", () => {
  const plain = bankAccountOf()
  expect(create(plain)).toMatchObject({ bank_code: "0000", branch_code: "001", number: "0012345" })
  expect(
    create({
      ...plain,
      bank_code: "００００",
      branch_code: " 0-01 ",
      number: "００1-2 345",
    }).equals(create(plain)),
  ).toBe(true)
  // 全角の入力や書類からの写しで、ハイフンの代わりに入る記号と、見えない文字。
  for (const mark of ["\u2010", "\u2013", "\u2212", "\u2500", "\u30fc", "\u200b", "\u200e"]) {
    expect(create({ number: `001${mark}2345` }).number).toBe("0012345")
  }
})

test("国外の口座は、BIC かその国の銀行の番号と、IBAN か口座番号で受ける", () => {
  for (const [bank_code, number, expected] of [
    ["examxx00", "XX00 1234 5678 9012", "XX00123456789012"],
    ["EXAMXX00ABC", "x".repeat(34), "X".repeat(34)],
    ["00-00-00", "00012345", "00012345"],
    ["000000000", "123456789012", "123456789012"],
    [null, "0012345", "0012345"],
  ] as const) {
    expect(
      create({ bank_code, branch_code: null, branch_name: null, type: "other", number }),
    ).toMatchObject({
      bank_code: bank_code?.replaceAll("-", "").toUpperCase() ?? null,
      number: expected,
    })
  }
})

test("名義の読みは、省けば同じ名義の前の版から引き継ぎ、名義を変えた版では引き継がず、null で外す", () => {
  const previous = create({ holder_name_kana: "エグザンプル" })
  const carried = (extra: Parameters<typeof bankAccountOf>[0]) =>
    create(extra).carriedFrom(previous).holder_name_kana

  expect(carried({ number: "7654321" })).toBe("エグザンプル")
  expect(carried({ holder_name: "Renamed" })).toBeNull()
  expect(carried({ holder_name_kana: null })).toBeNull()
  expect(carried({ holder_name_kana: "カ）エグザンプル" })).toBe("カ）エグザンプル")
  expect(create({}).carriedFrom(null).holder_name_kana).toBeNull()
})

test("先頭の0が落ちた番号、番号でない文字、理由の無い版を断る", () => {
  for (const extra of [
    { bank_code: "5" },
    { bank_code: "00005" },
    { bank_code: "" },
    { branch_code: "1" },
    { branch_code: "0001" },
    { number: "" },
    { number: "123/456" },
    { number: "1".repeat(35) },
    { bank_name: " " },
    { holder_name: "a".repeat(201) },
    { holder_name_kana: " " },
    { reason: "" },
  ]) {
    expect(() => create(extra)).toThrow()
  }
})

import { ConflictError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import { ZodError } from "zod"
import { JournalAccountEntity } from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"
import { AccountChangeValue } from "@open-base/core/accounting/journal/domain/values/account-change.value"
import { accountOf } from "@open-base/core/accounting/journal/test/journal.test-support"

type Fields = ConstructorParameters<typeof AccountChangeValue>[0]

const sub = { code: "A01", name: "Customer A", valid_from: "2027-01-01", valid_until: "2027-07-01" }

function next(previous: Fields, extra: Partial<Fields>): Fields {
  return {
    ...previous,
    expected_revision: previous.expected_revision + 1,
    change: { type: "updated" },
    reason: "Update",
    ...extra,
  }
}

describe("勘定科目", () => {
  test("区分ごとに増える側を決め、有効期間の終わりは開始より後にする", () => {
    const sideOf = (category: Fields["category"]) =>
      new AccountChangeValue(accountOf("100", category)).normalSide
    expect(sideOf("asset")).toBe("debit")
    expect(sideOf("expense")).toBe("debit")
    expect(sideOf("liability")).toBe("credit")
    expect(sideOf("equity")).toBe("credit")
    expect(sideOf("revenue")).toBe("credit")
    const create = (extra: Partial<Fields>) => () =>
      new AccountChangeValue(accountOf("100", "asset", extra))
    expect(create({ valid_until: "2020-01-01" })).toThrow(ZodError)
    expect(create({ sub_accounts: [sub, sub] })).toThrow(ZodError)
    expect(create({ code: "-1" })).toThrow(ZodError)
  })

  test("番号と区分は変えず、補助科目は足すだけにし、取消は内容を変えず、取消の後は版を足さない", () => {
    const registered = accountOf("130", "asset")
    expect(
      JournalAccountEntity.open(new AccountChangeValue(registered), { codeTaken: true }),
    ).toMatchObject({
      constructor: ConflictError,
      code: "journal_account_code_taken",
    })
    expect(
      JournalAccountEntity.open(new AccountChangeValue(registered), { codeTaken: false }),
    ).toBeInstanceOf(JournalAccountEntity)
    const change = (previous: Fields, input: Fields) =>
      new JournalAccountEntity({ version: new AccountChangeValue(previous) }).change(
        new AccountChangeValue(input),
      )
    expect(change(registered, { ...next(registered, {}), expected_revision: 2 })).toMatchObject({
      constructor: ConflictError,
      code: "journal_account_revision_conflict",
    })
    expect(change(registered, next(registered, { code: "131" }))).toMatchObject({
      constructor: ConflictError,
      code: "invalid_journal_account_transition",
    })
    expect(change(registered, next(registered, { category: "expense" }))).toMatchObject({
      constructor: ConflictError,
      code: "invalid_journal_account_transition",
    })
    const withSub = next(registered, { name: "Receivables", sub_accounts: [sub] })
    expect(change(registered, withSub)).toBeInstanceOf(JournalAccountEntity)
    expect(change(withSub, next(withSub, { sub_accounts: [] }))).toMatchObject({
      constructor: ConflictError,
      code: "invalid_journal_account_transition",
    })
    const voided = next(withSub, { status: "voided", change: { type: "voided" } })
    expect(change(withSub, { ...voided, name: "Other" })).toMatchObject({
      constructor: ConflictError,
      code: "invalid_journal_account_transition",
    })
    expect(change(withSub, voided)).toBeInstanceOf(JournalAccountEntity)
    expect(change(voided, next(voided, { status: "active" }))).toMatchObject({
      constructor: ConflictError,
      code: "journal_account_voided",
    })
  })

  test("科目と補助科目は有効期間の中の日付だけで使え、終わりの日は含めない", () => {
    const fields = accountOf("130", "asset", { sub_accounts: [sub] })
    const account = new AccountChangeValue(fields)
    expect(account.isUsableOn(null, "2019-12-31")).toBe(false)
    expect(account.isUsableOn("A01", "2027-06-30")).toBe(true)
    expect(account.isUsableOn("A01", "2027-07-01")).toBe(false)
    expect(account.isUsableOn("A02", "2027-06-30")).toBe(false)
    expect(
      new AccountChangeValue({
        ...fields,
        status: "voided",
        change: { type: "voided" },
      }).isUsableOn(null, "2027-06-30"),
    ).toBe(false)
  })
})

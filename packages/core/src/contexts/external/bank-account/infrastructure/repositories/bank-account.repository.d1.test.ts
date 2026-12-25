import { expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { BankAccountEntity } from "@open-base/core/external/bank-account/domain/entities/bank-account.entity"
import { BankAccountChangeValue } from "@open-base/core/external/bank-account/domain/values/bank-account-change.value"
import { BankAccountRepository } from "@open-base/core/external/bank-account/infrastructure/repositories/bank-account.repository"
import { IsCounterpartyReferencedByBankAccounts } from "@open-base/core/external/bank-account/interface/queries/is-counterparty-referenced-by-bank-accounts"
import { bankAccountOf } from "@open-base/core/external/bank-account/test/bank-account.test-support"

const page = { history: false, offset: 0, limit: 50 }

/** 全migrationを適用したローカルD1に、記録する人のアカウントを一つ置く。`issued` には準備した文が順に並ぶ。 */
async function setup() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()
  const issued: string[] = []

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const context = withRevisionAccess(
    createContext({
      prepare: (query) => {
        issued.push(query)
        return db.prepare(query)
      },
      batch: db.batch.bind(db),
    }),
    {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now: new Date("2027-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    },
  )

  const accounts = new BankAccountRepository(context)

  const save = async (extra: Parameters<typeof bankAccountOf>[0]) => {
    const account = bankAccountOf(extra)
    expect(
      await accounts.save(
        new BankAccountEntity({ version: new BankAccountChangeValue(account) }),
        crypto.randomUUID(),
      ),
    ).toMatchObject({ id: account.id })
    return account
  }

  return { db, issued, context, accounts, save }
}

test("取引先、状態、名義と銀行の名前の一部で絞り、番号では探さない", async () => {
  const { accounts, save } = await setup()
  const first = await save({ holder_name: "Alex Example" })
  const second = await save({ bank_name: "Sample Bank", number: "7654321" })
  await save({ ...second, expected_revision: 1, status: "closed", bank_name: "Renamed Bank" })

  const idsOf = async (query: Partial<Parameters<typeof accounts.list>[0]>) =>
    (await accounts.list({ ...page, ...query })).map((account) => account.id)
  expect(await idsOf({ counterparty_id: first.counterparty_id })).toEqual([first.id])
  expect(await idsOf({ status: "closed" })).toEqual([second.id])
  expect(await idsOf({ search: "alex" })).toEqual([first.id])
  expect(await idsOf({ search: "RENAMED" })).toEqual([second.id])
  expect(await idsOf({ search: "sample" })).toEqual([])
  expect(await idsOf({ search: "7654321" })).toEqual([])
  expect(await idsOf({ id: second.id, history: true })).toEqual([second.id, second.id])
})

test("同じ口座は、取引先、銀行、支店、種類、番号が同じ別の使用中の口座だけ", async () => {
  const { accounts, save } = await setup()
  const account = await save({})
  const hasSame = (extra: Parameters<typeof bankAccountOf>[0]) =>
    accounts.hasSame(new BankAccountChangeValue({ ...account, id: crypto.randomUUID(), ...extra }))

  // 自分自身とは比べない。銀行と支店の番号が同じなら、名前と名義の書き方が違っても同じ口座とみなす。
  expect(await hasSame({ id: account.id })).toBe(false)
  expect(await hasSame({ bank_name: "EXAMPLE", branch_name: null, holder_name: "Other" })).toBe(
    true,
  )
  for (const extra of [
    { counterparty_id: crypto.randomUUID() },
    { bank_code: "0009" },
    { branch_code: "002" },
    { type: "checking" as const },
    { number: "0012346" },
  ]) {
    expect(await hasSame(extra)).toBe(false)
  }

  // どちらかに銀行か支店の番号が無ければ、名前で比べる。
  const named = await save({ bank_code: null, branch_code: null, number: "7654321" })
  const coded = { counterparty_id: named.counterparty_id, number: named.number }
  expect(await hasSame({ bank_code: null, branch_code: null })).toBe(true)
  expect(await hasSame(coded)).toBe(true)
  expect(await hasSame({ ...coded, bank_name: "Other Bank" })).toBe(false)
  expect(await hasSame({ ...coded, branch_name: "Other" })).toBe(false)

  // 番号の無い銀行は名前で見分け、支店の無い口座どうしも比べる。
  const foreign = await save({ bank_code: null, branch_code: null, branch_name: null })
  const same = { ...foreign, id: crypto.randomUUID() }
  expect(await hasSame(same)).toBe(true)
  expect(await hasSame({ ...same, bank_name: "Other Bank" })).toBe(false)

  await save({ ...account, expected_revision: 1, status: "closed" })
  expect(await hasSame({})).toBe(false)
})

test("取引先の口座は、全件を読まずに索引で引く", async () => {
  const { db, issued, context, accounts, save } = await setup()
  const account = await save({})
  issued.length = 0
  await accounts.list({
    ...page,
    counterparty_id: account.counterparty_id,
    status: "active",
    search: "Example",
  })
  await accounts.hasSame(new BankAccountChangeValue(account))
  await new IsCounterpartyReferencedByBankAccounts(context).execute({
    counterpartyId: account.counterparty_id,
  })
  expect(issued).toHaveLength(3)

  for (const query of issued) {
    const plan = await db
      .prepare(`EXPLAIN QUERY PLAN ${query}`)
      .bind(...Array.from({ length: query.split("?").length - 1 }, () => account.counterparty_id))
      .all<{ detail: string }>()
    const details = plan.results.map((row) => row.detail).join("\n")
    expect(details).toContain("USING INDEX bank_account_counterparty")
    expect(details).not.toMatch(/SCAN (current|bank_account_revisions)/)
  }
})

import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RecordBankAccount } from "@open-base/core/external/bank-account/application/record-bank-account"
import { BankAccountEntity } from "@open-base/core/external/bank-account/domain/entities/bank-account.entity"
import { BankAccountChangeValue } from "@open-base/core/external/bank-account/domain/values/bank-account-change.value"
import { BankAccountRepository } from "@open-base/core/external/bank-account/infrastructure/repositories/bank-account.repository"
import { bankAccountOf } from "@open-base/core/external/bank-account/test/bank-account.test-support"

type Fields = ReturnType<typeof bankAccountOf>

/** 保存した版。持たない項目は、Repositoryと同じく null にする。 */
const stored = (fields: Fields) =>
  new BankAccountEntity({
    version: new BankAccountChangeValue({ holder_name_kana: null, ...fields }),
  })

function record(state: { latest?: Fields; replay?: Fields; hasSame?: boolean } = {}) {
  const saved: BankAccountEntity[] = []
  const bankAccountRepository = repositoryFake(BankAccountRepository, {
    load: async () => ({
      replay: state.replay ? stored(state.replay) : null,
      latest: state.latest ? stored(state.latest) : null,
    }),
    hasSame: async () => state.hasSame ?? false,
    save: async (account: BankAccountEntity) => {
      saved.push(account)
      return { id: account.id, revision: account.revision }
    },
  })
  const useCase = new RecordBankAccount(unitContext, { bankAccountRepository })
  return {
    saved,
    execute: (fields: Fields, isCounterpartyKnown = false) =>
      useCase.execute({ ...fields, key: "key", today: "2026-07-18", isCounterpartyKnown }),
  }
}

test("取引先が記録されていることは、最初の版だけで確かめる", async () => {
  const account = bankAccountOf()
  const { saved, execute } = record()
  expect(await execute(account)).toMatchObject({
    constructor: ConflictError,
    code: "bank_account_counterparty_unavailable",
  })
  expect(saved).toEqual([])
  expect(await execute(account, true)).toEqual({ id: account.id, revision: 1 })
  expect(
    await record({ latest: account }).execute({ ...account, expected_revision: 1, number: "9" }),
  ).toEqual({ id: account.id, revision: 2 })
})

test("取引先は変えられず、読んだ版が古い訂正を断る", async () => {
  const latest = bankAccountOf()
  const { saved, execute } = record({ latest })
  expect(
    await execute({ ...latest, expected_revision: 1, counterparty_id: crypto.randomUUID() }),
  ).toMatchObject({ constructor: ConflictError, code: "bank_account_counterparty_fixed" })
  expect(await execute({ ...latest, expected_revision: 2 })).toMatchObject({
    constructor: ConflictError,
    code: "bank_account_revision_conflict",
  })
  expect(await record().execute({ ...latest, expected_revision: 1 }, true)).toMatchObject({
    constructor: ConflictError,
    code: "bank_account_revision_conflict",
  })
  expect(saved).toEqual([])
})

test("同じ取引先に同じ使用中の口座がもうあれば断り、使わない口座は重なってもよい", async () => {
  const latest = bankAccountOf()
  const { execute } = record({ latest, hasSame: true })
  expect(await execute({ ...latest, expected_revision: 1 })).toMatchObject({
    constructor: ConflictError,
    code: "bank_account_duplicate",
  })
  expect(await execute({ ...latest, expected_revision: 1, status: "closed" })).toEqual({
    id: latest.id,
    revision: 2,
  })
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る", async () => {
  const account = bankAccountOf()
  // 保存の後に同じ口座が足されても、再送は保存済みの版を返す。
  const { saved, execute } = record({ replay: account, hasSame: true })
  expect(await execute(account)).toEqual({ id: account.id, revision: 1 })
  expect(await execute({ ...account, number: "9" })).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  expect(saved).toEqual([])

  // 名義の読みを省いた依頼の再送は、保存した版が引き継いだ読みと比べる。
  const carried = record({ replay: { ...account, holder_name_kana: "エグザンプル" } })
  expect(await carried.execute(account)).toEqual({ id: account.id, revision: 1 })
  expect(await carried.execute({ ...account, holder_name_kana: "ベツ" })).toMatchObject({
    code: "idempotency_key_reused",
  })
})

import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ContractRepository } from "@open-base/core/contract/contract/infrastructure/repositories/contract.repository"
import { expect, test } from "vitest"
import { RecordContract } from "@open-base/core/contract/contract/application/record-contract"
import { ContractEntity } from "@open-base/core/contract/contract/domain/entities/contract.entity"
import { ContractChangeValue } from "@open-base/core/contract/contract/domain/values/contract-change.value"

type Fields = ConstructorParameters<typeof ContractChangeValue>[0]

/** 保存済みの版。 */
const storedOf = (fields: Fields) =>
  new ContractEntity({
    version: new ContractChangeValue({ counterparty_person_id: null, ...fields }),
    addedDocuments: [],
  })

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const command: Fields = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "License",
  reference: null,
  counterparty_id: crypto.randomUUID(),
  counterparty_revision: 1,
  counterparty_name: "Example Supplier",
  counterparty_role: "supplier",
  owner_employee_id: null,
  kind: "license",
  consumer: false,
  formation: "paper",
  concluded_on: "2026-01-10",
  starts_on: "2026-02-01",
  ends_on: null,
  renewal: { type: "none" },
  termination_notice_days: 90,
  pricing: { method: "fixed", currency: "JPY", amount_minor: 100000 },
  pricing_note: null,
  obligations: [],
  terms: "Perpetual license",
  documents: [],
  status: "active",
  termination: null,
  change: { type: "concluded" },
  reason: "Signed",
}

/** 入口が読んだ取引先の状態。 */
const facts = {
  isCounterpartyActive: true,
  isCounterpartyCurrent: true,
  isOwnerActive: false,
  isCounterpartyPersonKnown: false,
}

function fake(
  state: {
    replay?: ContractEntity
    latest?: ContractEntity
  } = {},
) {
  const saved: { contract: ContractEntity }[] = []
  const deps = {
    contractRepository: repositoryFake(ContractRepository, {
      load: async () => ({
        recordedAt: null,
        replay: state.replay ?? null,
        latest: state.latest ?? null,
      }),
      save: async (contract: ContractEntity) => {
        saved.push({ contract })
        return { id: contract.id, revision: contract.revision }
      },
    }),
  }
  return { deps, saved }
}

test("有効で最新の取引先との契約を保存する", async () => {
  const { deps, saved } = fake()
  const result = await new RecordContract(unitContext, deps).execute({
    ...command,
    key: crypto.randomUUID(),
    ...facts,
  })
  expect(result).toEqual({ id: command.id, revision: 1 })
  expect(saved[0]?.contract.version.deadlineOn).toBeNull()
})

test("利用中でない取引先、古い取引先の版を理由ごとに断って保存しない", async () => {
  for (const [change, code] of [
    [{ isCounterpartyActive: false }, "contract_counterparty_inactive"],
    [{ isCounterpartyCurrent: false }, "contract_counterparty_outdated"],
  ] as const) {
    const { deps, saved } = fake()
    const result = await new RecordContract(unitContext, deps).execute({
      ...command,
      key: crypto.randomUUID(),
      ...facts,
      ...change,
    })
    expectFailure(result, ConflictError, code)
    expect(saved).toEqual([])
  }
})

test("同じ冪等キーの再送は、取引先が使えなくなった後も保存済みの版を返し、内容の違いを拒否する", async () => {
  const { deps, saved } = fake({ replay: storedOf(command) })
  const unavailable = {
    isCounterpartyActive: false,
    isCounterpartyCurrent: false,
    isOwnerActive: false,
    isCounterpartyPersonKnown: false,
  }
  expect(
    await new RecordContract(unitContext, deps).execute({ ...command, key: "key", ...unavailable }),
  ).toEqual({ id: command.id, revision: 1 })
  expectFailure(
    await new RecordContract(unitContext, deps).execute({
      ...command,
      terms: "Other",
      key: "key",
      ...unavailable,
    }),
    ConflictError,
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})

test("古い版を前提にした変更は取引先の状態より先に競合として返す", async () => {
  const latest = storedOf({
    ...command,
    expected_revision: 1,
    change: { type: "corrected" },
    terms: "Fixed",
  })
  const { deps } = fake({ latest })
  const result = await new RecordContract(unitContext, deps).execute({
    ...command,
    expected_revision: 1,
    terms: "Other",
    change: { type: "corrected" },
    key: "key",
    isCounterpartyActive: false,
    isCounterpartyCurrent: false,
    isOwnerActive: false,
    isCounterpartyPersonKnown: false,
  })
  expectFailure(result, ConflictError, "contract_revision_conflict")
})

test("訂正は取引先の版だけを、解約はどちらも確かめない", async () => {
  const latest = storedOf(command)
  const corrected = {
    ...command,
    expected_revision: 1,
    counterparty_revision: 2,
    change: { type: "corrected" as const },
  }
  const terminated = {
    ...command,
    expected_revision: 1,
    status: "terminated" as const,
    termination: {
      notified_on: "2026-03-01",
      terminated_on: "2026-06-30",
      initiated_by: "self" as const,
    },
    change: { type: "terminated" as const },
  }
  const execute = (change: Fields, isCounterpartyCurrent: boolean) =>
    new RecordContract(unitContext, fake({ latest }).deps).execute({
      ...change,
      key: crypto.randomUUID(),
      isCounterpartyActive: false,
      isCounterpartyCurrent,
      isOwnerActive: false,
      isCounterpartyPersonKnown: false,
    })
  expect(await execute(corrected, true)).toEqual({ id: command.id, revision: 2 })
  expectFailure(await execute(corrected, false), ConflictError, "contract_counterparty_outdated")
  expect(await execute(terminated, false)).toEqual({ id: command.id, revision: 2 })
})

test("締結前の版も、有効で最新の取引先でなければ保存しない", async () => {
  const draft: Fields = {
    ...command,
    concluded_on: null,
    status: "draft",
    change: { type: "drafted" },
  }
  const { deps, saved } = fake()
  const execute = (change: Partial<typeof facts>) =>
    new RecordContract(unitContext, deps).execute({ ...draft, key: "key", ...facts, ...change })
  expectFailure(
    await execute({ isCounterpartyActive: false }),
    ConflictError,
    "contract_counterparty_inactive",
  )
  expectFailure(
    await execute({ isCounterpartyCurrent: false }),
    ConflictError,
    "contract_counterparty_outdated",
  )
  expect(saved).toEqual([])
  expect(await execute({})).toEqual({ id: command.id, revision: 1 })
  expect(saved[0]?.contract.version.status).toBe("draft")
})

test("担当の従業員は、変えるときだけ在籍を求め、退職した担当のままでも契約を直せる", async () => {
  const owned = { ...command, owner_employee_id: "employee-1" }
  expectFailure(
    await new RecordContract(unitContext, fake().deps).execute({ ...owned, key: "key", ...facts }),
    ConflictError,
    "contract_owner_unavailable",
  )
  const corrected = {
    ...owned,
    expected_revision: 1,
    reference: "C-002",
    change: { type: "corrected" as const },
  }
  const execute = (change: Partial<Fields>, isOwnerActive: boolean) =>
    new RecordContract(unitContext, fake({ latest: storedOf(owned) }).deps).execute({
      ...corrected,
      ...change,
      key: "key",
      ...facts,
      isOwnerActive,
    })
  expect(await execute({}, false)).toEqual({ id: command.id, revision: 2 })
  expect(await execute({ owner_employee_id: null }, false)).toEqual({ id: command.id, revision: 2 })
  expectFailure(
    await execute({ owner_employee_id: "employee-2" }, false),
    ConflictError,
    "contract_owner_unavailable",
  )
  expect(await execute({ owner_employee_id: "employee-2" }, true)).toEqual({
    id: command.id,
    revision: 2,
  })
})

test("相手の担当は、書いた版でだけ記録があることを求め、省いた版は引き継ぐ", async () => {
  const counterparty_person_id = crypto.randomUUID()
  const pointed = { ...command, counterparty_person_id }
  expectFailure(
    await new RecordContract(unitContext, fake().deps).execute({
      ...pointed,
      key: "key",
      ...facts,
    }),
    ConflictError,
    "contract_counterparty_person_unavailable",
  )
  const corrected = {
    ...command,
    expected_revision: 1,
    reference: "C-002",
    change: { type: "corrected" as const },
  }
  const { deps, saved } = fake({ latest: storedOf(pointed) })
  await new RecordContract(unitContext, deps).execute({ ...corrected, key: "key", ...facts })
  await new RecordContract(unitContext, deps).execute({
    ...corrected,
    counterparty_person_id: null,
    key: "key",
    ...facts,
  })
  expect(saved.map((item) => item.contract.version.counterparty_person_id)).toEqual([
    counterparty_person_id,
    null,
  ])
})

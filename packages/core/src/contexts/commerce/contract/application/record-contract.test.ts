import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ContractRepository } from "@open-base/core/commerce/contract/infrastructure/repositories/contract.repository"
import { expect, test } from "vitest"
import { RecordContract } from "@open-base/core/commerce/contract/application/record-contract"
import { ContractEntity } from "@open-base/core/commerce/contract/domain/entities/contract.entity"
import type { ContractChangeValue } from "@open-base/core/commerce/contract/domain/values/contract-change.value"

type ContractSnapshot = ReturnType<typeof ContractRepository.revisionOf>

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const command: ContractChangeValue = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "License",
  reference: null,
  counterparty_id: crypto.randomUUID(),
  counterparty_revision: 1,
  counterparty_name: "Example Supplier",
  counterparty_role: "supplier",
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
const facts = { isCounterpartyActive: true, isCounterpartyCurrent: true }

function fake(
  state: {
    replay?: { snapshot: ContractSnapshot; revision: number }
    latest?: ContractSnapshot
  } = {},
) {
  const saved: { contract: ContractEntity }[] = []
  const deps = {
    contractRepository: repositoryFake(ContractRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (contract: ContractEntity) => {
        saved.push({ contract })
        return { id: contract.id, revision: contract.expectedRevision + 1 }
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
  expect(saved[0]?.contract.deadlineOn).toBeNull()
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
  const snapshot = { ...command, deadline_on: null }
  const { deps, saved } = fake({
    replay: { snapshot, revision: 1 },
  })
  const unavailable = { isCounterpartyActive: false, isCounterpartyCurrent: false }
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
  const latest = {
    ...command,
    expected_revision: 1,
    change: { type: "corrected" as const },
    terms: "Fixed",
    deadline_on: null,
  }
  const { deps } = fake({ latest })
  const result = await new RecordContract(unitContext, deps).execute({
    ...command,
    expected_revision: 1,
    terms: "Other",
    change: { type: "corrected" },
    key: "key",
    isCounterpartyActive: false,
    isCounterpartyCurrent: false,
  })
  expectFailure(result, ConflictError, "contract_revision_conflict")
})

test("訂正は取引先の版だけを、解約はどちらも確かめない", async () => {
  const latest = { ...command, deadline_on: null }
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
  const execute = (change: ContractChangeValue, isCounterpartyCurrent: boolean) =>
    new RecordContract(unitContext, fake({ latest }).deps).execute({
      ...change,
      key: crypto.randomUUID(),
      isCounterpartyActive: false,
      isCounterpartyCurrent,
    })
  expect(await execute(corrected, true)).toEqual({ id: command.id, revision: 2 })
  expectFailure(await execute(corrected, false), ConflictError, "contract_counterparty_outdated")
  expect(await execute(terminated, false)).toEqual({ id: command.id, revision: 2 })
})

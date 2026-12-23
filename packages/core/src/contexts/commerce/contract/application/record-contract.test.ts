import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"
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

const today = "2026-01-15"

function fake(
  state: {
    replay?: { snapshot: ContractSnapshot; revision: number }
    latest?: ContractSnapshot
    isActive?: boolean
    isCurrent?: boolean
  } = {},
) {
  const saved: { contract: ContractEntity }[] = []
  const checked: unknown[] = []
  const deps = {
    contractRepository: repositoryFake(ContractRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (contract: ContractEntity) => {
        saved.push({ contract })
        return { id: contract.id, revision: contract.expectedRevision + 1 }
      },
    }),
    isPartyActive: repositoryFake(IsPartyActive, {
      execute: async (props) => {
        checked.push(props)
        return state.isActive ?? true
      },
    }),
    isCustomerVersionCurrent: repositoryFake(IsCustomerVersionCurrent, {
      execute: async (props) => {
        checked.push(props)
        return state.isCurrent ?? true
      },
    }),
  }
  return { deps, saved, checked }
}

test("取引先を確かめて保存する", async () => {
  const { deps, saved, checked } = fake()
  const result = await new RecordContract(unitContext, deps).execute({
    ...command,
    key: crypto.randomUUID(),
    today,
  })
  expect(result).toEqual({ id: command.id, revision: 1 })
  expect(checked).toEqual([
    { id: command.counterparty_id, role: "supplier", date: today },
    { id: command.counterparty_id, revision: 1, name: "Example Supplier" },
  ])
  expect(saved[0]?.contract.deadlineOn).toBeNull()
})

test("利用中でない取引先、古い取引先の版を理由ごとに断って保存しない", async () => {
  for (const [state, code] of [
    [{ isActive: false }, "contract_counterparty_inactive"],
    [{ isCurrent: false }, "contract_counterparty_outdated"],
  ] as const) {
    const { deps, saved } = fake(state)
    const result = await new RecordContract(unitContext, deps).execute({
      ...command,
      key: crypto.randomUUID(),
      today,
    })
    expectFailure(result, ConflictError, code)
    expect(saved).toEqual([])
  }
})

test("同じ冪等キーの再送は、取引先が使えなくなった後も保存済みの版を返し、内容の違いを拒否する", async () => {
  const snapshot = { ...command, deadline_on: null }
  const { deps, saved, checked } = fake({
    replay: { snapshot, revision: 1 },
    isActive: false,
    isCurrent: false,
  })
  expect(
    await new RecordContract(unitContext, deps).execute({ ...command, key: "key", today }),
  ).toEqual({ id: command.id, revision: 1 })
  expectFailure(
    await new RecordContract(unitContext, deps).execute({
      ...command,
      terms: "Other",
      key: "key",
      today,
    }),
    ConflictError,
    "idempotency_key_reused",
  )
  expect(checked).toEqual([])
  expect(saved).toEqual([])
})

test("古い版を前提にした変更は取引先を確かめる前に競合として返す", async () => {
  const latest = {
    ...command,
    expected_revision: 1,
    change: { type: "corrected" as const },
    terms: "Fixed",
    deadline_on: null,
  }
  const { deps, checked } = fake({ latest })
  const result = await new RecordContract(unitContext, deps).execute({
    ...command,
    expected_revision: 1,
    terms: "Other",
    change: { type: "corrected" },
    key: "key",
    today,
  })
  expectFailure(result, ConflictError, "contract_revision_conflict")
  expect(checked).toEqual([])
})

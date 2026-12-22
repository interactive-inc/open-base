import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { ContractRepository } from "@open-base/core/commerce/contract/infrastructure/repositories/contract.repository"
import { expect, test } from "vitest"
import { RecordContract } from "@open-base/core/commerce/contract/application/record-contract"
import {
  ContractEntity,
  type ContractSnapshot,
} from "@open-base/core/commerce/contract/domain/entities/contract.entity"
import type { ContractCommand } from "@open-base/core/commerce/contract/domain/values/contract-change.value"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const command: ContractCommand = {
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

function fake(state: {
  replay?: { snapshot: ContractSnapshot; revision: number }
  latest?: ContractSnapshot
}) {
  const saved: ContractEntity[] = []
  return {
    saved,
    repository: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (contract: ContractEntity) => {
        saved.push(contract)
        return { id: contract.id, revision: contract.expectedRevision + 1 }
      },
    },
  }
}

test("照合の文を準備してから版を保存する", async () => {
  const { repository, saved } = fake({})
  const prepared: ContractEntity[] = []
  const result = await new RecordContract(unitContext, {
    contractRepository: repositoryFake(ContractRepository, repository),
    prepareReferences: async (contract) => {
      prepared.push(contract)
      return []
    },
  }).execute({ ...command, key: crypto.randomUUID() })
  expect(result).toEqual({ id: command.id, revision: 1 })
  expect(prepared).toEqual(saved)
  expect(saved[0]?.deadlineOn).toBeNull()
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  const snapshot = { ...command, deadline_on: null }
  const { repository, saved } = fake({ replay: { snapshot, revision: 1 } })
  const never = async () => {
    throw new Error("must not prepare")
  }
  expect(
    await new RecordContract(unitContext, {
      contractRepository: repositoryFake(ContractRepository, repository),
      prepareReferences: never,
    }).execute({
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expectFailure(
    await new RecordContract(unitContext, {
      contractRepository: repositoryFake(ContractRepository, repository),
      prepareReferences: never,
    }).execute({
      ...command,
      terms: "Other",
      key: "key",
    }),
    ConflictError,
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})

test("古い版を前提にした変更は照合する前に競合として返す", async () => {
  const latest = {
    ...command,
    expected_revision: 1,
    change: { type: "corrected" as const },
    terms: "Fixed",
    deadline_on: null,
  }
  const { repository } = fake({ latest })
  const result = await new RecordContract(unitContext, {
    contractRepository: repositoryFake(ContractRepository, repository),
    prepareReferences: async () => {
      throw new Error("must not prepare")
    },
  }).execute({
    ...command,
    expected_revision: 1,
    terms: "Other",
    change: { type: "corrected" },
    key: "key",
  })
  expectFailure(result, ConflictError, "contract_revision_conflict")
})

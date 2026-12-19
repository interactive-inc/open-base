import { expect, test } from "vitest"
import { saveContract } from "@open-base/core/commerce/contract/application/save-contract"
import {
  ContractEntity,
  type ContractSnapshot,
} from "@open-base/core/commerce/contract/domain/entities/contract.entity"
import type { ContractCommand } from "@open-base/core/commerce/contract/domain/contract-command"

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
        return { id: contract.snapshot.id, revision: contract.snapshot.expected_revision + 1 }
      },
    },
  }
}

test("照合の文を準備してから版を保存する", async () => {
  const { repository, saved } = fake({})
  const prepared: ContractEntity[] = []
  const result = await saveContract(repository, command, crypto.randomUUID(), async (contract) => {
    prepared.push(contract)
    return []
  })
  expect(result).toEqual({ id: command.id, revision: 1 })
  expect(prepared).toEqual(saved)
  expect(saved[0]?.snapshot.deadline_on).toBeNull()
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  const snapshot = { ...command, deadline_on: null }
  const { repository, saved } = fake({ replay: { snapshot, revision: 1 } })
  const never = async () => {
    throw new Error("must not prepare")
  }
  expect(await saveContract(repository, command, "key", never)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(await saveContract(repository, { ...command, terms: "Other" }, "key", never)).toBe(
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
  const result = await saveContract(
    repository,
    { ...command, expected_revision: 1, terms: "Other", change: { type: "corrected" } },
    "key",
    async () => {
      throw new Error("must not prepare")
    },
  )
  expect(result).toBe("contract_revision_conflict")
})

import { expect, test } from "vitest"
import { saveTaxProfile } from "@open-base/core/accounting/tax/application/save-tax-profile"
import {
  TaxProfileEntity,
  type TaxProfileSnapshot,
} from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"
import type { TaxProfileCommand } from "@open-base/core/accounting/tax/domain/tax-profile-command"

const command: TaxProfileCommand = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Example Supplier",
  subject: {
    type: "counterparty",
    counterparty_id: crypto.randomUUID(),
    counterparty_revision: 1,
    counterparty_name: "Example Supplier",
  },
  taxable: "unknown",
  registrations: [],
  confirmation: { checked_on: "2026-12-01", source: "public_registry", note: "Not found" },
  invoice_rounding: null,
  status: "active",
  change: { type: "registered" },
  reason: "Checked the registry",
}
const reference = { kind: "reference" } as unknown as D1PreparedStatement

function fake(state: {
  replay?: { snapshot: TaxProfileSnapshot; revision: number }
  latest?: TaxProfileSnapshot
}) {
  const saved: { profile: TaxProfileEntity; references: readonly D1PreparedStatement[] }[] = []
  return {
    saved,
    repository: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (
        profile: TaxProfileEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ profile, references })
        return { id: profile.snapshot.id, revision: profile.snapshot.expected_revision + 1 }
      },
    },
  }
}

function snapshot() {
  const entity = TaxProfileEntity.change(null, command)
  if (typeof entity === "string") throw new Error(entity)
  return entity.snapshot
}

test("取引先の照合を同じバッチに並べて保存する", async () => {
  const { repository, saved } = fake({})
  const prepared: TaxProfileEntity[] = []
  const result = await saveTaxProfile(repository, command, crypto.randomUUID(), (profile) => {
    prepared.push(profile)
    return [reference]
  })
  expect(result).toEqual({ id: command.id, revision: 1 })
  expect(prepared).toHaveLength(1)
  expect(saved[0]?.references).toEqual([reference])
  expect(saved[0]?.profile.snapshot.subject_key).toMatch(/^counterparty:/)
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  const { repository, saved } = fake({ replay: { snapshot: snapshot(), revision: 1 } })
  const never = () => {
    throw new Error("must not prepare")
  }
  expect(await saveTaxProfile(repository, command, "key", never)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(await saveTaxProfile(repository, { ...command, name: "Other" }, "key", never)).toBe(
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})

test("古い版を前提にした書込みは照合を準備する前に競合として返す", async () => {
  const { repository, saved } = fake({ latest: snapshot() })
  const never = () => {
    throw new Error("must not prepare")
  }
  expect(await saveTaxProfile(repository, command, "key", never)).toBe(
    "tax_profile_revision_conflict",
  )
  expect(saved).toEqual([])
})

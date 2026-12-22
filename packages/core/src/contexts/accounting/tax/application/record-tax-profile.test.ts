import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { TaxProfileRepository } from "@open-base/core/accounting/tax/infrastructure/repositories/tax-profile.repository"
import { expect, test } from "vitest"
import { RecordTaxProfile } from "@open-base/core/accounting/tax/application/record-tax-profile"
import {
  TaxProfileEntity,
  type TaxProfileSnapshot,
} from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"
import type { TaxProfileChangeValue } from "@open-base/core/accounting/tax/domain/values/tax-profile-change.value"

const command: Readonly<TaxProfileChangeValue> = {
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
const reference = fakeWriteEffect({ kind: "reference" })

function fake(state: {
  replay?: { snapshot: TaxProfileSnapshot; revision: number }
  latest?: TaxProfileSnapshot
}) {
  const saved: { profile: TaxProfileEntity; references: readonly object[] }[] = []
  return {
    saved,
    repository: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (profile: TaxProfileEntity, _key: string, references: readonly object[]) => {
        saved.push({ profile, references })
        return { id: profile.id, revision: profile.expectedRevision + 1 }
      },
    },
  }
}

function snapshot() {
  const entity = TaxProfileEntity.change(null, command)
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity.toSnapshot()
}

test("取引先の照合を同じバッチに並べて保存する", async () => {
  const { repository, saved } = fake({})
  const prepared: TaxProfileEntity[] = []
  const result = await new RecordTaxProfile(unitContext, {
    taxProfileRepository: repositoryFake(TaxProfileRepository, repository),
    prepareReferences: (profile) => {
      prepared.push(profile)
      return [reference]
    },
  }).execute({ ...command, key: crypto.randomUUID() })
  expect(result).toEqual({ id: command.id, revision: 1 })
  expect(prepared).toHaveLength(1)
  expect(saved[0]?.references).toEqual([reference])
  expect(saved[0]?.profile.subjectKey).toMatch(/^counterparty:/)
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  const { repository, saved } = fake({ replay: { snapshot: snapshot(), revision: 1 } })
  const never = () => {
    throw new Error("must not prepare")
  }
  expect(
    await new RecordTaxProfile(unitContext, {
      taxProfileRepository: repositoryFake(TaxProfileRepository, repository),
      prepareReferences: never,
    }).execute({
      ...command,
      key: "key",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await new RecordTaxProfile(unitContext, {
      taxProfileRepository: repositoryFake(TaxProfileRepository, repository),
      prepareReferences: never,
    }).execute({
      ...command,
      name: "Other",
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

test("古い版を前提にした書込みは照合を準備する前に競合として返す", async () => {
  const { repository, saved } = fake({ latest: snapshot() })
  const never = () => {
    throw new Error("must not prepare")
  }
  expect(
    await new RecordTaxProfile(unitContext, {
      taxProfileRepository: repositoryFake(TaxProfileRepository, repository),
      prepareReferences: never,
    }).execute({
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "tax_profile_revision_conflict" })
  expect(saved).toEqual([])
})

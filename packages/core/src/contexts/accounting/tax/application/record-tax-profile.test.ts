import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { TaxProfileRepository } from "@open-base/core/accounting/tax/infrastructure/repositories/tax-profile.repository"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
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

/** 取引先の版の照会。照会した版を `asked` に残す。 */
function customers(current: boolean) {
  const asked: unknown[] = []
  return {
    asked,
    isCustomerVersionCurrent: repositoryFake(IsCustomerVersionCurrent, {
      execute: async (props) => {
        asked.push(props)
        return current
      },
    }),
  }
}

function fake(state: {
  replay?: { snapshot: TaxProfileSnapshot; revision: number }
  latest?: TaxProfileSnapshot
}) {
  const saved: TaxProfileEntity[] = []
  return {
    saved,
    repository: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (profile: TaxProfileEntity) => {
        saved.push(profile)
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

test("取引先の名称と版が最新なら保存し、古ければ拒否する", async () => {
  const { repository, saved } = fake({})
  const current = customers(true)
  const taxProfileRepository = repositoryFake(TaxProfileRepository, repository)
  const result = await new RecordTaxProfile(unitContext, {
    taxProfileRepository,
    isCustomerVersionCurrent: current.isCustomerVersionCurrent,
  }).execute({ ...command, key: crypto.randomUUID() })
  expect(result).toEqual({ id: command.id, revision: 1 })
  expect(current.asked).toEqual([
    {
      id: (command.subject as { counterparty_id: string }).counterparty_id,
      revision: 1,
      name: "Example Supplier",
    },
  ])
  expect(saved).toHaveLength(1)
  expect(saved[0]?.subjectKey).toMatch(/^counterparty:/)
  expect(
    await new RecordTaxProfile(unitContext, {
      taxProfileRepository,
      isCustomerVersionCurrent: customers(false).isCustomerVersionCurrent,
    }).execute({ ...command, key: crypto.randomUUID() }),
  ).toMatchObject({ constructor: ConflictError, code: "tax_profile_counterparty_outdated" })
  expect(saved).toHaveLength(1)
})

test("同じ冪等キーの再送は保存済みの版を返し、内容の違いを拒否する", async () => {
  const { repository, saved } = fake({ replay: { snapshot: snapshot(), revision: 1 } })
  const { asked, isCustomerVersionCurrent } = customers(false)
  expect(
    await new RecordTaxProfile(unitContext, {
      taxProfileRepository: repositoryFake(TaxProfileRepository, repository),
      isCustomerVersionCurrent,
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
      isCustomerVersionCurrent,
    }).execute({
      ...command,
      name: "Other",
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect([saved, asked]).toEqual([[], []])
})

test("古い版を前提にした書込みは取引先を読む前に競合として返す", async () => {
  const { repository, saved } = fake({ latest: snapshot() })
  const { asked, isCustomerVersionCurrent } = customers(false)
  expect(
    await new RecordTaxProfile(unitContext, {
      taxProfileRepository: repositoryFake(TaxProfileRepository, repository),
      isCustomerVersionCurrent,
    }).execute({
      ...command,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "tax_profile_revision_conflict" })
  expect([saved, asked]).toEqual([[], []])
})

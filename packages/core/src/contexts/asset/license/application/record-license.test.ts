import { ConflictError } from "@open-base/core/lib/errors"
import { LicenseChangeValue } from "@open-base/core/asset/license/domain/values/license-change.value"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"
import { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"
import { expect, test } from "vitest"
import { RecordLicense } from "@open-base/core/asset/license/application/record-license"
import { LicenseEntity } from "@open-base/core/asset/license/domain/entities/license.entity"

const command: ConstructorParameters<typeof LicenseChangeValue>[0] = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "Example Editor",
  unit: "Per user",
  seats: 2,
  renews_on: "2027-04-01",
  owner_id: crypto.randomUUID(),
  contract: { id: crypto.randomUUID(), revision: 1, counterparty_id: crypto.randomUUID() },
  action: "register",
  reason: "Subscribed",
}
const stored = new LicenseEntity({ version: new LicenseChangeValue(command) })
const facts = { isOwnerActive: true, isContractActive: true }
const absentFacts = { ...facts, isOwnerActive: false }

function fake(state: { replay?: LicenseEntity; latest?: LicenseEntity; assigned?: number }) {
  const saved: LicenseEntity[] = []
  const context = {
    licenseRepository: repositoryFake(LicenseRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (license: LicenseEntity) => {
        saved.push(license)
        return { id: license.id, revision: license.revision }
      },
    }),
    licenseAssignmentRepository: repositoryFake(LicenseAssignmentRepository, {
      countActive: async (ids: readonly string[]) =>
        new Map(ids.map((id) => [id, state.assigned ?? 0])),
    }),
  }
  return { context, saved }
}

test("登録は担当者の在籍と、契約が今日有効なことを確かめる", async () => {
  const { context, saved } = fake({})
  expect(
    await new RecordLicense(unitContext, context).execute({
      ...command,
      ...facts,
      key: "key",
      today: "2026-07-18",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
})

test("在籍していない担当者、有効でない契約、割当より少ない席数は保存しない", async () => {
  const absent = fake({})
  expect(
    await new RecordLicense(unitContext, absent.context).execute({
      ...command,
      ...absentFacts,
      key: "key",
      today: "2026-07-18",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "license_owner_unavailable" })
  expect(absent.saved).toEqual([])
  const expired = fake({})
  expect(
    await new RecordLicense(unitContext, expired.context).execute({
      ...command,
      ...facts,
      isContractActive: false,
      key: "key",
      today: "2026-07-18",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "license_contract_unavailable" })
  expect(expired.saved).toEqual([])
  const crowded = fake({ latest: stored, assigned: 2 })
  const amend = { ...command, expected_revision: 1, action: "amend" as const, seats: 1 }
  expect(
    await new RecordLicense(unitContext, crowded.context).execute({
      ...amend,
      ...facts,
      key: "key",
      today: "2026-07-18",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "license_seats_below_assigned" })
  expect(crowded.saved).toEqual([])
})

test("同じ契約と担当者のままの変更は、照合をし直さない", async () => {
  const { context, saved } = fake({
    latest: stored,
    assigned: 1,
  })
  const amend = { ...command, expected_revision: 1, action: "amend" as const, seats: 5 }
  expect(
    await new RecordLicense(unitContext, context).execute({
      ...amend,
      ...absentFacts,
      isContractActive: false,
      key: "key",
      today: "2026-07-18",
    }),
  ).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(saved).toHaveLength(1)
})

test("同じ冪等キーの再送は、契約と担当者が使えなくなった後も保存済みの版を返し、内容が違えば拒否する", async () => {
  const replayed = fake({
    replay: stored,
  })
  expect(
    await new RecordLicense(unitContext, replayed.context).execute({
      ...command,
      ...absentFacts,
      isContractActive: false,
      key: "key",
      today: "2026-07-18",
    }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await new RecordLicense(unitContext, replayed.context).execute({
      ...command,
      ...absentFacts,
      isContractActive: false,
      seats: 9,
      key: "key",
      today: "2026-07-18",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "idempotency_key_reused" })
  expect(replayed.saved).toEqual([])
})

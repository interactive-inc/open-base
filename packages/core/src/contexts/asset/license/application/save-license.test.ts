import { expect, test } from "vitest"
import {
  saveLicense,
  type LicensePreparation,
} from "@open-base/core/asset/license/application/save-license"
import type {
  LicenseEntity,
  LicenseSnapshot,
} from "@open-base/core/asset/license/domain/entities/license.entity"
import type { LicenseCommand } from "@open-base/core/asset/license/domain/license-command"

const command: LicenseCommand = {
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
const stored: LicenseSnapshot = { ...command, status: "active" }
const check = {} as D1PreparedStatement

function fake(state: {
  replay?: { snapshot: LicenseSnapshot; revision: number }
  latest?: LicenseSnapshot
  assigned?: number
  active?: boolean
}) {
  const saved: Array<{ license: LicenseEntity; references: readonly unknown[] }> = []
  const owners: string[] = []
  const context = {
    licenses: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      save: async (
        license: LicenseEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ license, references })
        return { id: license.snapshot.id, revision: license.snapshot.expected_revision + 1 }
      },
    },
    assignments: {
      countActive: async (ids: readonly string[]) =>
        new Map(ids.map((id) => [id, state.assigned ?? 0])),
    },
  }
  const preparation: LicensePreparation = {
    isActiveEmployee: async (id) => {
      owners.push(id)
      return state.active ?? true
    },
    contract: () => [check],
  }
  return { context, preparation, saved, owners }
}

test("登録は担当者の在籍を確かめ、契約の照合を版の追記と同じバッチに並べる", async () => {
  const { context, preparation, saved, owners } = fake({})
  expect(await saveLicense(context, command, "key", preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(owners).toEqual([command.owner_id])
  expect(saved[0]?.references).toEqual([check])
})

test("在籍していない担当者と、割当より少ない席数は保存しない", async () => {
  const absent = fake({ active: false })
  expect(await saveLicense(absent.context, command, "key", absent.preparation)).toBe(
    "license_owner_unavailable",
  )
  expect(absent.saved).toEqual([])
  const crowded = fake({ latest: stored, assigned: 2 })
  const amend = { ...command, expected_revision: 1, action: "amend" as const, seats: 1 }
  expect(await saveLicense(crowded.context, amend, "key", crowded.preparation)).toBe(
    "license_seats_below_assigned",
  )
  expect(crowded.saved).toEqual([])
})

test("同じ契約と担当者のままの変更は、照合をし直さない", async () => {
  const { context, preparation, saved, owners } = fake({ latest: stored, assigned: 1 })
  const amend = { ...command, expected_revision: 1, action: "amend" as const, seats: 5 }
  expect(await saveLicense(context, amend, "key", preparation)).toEqual({
    id: command.id,
    revision: 2,
  })
  expect(owners).toEqual([])
  expect(saved[0]?.references).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const replayed = fake({ replay: { snapshot: stored, revision: 1 } })
  expect(await saveLicense(replayed.context, command, "key", replayed.preparation)).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await saveLicense(replayed.context, { ...command, seats: 9 }, "key", replayed.preparation),
  ).toBe("idempotency_key_reused")
  expect(replayed.saved).toEqual([])
})

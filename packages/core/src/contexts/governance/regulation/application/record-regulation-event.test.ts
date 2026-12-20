import { expect, test } from "vitest"
import {
  recordRegulationEvent,
  type RegulationEventPreparation,
} from "@open-base/core/governance/regulation/application/record-regulation-event"
import type {
  PlannedRegulationEvent,
  RegulationEvent,
} from "@open-base/core/governance/regulation/domain/regulation-event"
import type { RegulationSnapshot } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import {
  establishedOf,
  owner,
} from "@open-base/core/governance/regulation/domain/regulation.test-support"

const { established } = establishedOf()
const notification = { name: "notification" } as unknown as D1PreparedStatement

function fake(
  state: {
    head?: RegulationSnapshot | null
    replay?: RegulationEvent | null
    recipient?: string | null
    changed?: boolean
    today?: string
  } = {},
) {
  const saved: Array<{
    event: PlannedRegulationEvent
    head: number
    effects: readonly D1PreparedStatement[]
  }> = []
  const notified: string[] = []
  const context = {
    regulations: {
      find: async () => {
        const head = state.head === undefined ? established : state.head
        return { head, target: head }
      },
    },
    events: {
      list: async () => [],
      replay: async () => state.replay ?? null,
      save: async (
        event: PlannedRegulationEvent,
        head: number,
        _key: string,
        effects: readonly D1PreparedStatement[],
      ) => {
        if (state.changed) return "regulation_changed" as const
        saved.push({ event, head, effects })
        return { ...event, recorded_at: "2028-03-10T00:00:00.000Z" }
      },
    },
  }
  const preparation: RegulationEventPreparation = {
    today: state.today ?? "2028-03-10",
    renewalRecipient: async () => (state.recipient === undefined ? "account" : state.recipient),
    notifyRenewal: (input) => {
      notified.push(`${input.accountId}:${input.title}`)
      return [notification]
    },
  }
  return { context, preparation, saved, notified }
}

test("周知は読んだ最新の版の番号を前提に保存し、通知を並べない", async () => {
  const { context, preparation, saved, notified } = fake()
  const result = await recordRegulationEvent(
    context,
    established.id,
    { kind: "notified", revision: 2, occurred_on: "2027-03-25", method: "posting", note: null },
    "key",
    preparation,
  )
  expect(result).toMatchObject({ kind: "notified", revision: 2, method: "posting" })
  expect(saved.map((item) => [item.head, item.effects])).toEqual([[2, []]])
  expect(notified).toEqual([])
})

test("知らせる記録は担当者のアカウントへの通知を同じバッチに並べ、アカウントが無ければ記録しない", async () => {
  const remind = { kind: "reminded" as const, revision: 2, note: null }
  const { context, preparation, saved, notified } = fake()
  expect(
    await recordRegulationEvent(context, established.id, remind, "key", preparation),
  ).toMatchObject({ kind: "reminded", employee_id: owner })
  expect(saved[0]!.effects).toEqual([notification])
  expect(notified).toEqual([`account:${established.title}`])
  const missing = fake({ recipient: null })
  expect(
    await recordRegulationEvent(
      missing.context,
      established.id,
      remind,
      "key",
      missing.preparation,
    ),
  ).toBe("regulation_renewal_owner_unavailable")
  expect(missing.saved).toEqual([])
})

test("同じ鍵の再送は保存済みの記録を返し、違う手続きは拒否し、無い規程は拒否する", async () => {
  const notice = {
    kind: "filed" as const,
    revision: 2,
    occurred_on: "2027-03-28",
    note: null,
  }
  const prior: RegulationEvent = {
    id: crypto.randomUUID(),
    regulation_id: established.id,
    revision: 2,
    kind: "filed",
    occurred_on: "2027-03-28",
    method: null,
    note: null,
    employee_id: null,
    retracts_id: null,
    recorded_at: "2027-03-28T00:00:00.000Z",
  }
  const replayed = fake({ replay: prior })
  expect(
    await recordRegulationEvent(
      replayed.context,
      established.id,
      notice,
      "key",
      replayed.preparation,
    ),
  ).toEqual(prior)
  expect(
    await recordRegulationEvent(
      replayed.context,
      established.id,
      { ...notice, occurred_on: "2027-03-29" },
      "key",
      replayed.preparation,
    ),
  ).toBe("idempotency_key_reused")
  const missing = fake({ head: null })
  expect(
    await recordRegulationEvent(
      missing.context,
      established.id,
      notice,
      "key",
      missing.preparation,
    ),
  ).toBe("regulation_not_found")
  const changed = fake({ changed: true })
  expect(
    await recordRegulationEvent(
      changed.context,
      established.id,
      notice,
      "key",
      changed.preparation,
    ),
  ).toBe("regulation_changed")
})

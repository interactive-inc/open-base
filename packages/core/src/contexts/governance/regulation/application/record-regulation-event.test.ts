import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { RegulationRenewalAdapter } from "@open-base/core/governance/regulation/infrastructure/adapters/regulation-renewal.adapter"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import { RegulationEventRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-event.repository"
import { expect, test } from "vitest"
import { RecordRegulationEvent } from "@open-base/core/governance/regulation/application/record-regulation-event"
import { RegulationEventEntity } from "@open-base/core/governance/regulation/domain/entities/regulation-event.entity"
import type { RegulationEntity } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import {
  establishedOf,
  owner,
} from "@open-base/core/governance/regulation/test/regulation.test-support"

const { established } = establishedOf()
const today = "2028-03-10"
const now = new Date("2028-03-10T00:00:00.000Z")

function fake(
  state: {
    head?: RegulationEntity | null
    replay?: RegulationEventEntity | null
    recipient?: string | null
    changed?: boolean
  } = {},
) {
  const saved: Array<{
    event: RegulationEventEntity
    head: number
    reminder: Readonly<{ title: string; accountId: string }> | null
  }> = []
  const context = {
    regulationsRepository: repositoryFake(RegulationRepository, {
      find: async () => {
        const head = state.head === undefined ? established : state.head
        return { head, target: head }
      },
    }),
    eventsRepository: repositoryFake(RegulationEventRepository, {
      list: async () => [],
      replay: async () => state.replay ?? null,
      save: async (
        event: RegulationEventEntity,
        head: number,
        _key: string,
        reminder: Readonly<{ title: string; accountId: string }> | null,
      ) => {
        if (state.changed) {
          return new ConflictError("regulation_changed")
        }
        saved.push({ event, head, reminder })
        return event
      },
    }),
  }
  const dependencies = {
    renewalAdapter: repositoryFake(RegulationRenewalAdapter, {
      recipient: async () => (state.recipient === undefined ? "account" : state.recipient),
    }),
  }
  return { context, dependencies, saved }
}

test("周知は読んだ最新の版の番号を前提に保存し、通知を並べない", async () => {
  const { context, dependencies, saved } = fake()
  const result = await new RecordRegulationEvent(unitContext, {
    ...context,
    ...dependencies,
  }).execute({
    regulationId: established.id,
    kind: "notified",
    revision: 2,
    occurred_on: "2027-03-25",
    method: "posting",
    note: null,
    today,
    now,
    key: "key",
  })
  expect(result).toMatchObject({ kind: "notified", revision: 2, method: "posting" })
  expect(saved.map((item) => [item.head, item.reminder])).toEqual([[2, null]])
})

test("知らせる記録は担当者のアカウントへの通知を同じバッチに並べ、アカウントが無ければ記録しない", async () => {
  const remind = { kind: "reminded" as const, revision: 2, note: null }
  const { context, dependencies, saved } = fake()
  expect(
    await new RecordRegulationEvent(unitContext, { ...context, ...dependencies }).execute({
      regulationId: established.id,
      ...remind,
      today,
      now,
      key: "key",
    }),
  ).toMatchObject({ kind: "reminded", employee_id: owner })
  expect(saved[0]!.reminder).toEqual({ title: established.version.title, accountId: "account" })
  const missing = fake({ recipient: null })
  const regulationRenewalOwnerUnavailable = await new RecordRegulationEvent(unitContext, {
    ...missing.context,
    ...missing.dependencies,
  }).execute({ regulationId: established.id, ...remind, today, now, key: "key" })
  expect(regulationRenewalOwnerUnavailable).toBeInstanceOf(ConflictError)
  expect(regulationRenewalOwnerUnavailable).toMatchObject({
    code: "regulation_renewal_owner_unavailable",
  })
  expect(missing.saved).toEqual([])
})

test("同じ鍵の再送は保存済みの記録を返し、違う手続きは拒否し、無い規程は拒否する", async () => {
  const notice = {
    kind: "filed" as const,
    revision: 2,
    occurred_on: "2027-03-28",
    note: null,
  }
  const prior = new RegulationEventEntity({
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
  })
  const replayed = fake({ replay: prior })
  expect(
    await new RecordRegulationEvent(unitContext, {
      ...replayed.context,
      ...replayed.dependencies,
    }).execute({ regulationId: established.id, ...notice, today, now, key: "key" }),
  ).toEqual(prior)
  const idempotencyKeyReused = await new RecordRegulationEvent(unitContext, {
    ...replayed.context,
    ...replayed.dependencies,
  }).execute({
    regulationId: established.id,
    ...notice,
    occurred_on: "2027-03-29",
    today,
    now,
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  const missing = fake({ head: null })
  const regulationNotFound = await new RecordRegulationEvent(unitContext, {
    ...missing.context,
    ...missing.dependencies,
  }).execute({ regulationId: established.id, ...notice, today, now, key: "key" })
  expect(regulationNotFound).toBeInstanceOf(NotFoundError)
  expect(regulationNotFound).toMatchObject({ code: "regulation_not_found" })
  const changed = fake({ changed: true })
  const regulationChanged = await new RecordRegulationEvent(unitContext, {
    ...changed.context,
    ...changed.dependencies,
  }).execute({ regulationId: established.id, ...notice, today, now, key: "key" })
  expect(regulationChanged).toBeInstanceOf(ConflictError)
  expect(regulationChanged).toMatchObject({ code: "regulation_changed" })
})

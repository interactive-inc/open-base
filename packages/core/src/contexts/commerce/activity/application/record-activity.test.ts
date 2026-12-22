import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { RecordActivity } from "@open-base/core/commerce/activity/application/record-activity"
import type { ActivityEntity } from "@open-base/core/commerce/activity/domain/entities/activity.entity"
import { ActivityRepository } from "@open-base/core/commerce/activity/infrastructure/repositories/activity.repository"
import { IsOpportunityOpen } from "@open-base/core/commerce/opportunity/interface/queries/is-opportunity-open"

const command = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  opportunity_id: crypto.randomUUID(),
  name: "First call",
  channel: "call",
  occurred_at: "2027-01-10T01:00:00.000Z",
  notes: "Introduced the plan",
  status: "recorded",
} as const

function fake(state: { isOpen: boolean }) {
  const saved = new Map<string, ActivityEntity>()
  const deps = {
    activityRepository: repositoryFake(ActivityRepository, {
      load: async (_id: string, key: string) => ({
        replay: saved.get(key) ?? null,
        latest: [...saved.values()].at(-1) ?? null,
      }),
      save: async (activity: ActivityEntity, key: string) => {
        saved.set(key, activity)
        return { id: activity.id, revision: activity.expectedRevision + 1 }
      },
    }),
    isOpportunityOpen: repositoryFake(IsOpportunityOpen, { execute: async () => state.isOpen }),
  }
  return { deps, saved }
}

test("進行中でない商談には新しく記録せず、記録済みの活動は商談が終わった後も直せる", async () => {
  const state = { isOpen: false }
  const { deps, saved } = fake(state)
  const record = new RecordActivity(unitContext, deps)
  expect(await record.execute({ ...command, key: "first" })).toMatchObject({
    constructor: ConflictError,
    code: "activity_opportunity_unavailable",
  })
  expect(saved.size).toBe(0)
  state.isOpen = true
  expect(await record.execute({ ...command, key: "first" })).toEqual({
    id: command.id,
    revision: 1,
  })
  state.isOpen = false
  expect(
    await record.execute({ ...command, expected_revision: 1, name: "Renamed", key: "second" }),
  ).toEqual({ id: command.id, revision: 2 })
})

test("同じ冪等キーの再送は、商談が終わった後も保存済みの版を返し、内容が違えば拒否する", async () => {
  const state = { isOpen: true }
  const { deps, saved } = fake(state)
  const record = new RecordActivity(unitContext, deps)
  await record.execute({ ...command, key: "first" })
  state.isOpen = false
  expect(await record.execute({ ...command, key: "first" })).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(await record.execute({ ...command, notes: "Other", key: "first" })).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  expect(await record.execute({ ...command, key: "other" })).toMatchObject({
    constructor: ConflictError,
    code: "activity_revision_conflict",
  })
  expect(saved.size).toBe(1)
})

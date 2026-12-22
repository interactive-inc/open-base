import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { RecordOpportunity } from "@open-base/core/commerce/opportunity/application/record-opportunity"
import type { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import { IsPartyActive } from "@open-base/core/external/counterparty/interface/queries/is-party-active"

const command = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "New plan",
  customer_id: crypto.randomUUID(),
  stage: "lead",
  expected_close_on: null,
  amount_yen: null,
  today: "2027-01-10",
} as const

function fake(state: { isActive: boolean }) {
  const saved = new Map<string, ReturnType<typeof OpportunityRepository.revisionOf>>()
  const asked: unknown[] = []
  const deps = {
    opportunityRepository: repositoryFake(OpportunityRepository, {
      load: async (_id: string, key: string) => ({
        replay: saved.get(key) ?? null,
        latest: [...saved.values()].at(-1) ?? null,
      }),
      save: async (opportunity: OpportunityEntity, key: string) => {
        saved.set(key, OpportunityRepository.revisionOf(opportunity))
        return { id: opportunity.id, revision: opportunity.expectedRevision + 1 }
      },
    }),
    isPartyActive: repositoryFake(IsPartyActive, {
      execute: async (props) => {
        asked.push(props)
        return state.isActive
      },
    }),
  }
  return { deps, saved, asked }
}

test("今日利用中の取引先だけを商談に結び付ける", async () => {
  const state = { isActive: false }
  const { deps, saved, asked } = fake(state)
  const record = new RecordOpportunity(unitContext, deps)
  expect(await record.execute({ ...command, key: "first" })).toMatchObject({
    constructor: ConflictError,
    code: "opportunity_customer_unavailable",
  })
  expect(asked).toEqual([{ id: command.customer_id, role: "customer", date: "2027-01-10" }])
  expect(saved.size).toBe(0)
  expect(await record.execute({ ...command, customer_id: null, key: "first" })).toEqual({
    id: command.id,
    revision: 1,
  })
})

test("同じ冪等キーの再送は、取引先が止まり日付が変わった後も保存済みの版を返し、内容が違えば拒否する", async () => {
  const state = { isActive: true }
  const { deps, saved } = fake(state)
  const record = new RecordOpportunity(unitContext, deps)
  await record.execute({ ...command, key: "first" })
  state.isActive = false
  expect(await record.execute({ ...command, today: "2027-02-01", key: "first" })).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(await record.execute({ ...command, name: "Other", key: "first" })).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  expect(await record.execute({ ...command, key: "other" })).toMatchObject({
    constructor: ConflictError,
    code: "opportunity_revision_conflict",
  })
  expect(saved.size).toBe(1)
})

import { ConflictError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { expect, test } from "vitest"
import { RecordOpportunity } from "@open-base/core/commerce/opportunity/application/record-opportunity"
import type { OpportunityEntity } from "@open-base/core/commerce/opportunity/domain/entities/opportunity.entity"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"

const command = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  name: "New plan",
  customer_id: crypto.randomUUID(),
  stage: "lead",
  expected_close_on: null,
  amount_yen: null,
} as const

function fake() {
  const saved = new Map<string, ReturnType<typeof OpportunityRepository.revisionOf>>()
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
  }
  return { deps, saved }
}

test("今日利用中の取引先だけを商談に結び付ける", async () => {
  const { deps, saved } = fake()
  const record = new RecordOpportunity(unitContext, deps)
  expect(await record.execute({ ...command, isCustomerActive: false, key: "first" })).toMatchObject(
    {
      constructor: ConflictError,
      code: "opportunity_customer_unavailable",
    },
  )
  expect(saved.size).toBe(0)
  expect(
    await record.execute({ ...command, customer_id: null, isCustomerActive: false, key: "first" }),
  ).toEqual({
    id: command.id,
    revision: 1,
  })
})

test("同じ冪等キーの再送は、取引先が止まった後も保存済みの版を返し、内容が違えば拒否する", async () => {
  const { deps, saved } = fake()
  const record = new RecordOpportunity(unitContext, deps)
  await record.execute({ ...command, isCustomerActive: true, key: "first" })
  expect(await record.execute({ ...command, isCustomerActive: false, key: "first" })).toEqual({
    id: command.id,
    revision: 1,
  })
  expect(
    await record.execute({ ...command, name: "Other", isCustomerActive: false, key: "first" }),
  ).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  expect(await record.execute({ ...command, isCustomerActive: false, key: "other" })).toMatchObject(
    {
      constructor: ConflictError,
      code: "opportunity_revision_conflict",
    },
  )
  expect(saved.size).toBe(1)
})

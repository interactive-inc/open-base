import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import { expect, test } from "vitest"
import { DeleteOpportunity } from "@open-base/core/commerce/opportunity/application/delete-opportunity"

function expectFailure(
  result: unknown,
  kind: new (message: string) => ApplicationError,
  code: string,
) {
  expect(result).toBeInstanceOf(kind)
  expect(result).toMatchObject({ code })
}

const id = crypto.randomUUID()
const command = { id, expected_revision: 3 }
const unreferenced = fakeWriteEffect({ name: "unreferenced" })
const preparation = { unreferenced: () => [unreferenced] }

type Result = Awaited<ReturnType<OpportunityRepository["delete"]>>

function fake(result: Result = { id, deleted_revisions: 3 }) {
  const calls: unknown[] = []
  return {
    calls,
    repository: {
      delete: async (command: unknown, references: readonly object[]) => {
        calls.push({ command, references })
        return result
      },
    },
  }
}

test("失注の商談も、活動・見積・受注・見込みの写しの参照を同じバッチで確かめて消す", async () => {
  const { repository, calls } = fake()
  expect(
    await new DeleteOpportunity(unitContext, {
      opportunityRepository: repositoryFake(OpportunityRepository, repository),
      ...preparation,
    }).execute(command),
  ).toEqual({
    id,
    deleted_revisions: 3,
  })
  expect(calls).toEqual([{ command, references: [unreferenced] }])
})

test("無い商談、古い版、参照が残る商談を符号で分ける", async () => {
  const run = (result: Result) =>
    new DeleteOpportunity(unitContext, {
      opportunityRepository: repositoryFake(OpportunityRepository, fake(result).repository),
      ...preparation,
    }).execute(command)
  expectFailure(
    await run(new NotFoundError("catalog_record_unavailable")),
    NotFoundError,
    "opportunity_not_found",
  )
  expectFailure(
    await run(new ConflictError("catalog_revision_conflict")),
    ConflictError,
    "opportunity_revision_conflict",
  )
  expectFailure(
    await run(new ConflictError("reference_unavailable")),
    ConflictError,
    "opportunity_referenced",
  )
})

import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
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
const request = { ...command, isReferenced: false }

type Result = Awaited<ReturnType<OpportunityRepository["delete"]>>

function fake(
  result: Result = { id, deleted_revisions: 3 },
  latestRevision: number | null = command.expected_revision,
) {
  const calls: unknown[] = []
  return {
    calls,
    repository: {
      latestRevision: async () => latestRevision,
      delete: async (command: unknown) => {
        calls.push(command)
        return result
      },
    },
  }
}

test("失注の商談も、活動・見積・受注・見込みの写しのどれからも指されていなければ消す", async () => {
  const { repository, calls } = fake()
  expect(
    await new DeleteOpportunity(unitContext, {
      opportunityRepository: repositoryFake(OpportunityRepository, repository),
    }).execute(request),
  ).toEqual({
    id,
    deleted_revisions: 3,
  })
  expect(calls).toEqual([command])
})

test("無い商談、古い版、参照が残る商談を符号で分ける", async () => {
  const run = (result: Result) =>
    new DeleteOpportunity(unitContext, {
      opportunityRepository: repositoryFake(OpportunityRepository, fake(result).repository),
    }).execute(request)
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

test("読んだ版が無いか古いか、参照が残る商談は、削除の文を実行する前に断る", async () => {
  for (const [latestRevision, isReferenced, kind, code] of [
    [null, true, NotFoundError, "opportunity_not_found"],
    [4, true, ConflictError, "opportunity_revision_conflict"],
    [3, true, ConflictError, "opportunity_referenced"],
  ] as const) {
    const { repository, calls } = fake(undefined, latestRevision)
    expectFailure(
      await new DeleteOpportunity(unitContext, {
        opportunityRepository: repositoryFake(OpportunityRepository, repository),
      }).execute({ ...command, isReferenced }),
      kind,
      code,
    )
    expect(calls).toEqual([])
  }
})

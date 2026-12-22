import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import { expect, test } from "vitest"
import { DeleteOffering } from "@open-base/core/catalog/offering/application/delete-offering"

type Result = Awaited<ReturnType<OfferingRepository["delete"]>>

function fake(result: Result, latestRevision: number | null = command.expected_revision) {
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

const command = { id: crypto.randomUUID(), expected_revision: 2 }
const request = { ...command, isReferenced: false }

test("在庫、見積、受注、案件のどれからも指されていない商品を消す", async () => {
  const deleted = fake({ id: command.id, deleted_revisions: 2 })
  expect(
    await new DeleteOffering(unitContext, {
      offeringRepository: repositoryFake(OfferingRepository, deleted.repository),
    }).execute(request),
  ).toEqual({
    id: command.id,
    deleted_revisions: 2,
  })
  expect(deleted.calls).toEqual([command])
})

test("無い商品、古い版、他の業務が指す商品を符号で分けて断る", async () => {
  for (const [result, kind, code] of [
    [new NotFoundError("catalog_record_unavailable"), NotFoundError, "offering_unavailable"],
    [new ConflictError("catalog_revision_conflict"), ConflictError, "offering_revision_conflict"],
    [new ConflictError("reference_unavailable"), ConflictError, "offering_referenced"],
  ] as const) {
    const refused = await new DeleteOffering(unitContext, {
      offeringRepository: repositoryFake(OfferingRepository, fake(result).repository),
    }).execute(request)
    expect(refused).toBeInstanceOf(kind)
    expect(refused).toMatchObject({ code })
  }
})

test("読んだ版が無いか古いか、参照が残る記録は、削除の文を実行する前に断る", async () => {
  for (const [latestRevision, isReferenced, constructor, code] of [
    [null, true, NotFoundError, "offering_unavailable"],
    [9, true, ConflictError, "offering_revision_conflict"],
    [command.expected_revision, true, ConflictError, "offering_referenced"],
  ] as const) {
    const refused = fake({ id: command.id, deleted_revisions: 1 }, latestRevision)
    expect(
      await new DeleteOffering(unitContext, {
        offeringRepository: repositoryFake(OfferingRepository, refused.repository),
      }).execute({ ...command, isReferenced }),
    ).toMatchObject({ constructor, code })
    expect(refused.calls).toEqual([])
  }
})

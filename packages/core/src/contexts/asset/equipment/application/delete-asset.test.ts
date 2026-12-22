import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"
import { expect, test } from "vitest"
import { DeleteAsset } from "@open-base/core/asset/equipment/application/delete-asset"

type Result = Awaited<ReturnType<AssetRepository["delete"]>>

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

const command = { id: crypto.randomUUID(), expected_revision: 3 }
const request = { ...command, isReferenced: false }

test("予約が指していない備品か施設を消す", async () => {
  const deleted = fake({ id: command.id, deleted_revisions: 3 })
  expect(
    await new DeleteAsset(unitContext, {
      assetRepository: repositoryFake(AssetRepository, deleted.repository),
    }).execute(request),
  ).toEqual({ id: command.id, deleted_revisions: 3 })
  expect(deleted.calls).toEqual([command])
})

test("無い記録、古い版、予約が指す施設を符号で分けて断る", async () => {
  for (const [result, constructor, code] of [
    [new NotFoundError("catalog_record_unavailable"), NotFoundError, "asset_unavailable"],
    [new ConflictError("catalog_revision_conflict"), ConflictError, "asset_revision_conflict"],
    [new ConflictError("catalog_record_referenced"), ConflictError, "asset_referenced"],
    [new ConflictError("reference_unavailable"), ConflictError, "asset_referenced"],
  ] as const) {
    expect(
      await new DeleteAsset(unitContext, {
        assetRepository: repositoryFake(AssetRepository, fake(result).repository),
      }).execute(request),
    ).toMatchObject({ constructor, code })
  }
})

test("読んだ版が無いか古いか、参照が残る記録は、削除の文を実行する前に断る", async () => {
  for (const [latestRevision, isReferenced, constructor, code] of [
    [null, true, NotFoundError, "asset_unavailable"],
    [9, true, ConflictError, "asset_revision_conflict"],
    [command.expected_revision, true, ConflictError, "asset_referenced"],
  ] as const) {
    const refused = fake({ id: command.id, deleted_revisions: 1 }, latestRevision)
    expect(
      await new DeleteAsset(unitContext, {
        assetRepository: repositoryFake(AssetRepository, refused.repository),
      }).execute({ ...command, isReferenced }),
    ).toMatchObject({ constructor, code })
    expect(refused.calls).toEqual([])
  }
})

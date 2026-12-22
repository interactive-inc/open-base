import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { AssetRepository } from "@open-base/core/asset/equipment/infrastructure/repositories/asset.repository"
import { expect, test } from "vitest"
import { DeleteAsset } from "@open-base/core/asset/equipment/application/delete-asset"

type Result = Awaited<ReturnType<AssetRepository["delete"]>>
const unreferenced = fakeWriteEffect({ name: "unreferenced" })

function fake(result: Result) {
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

const command = { id: crypto.randomUUID(), expected_revision: 3 }

test("備品か施設を、予約の参照が無いことを同じバッチで確かめて消す", async () => {
  const deleted = fake({ id: command.id, deleted_revisions: 3 })
  const asked: string[] = []
  expect(
    await new DeleteAsset(unitContext, {
      assetRepository: repositoryFake(AssetRepository, deleted.repository),
      unreferenced: (id) => {
        asked.push(id)
        return [unreferenced]
      },
    }).execute(command),
  ).toEqual({ id: command.id, deleted_revisions: 3 })
  expect(asked).toEqual([command.id])
  expect(deleted.calls).toEqual([{ command, references: [unreferenced] }])
})

test("無い記録、古い版、予約が指す施設を符号で分けて断る", async () => {
  const none = () => []
  for (const [result, constructor, code] of [
    [new NotFoundError("catalog_record_unavailable"), NotFoundError, "asset_unavailable"],
    [new ConflictError("catalog_revision_conflict"), ConflictError, "asset_revision_conflict"],
    [new ConflictError("catalog_record_referenced"), ConflictError, "asset_referenced"],
    [new ConflictError("reference_unavailable"), ConflictError, "asset_referenced"],
  ] as const) {
    expect(
      await new DeleteAsset(unitContext, {
        assetRepository: repositoryFake(AssetRepository, fake(result).repository),
        unreferenced: none,
      }).execute(command),
    ).toMatchObject({ constructor, code })
  }
})

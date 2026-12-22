import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import { expect, test } from "vitest"
import { DeleteOffering } from "@open-base/core/catalog/offering/application/delete-offering"

type Result = Awaited<ReturnType<OfferingRepository["delete"]>>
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

const command = { id: crypto.randomUUID(), expected_revision: 2 }

test("在庫、見積、受注、案件の参照が無いことを同じバッチで確かめて商品を消す", async () => {
  const deleted = fake({ id: command.id, deleted_revisions: 2 })
  expect(
    await new DeleteOffering(unitContext, {
      offeringRepository: repositoryFake(OfferingRepository, deleted.repository),
      unreferenced: () => [unreferenced],
    }).execute(command),
  ).toEqual({
    id: command.id,
    deleted_revisions: 2,
  })
  expect(deleted.calls).toEqual([{ command, references: [unreferenced] }])
})

test("無い商品、古い版、他の業務が指す商品を符号で分けて断る", async () => {
  for (const [result, code] of [
    ["catalog_record_unavailable", "offering_unavailable"],
    ["catalog_revision_conflict", "offering_revision_conflict"],
    ["reference_unavailable", "offering_referenced"],
  ] as const)
    expect(
      await new DeleteOffering(unitContext, {
        offeringRepository: repositoryFake(OfferingRepository, fake(result).repository),
        unreferenced: () => [],
      }).execute(command),
    ).toBe(code)
})

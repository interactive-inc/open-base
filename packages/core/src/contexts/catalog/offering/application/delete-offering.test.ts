import { expect, test } from "vitest"
import { deleteOffering } from "@open-base/core/catalog/offering/application/delete-offering"

type Result = Awaited<ReturnType<Parameters<typeof deleteOffering>[0]["delete"]>>
const unreferenced = {} as D1PreparedStatement

function fake(result: Result) {
  const calls: unknown[] = []
  return {
    calls,
    repository: {
      delete: async (command: unknown, references: readonly D1PreparedStatement[]) => {
        calls.push({ command, references })
        return result
      },
    },
  }
}

const command = { id: crypto.randomUUID(), expected_revision: 2 }

test("在庫、見積、受注、案件の参照が無いことを同じバッチで確かめて商品を消す", async () => {
  const deleted = fake({ id: command.id, deleted_revisions: 2 })
  expect(await deleteOffering(deleted.repository, command, () => [unreferenced])).toEqual({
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
    expect(await deleteOffering(fake(result).repository, command, () => [])).toBe(code)
})

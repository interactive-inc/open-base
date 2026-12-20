import { expect, test } from "vitest"
import { deleteAsset } from "@open-base/core/asset/equipment/application/delete-asset"

type Result = Awaited<ReturnType<Parameters<typeof deleteAsset>[0]["delete"]>>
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

const command = { id: crypto.randomUUID(), expected_revision: 3 }

test("備品か施設を、予約の参照が無いことを同じバッチで確かめて消す", async () => {
  const deleted = fake({ id: command.id, deleted_revisions: 3 })
  const asked: string[] = []
  expect(
    await deleteAsset(deleted.repository, command, (id) => {
      asked.push(id)
      return [unreferenced]
    }),
  ).toEqual({ id: command.id, deleted_revisions: 3 })
  expect(asked).toEqual([command.id])
  expect(deleted.calls).toEqual([{ command, references: [unreferenced] }])
})

test("無い記録、古い版、予約が指す施設を符号で分けて断る", async () => {
  const none = () => []
  for (const [result, code] of [
    ["catalog_record_unavailable", "asset_unavailable"],
    ["catalog_revision_conflict", "asset_revision_conflict"],
    ["catalog_record_referenced", "asset_referenced"],
    ["reference_unavailable", "asset_referenced"],
  ] as const)
    expect(await deleteAsset(fake(result).repository, command, none)).toBe(code)
})

import { expect, test } from "vitest"
import { deleteVehicle } from "@open-base/core/asset/vehicle/application/delete-vehicle"

type Result = Awaited<ReturnType<Parameters<typeof deleteVehicle>[0]["vehicles"]["delete"]>>
const unreferenced = {} as D1PreparedStatement

function fake(result: Result) {
  const calls: unknown[] = []
  return {
    calls,
    context: {
      vehicles: {
        delete: async (command: unknown, references: readonly D1PreparedStatement[]) => {
          calls.push({ command, references })
          return result
        },
      },
    },
  }
}

const command = { id: crypto.randomUUID(), expected_revision: 2 }
const preparation = { unreferenced: () => [unreferenced] }

test("運転の記録の参照が無いことを同じバッチで確かめて車両を消す", async () => {
  const deleted = fake({ id: command.id, deleted_revisions: 2 })
  expect(await deleteVehicle(deleted.context, command, preparation)).toEqual({
    id: command.id,
    deleted_revisions: 2,
  })
  expect(deleted.calls).toEqual([{ command, references: [unreferenced] }])
})

test("無い車両、古い版、運転の記録が指す車両を符号で分けて断る", async () => {
  for (const [result, code] of [
    ["catalog_record_unavailable", "vehicle_unavailable"],
    ["catalog_revision_conflict", "vehicle_revision_conflict"],
    ["reference_unavailable", "vehicle_referenced"],
  ] as const)
    expect(await deleteVehicle(fake(result).context, command, preparation)).toBe(code)
})

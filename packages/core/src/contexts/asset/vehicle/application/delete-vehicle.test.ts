import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { VehicleRepository } from "@open-base/core/asset/vehicle/infrastructure/repositories/vehicle.repository"
import { expect, test } from "vitest"
import { DeleteVehicle } from "@open-base/core/asset/vehicle/application/delete-vehicle"

type Result = Awaited<ReturnType<VehicleRepository["delete"]>>
const unreferenced = fakeWriteEffect({ name: "unreferenced" })

function fake(result: Result) {
  const calls: unknown[] = []
  return {
    calls,
    context: {
      vehicleRepository: repositoryFake(VehicleRepository, {
        delete: async (command: unknown, references: readonly object[]) => {
          calls.push({ command, references })
          return result
        },
      }),
    },
  }
}

const command = { id: crypto.randomUUID(), expected_revision: 2 }
const preparation = { unreferenced: () => [unreferenced] }

test("運転の記録の参照が無いことを同じバッチで確かめて車両を消す", async () => {
  const deleted = fake({ id: command.id, deleted_revisions: 2 })
  expect(
    await new DeleteVehicle(unitContext, { ...deleted.context, ...preparation }).execute(command),
  ).toEqual({
    id: command.id,
    deleted_revisions: 2,
  })
  expect(deleted.calls).toEqual([{ command, references: [unreferenced] }])
})

test("無い車両、古い版、運転の記録が指す車両を符号で分けて断る", async () => {
  for (const [result, constructor, code] of [
    [new NotFoundError("catalog_record_unavailable"), NotFoundError, "vehicle_unavailable"],
    [new ConflictError("catalog_revision_conflict"), ConflictError, "vehicle_revision_conflict"],
    [new ConflictError("reference_unavailable"), ConflictError, "vehicle_referenced"],
  ] as const) {
    expect(
      await new DeleteVehicle(unitContext, { ...fake(result).context, ...preparation }).execute(
        command,
      ),
    ).toMatchObject({ constructor, code })
  }
})
